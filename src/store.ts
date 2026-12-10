import type { TestRecord } from './types';
import type { ScoreAccount } from './firebase-client';

export type Settings = typeof DEFAULT_SETTINGS & { targets: Record<number, number> };
type SettingsPatch = { [Key in keyof Settings]?: Partial<Settings[Key]> };
interface SavedData {
  version: number;
  tests: TestRecord[];
  settings: Settings;
}

/* ------------------------------------------------------------------
   Browser settings and guest history share one localStorage key.
   ------------------------------------------------------------------ */

var KEY = 'zetamac-tracker:v1';
const SYNC_KEY = KEY + ':guest-sync';

var DEFAULT_SETTINGS = {
  defaults: {
    duration: 120,
    ops: { add: true, sub: true, mul: true, div: true },
    ranges: {
      add_left_min: 2,
      add_left_max: 100,
      add_right_min: 2,
      add_right_max: 100,
      mul_left_min: 2,
      mul_left_max: 12,
      mul_right_min: 2,
      mul_right_max: 100,
    },
  },
  theme: 'dark',
  accent: 'yellow',
  colors: { accent: '', trend: '', avg: '', dot: '' },
  trendWindow: 5,
  fontSize: 16,
  compact: false,
  animations: true,
  sound: false,
  liveStats: false,
  wakeLock: true,
  chartRange: '7d',
  metric: 'score',
  heatmap: 'problems',
  decimals: false,
  historyLimit: 500,
  font: 'default',
  shortcuts: true,
  /* target score per round length (seconds -> score); 0 = no target */
  targets: { 30: 0, 60: 0, 120: 0, 300: 0, 600: 0 },
};

function clone<T>(o: T): T {
  return JSON.parse(JSON.stringify(o));
}

function defaults(): Settings {
  return clone(DEFAULT_SETTINGS);
}

let cache: SavedData | null = null;
let account: ScoreAccount | null = null;
let accountTests: TestRecord[] = [];

function isSyncRecord(value: unknown): value is TestRecord {
  if (!value || typeof value !== 'object') return false;
  const r = value as TestRecord;
  return typeof r.id === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(r.id)
    && isFiniteNumber(r.ts) && Math.abs(r.ts) <= 8640000000000000
    && isFiniteNumber(r.duration) && r.duration > 0 && r.duration < 86400
    && [r.score, r.solved, r.qpm].every(isFiniteNumber)
    && [r.keystrokes, r.errors, r.accuracy, r.totalTimeMs, r.avgMs, r.consistency]
      .every(value => value === null || isFiniteNumber(value))
    && !!r.ops && Object.keys(r.ops).length === 4
    && (['add', 'sub', 'mul', 'div'] as const).every(op => typeof r.ops[op] === 'boolean')
    && !!r.ranges && typeof r.ranges === 'object' && !Array.isArray(r.ranges)
    && Object.keys(r.ranges).length <= 8 && Object.values(r.ranges).every(isFiniteNumber)
    && (r.imported === undefined || typeof r.imported === 'boolean')
    && Array.isArray(r.problems) && r.problems.length <= 5000
    && r.problems.every(p => p && typeof p.problem === 'string' && p.problem.length <= 150
      && [p.answer, p.timeMs, p.keystrokes, p.errors].every(isFiniteNumber)
      && ['add', 'sub', 'mul', 'div'].includes(p.op)
      && typeof p.solved === 'boolean' && typeof p.pasted === 'boolean');
}

async function saveScores(target: ScoreAccount, rounds: TestRecord[]) {
  if (!rounds.every(isSyncRecord)) throw new Error('This score history contains an invalid round.');
  await Promise.all(rounds.map(round => target.save(round)));
}

function updateGuestSync<T>(update: (claims: Map<string, string | null>) => T) {
  function apply() {
    const claims = new Map<string, string | null>(JSON.parse(window.localStorage.getItem(SYNC_KEY) || '[]'));
    const result = update(claims);
    window.localStorage.setItem(SYNC_KEY, JSON.stringify([...claims]));
    return result;
  }

  // Serialize claims across tabs before any round is sent to an account.
  return window.navigator.locks.request(SYNC_KEY, apply);
}

function saveGuestRound(test: TestRecord) {
  const data = read();
  data.tests.push(test);
  data.tests = applyLimit(data.tests, Number(data.settings.historyLimit) || 0);
  const saved = write();
  if (saved && account) window.dispatchEvent(new Event('guest-score-saved'));
  return saved;
}

/* another tab wrote to the store: drop the in-memory copy so this tab never
   saves over that tab's rounds with a stale snapshot */
window.addEventListener('storage', function (evt) {
  if (evt.key === KEY || evt.key === null) cache = null;
});

function read() {
  if (cache) return cache;
  var raw = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch (e) {
    raw = null;
  }
  const data: SavedData = { version: 1, tests: [], settings: defaults() };
  if (raw) {
    try {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.tests)) data.tests = parsed.tests;
        if (parsed.settings && typeof parsed.settings === 'object') {
          data.settings = mergeSettings(defaults(), parsed.settings);
        }
      }
    } catch (e) {
      /* corrupted store: start clean rather than crash */
    }
  }
  cache = data;
  return cache;
}

function mergeSettings<T extends object>(base: T, patch: object): T {
  const out = { ...clone(base) } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch || {})) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
    const previous = out[key];
    out[key] = value && typeof value === 'object' && !Array.isArray(value)
      ? mergeSettings(previous && typeof previous === 'object' ? previous : {}, value)
      : value;
  }
  return out as T;
}

function write() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cache));
    return true;
  } catch (e) {
    return false;
  }
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && isFinite(v);
}

function firstNumber(obj: Record<string, unknown>, keys: string[]) {
  for (var i = 0; i < keys.length; i++) {
    var v = Number(obj[keys[i]]);
    if (isFinite(v)) return v;
  }
  return NaN;
}

/* ------------------------------------------------------------------
   Converts one entry of a foreign score log into the native record.
   Understands the compact key format used by zetamac log exporters:

       "1111|2,100,2,100|2,12,2,100|120"
        ops |  add ranges   |  mul ranges    | duration

   op flags are add, sub, mul, div - "1" means enabled.
   ------------------------------------------------------------------ */
function convertScore(value: unknown): TestRecord | null {
  if (!value || typeof value !== 'object') return null;
  const entry = value as Record<string, unknown>;

  var ts = firstNumber(entry, ['t', 'timestamp', 'time', 'date']);
  var score = firstNumber(entry, ['s', 'score', 'points', 'result']);
  if (!isFiniteNumber(ts) || !isFiniteNumber(score)) return null;

  var duration = firstNumber(entry, ['d', 'duration', 'seconds', 'len']);
  if (!isFiniteNumber(duration) || duration <= 0) duration = 120;

  var ops = { add: true, sub: true, mul: true, div: true };
  var ranges = {
    add_left_min: 2,
    add_left_max: 100,
    add_right_min: 2,
    add_right_max: 100,
    mul_left_min: 2,
    mul_left_max: 12,
    mul_right_min: 2,
    mul_right_max: 100,
  };

  var key = entry.k != null ? entry.k : entry.key != null ? entry.key : entry.settings;
  if (typeof key === 'string') {
    var parts = key.split('|');
    if (parts[0] && /^[01]{4}$/.test(parts[0])) {
      ops = {
        add: parts[0][0] === '1',
        sub: parts[0][1] === '1',
        mul: parts[0][2] === '1',
        div: parts[0][3] === '1',
      };
    }
    var add = parts[1] ? parts[1].split(',').map(Number) : null;
    if (add && add.length === 4 && add.every(isFiniteNumber)) {
      ranges.add_left_min = add[0];
      ranges.add_left_max = add[1];
      ranges.add_right_min = add[2];
      ranges.add_right_max = add[3];
    }
    var mul = parts[2] ? parts[2].split(',').map(Number) : null;
    if (mul && mul.length === 4 && mul.every(isFiniteNumber)) {
      ranges.mul_left_min = mul[0];
      ranges.mul_left_max = mul[1];
      ranges.mul_right_min = mul[2];
      ranges.mul_right_max = mul[3];
    }
  }

  return {
    id: 'import-' + ts.toString(36) + '-' + Math.random().toString(36).slice(2, 7),
    ts: ts,
    duration: duration,
    score: score,
    solved: score,
    ops: ops,
    ranges: ranges,
    /* a score log carries no keystroke data - these stay null so the
       stats page can tell "no data" apart from "zero" */
    keystrokes: null,
    errors: null,
    accuracy: null,
    qpm: score / (duration / 60),
    totalTimeMs: null,
    avgMs: null,
    consistency: null,
    problems: [],
    imported: true,
  };
}

function applyLimit(tests: TestRecord[], limit: number) {
  if (limit > 0 && tests.length > limit) return tests.slice(tests.length - limit);
  return tests;
}

var Store = {
  KEY: KEY,

  defaults: defaults,

  settings: function () {
    return clone(read().settings);
  },

  updateSettings: function (patch: SettingsPatch) {
    var data = read();
    data.settings = mergeSettings(data.settings, patch);
    write();
    return clone(data.settings);
  },

  resetSettings: function () {
    var data = read();
    data.settings = defaults();
    write();
    return clone(data.settings);
  },

  tests: function () {
    return account
      ? applyLimit(accountTests, Number(read().settings.historyLimit) || 0).slice()
      : read().tests.slice();
  },

  scoreAccount: () => account,

  setScoreAccount: function (next: ScoreAccount | null) {
    account = next;
    Store.setAccountTests([]);
  },

  setAccountTests: function (records: unknown[]) {
    accountTests = records.filter(isSyncRecord).sort((a, b) => a.ts - b.ts);
    window.dispatchEvent(new Event('score-history'));
    return accountTests;
  },

  syncGuestScores: async function (target: ScoreAccount) {
    if (!read().tests.length) return;
    const rounds = await updateGuestSync(claims => {
      if (account !== target) return [];
      const existing = new Set(accountTests.map(test => test.id));
      return read().tests.filter(test => {
        if (!isSyncRecord(test) || (claims.has(test.id) && claims.get(test.id) !== target.uid)) return false;
        claims.set(test.id, existing.has(test.id) ? null : target.uid);
        return !existing.has(test.id);
      });
    });
    if (account !== target) return;
    await Promise.all(rounds.map(async test => {
      await target.save(test);
      await updateGuestSync(claims => claims.set(test.id, null));
    }));
  },

  addTest: function (test: TestRecord, target = account) {
    if (target) {
      if (target !== account) return false;
      return saveScores(target, [test]);
    }
    return saveGuestRound(test);
  },

  clearTests: function () {
    if (account) return account.clear();
    var data = read();
    data.tests = [];
    write();
  },

  exportData: function () {
    const data = read();
    return JSON.stringify(account ? { ...data, tests: accountTests } : data, null, 2);
  },

  /**
   * importData(text) -> {format, added, skipped, total}
   *
   * Two formats are understood:
   *   backup - this app's own export ({tests: [...], settings: {...}}) -> replaces
   *   scores - a foreign score log ({scores: [{t,s,d,k}]} or a bare array) -> merges
   */
  importData: async function (text: string) {
    var parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Not a valid JSON file.');
    }
    var data = read();

    if (Array.isArray(parsed.tests)) {
      if (account) {
        const existing = new Set(accountTests.map(test => test.id));
        if (!parsed.tests.every(isSyncRecord)) throw new Error('This backup contains an invalid round.');
        const added = parsed.tests.filter((test: TestRecord) => !existing.has(test.id));
        await saveScores(account, added);
        return { format: 'scores', added: added.length, skipped: parsed.tests.length - added.length,
          total: existing.size + added.length };
      }
      data.tests = parsed.tests;
      if (parsed.settings) data.settings = mergeSettings(defaults(), parsed.settings);
      data.tests = applyLimit(data.tests, Number(data.settings.historyLimit) || 0);
      write();
      return { format: 'backup', added: data.tests.length, skipped: 0, total: data.tests.length };
    }

    const list: unknown[] | null = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.scores)
        ? parsed.scores
        : Array.isArray(parsed.results)
          ? parsed.results
          : Array.isArray(parsed.history)
            ? parsed.history
            : null;

    if (list) {
      var records = list.map(convertScore).filter(record => record !== null);
      if (!records.length) throw new Error('No readable scores in that file.');
      const seen: Record<string, boolean> = {};
      (account ? accountTests : data.tests).forEach(function (t) {
        seen[t.ts + '|' + t.score + '|' + t.duration] = true;
      });
      var added = 0;
      const imported: TestRecord[] = [];
      records.forEach(function (r) {
        var id = r.ts + '|' + r.score + '|' + r.duration;
        if (seen[id]) return;
        seen[id] = true;
        imported.push(r);
        added++;
      });
      if (account) {
        const total = accountTests.length + added;
        await saveScores(account, imported);
        return { format: 'scores', added, skipped: records.length - added, total };
      }
      data.tests = data.tests.concat(imported);
      data.tests.sort(function (a, b) {
        return a.ts - b.ts;
      });
      data.tests = applyLimit(data.tests, Number(data.settings.historyLimit) || 0);
      write();
      return {
        format: 'scores',
        added: added,
        skipped: records.length - added,
        total: data.tests.length,
      };
    }

    throw new Error('Unrecognised file format.');
  },

  usageBytes: function () {
    try {
      var raw = window.localStorage.getItem(KEY) || '';
      return new Blob([raw]).size;
    } catch (e) {
      return 0;
    }
  },
};

export const store = Store;
