import type { Metric, Operation, TestRecord } from './types';

export interface Filters {
  duration?: string;
  range?: string;
  op?: Operation | 'all';
}

interface OpStats {
  op: Operation;
  n: number;
  timeSum: number;
  keystrokes: number;
  errors: number;
  avgMs: number | null;
  accuracy: number | null;
  avgMsPerOp: number | null;
}

interface ProgressMetric {
  group: string;
  key: string;
  op?: Operation;
  label: string;
  unit: string;
  changeUnit?: string;
  better: 'higher' | 'lower';
  digits: number;
  scale?: number;
  optional?: boolean;
  get: (metrics: ReturnType<typeof windowMetrics>) => number | null;
}

/* ------------------------------------------------------------------
   stats.ts - aggregation over the stored test history.

   Imported score logs carry no keystroke data, so accuracy / average
   solve time are null for them. Every metric therefore distinguishes
   "no data" (null) from a real zero.
   ------------------------------------------------------------------ */

const RANGES: Record<string, number> = {
  '12h': 12 * 3600 * 1000,
  '24h': 24 * 3600 * 1000,
  '7d': 7 * 24 * 3600 * 1000,
  '30d': 30 * 24 * 3600 * 1000,
  all: Infinity,
};

function rangeMs(range = "all") {
  return RANGES[range] != null ? RANGES[range] : RANGES.all;
}

function metricValue(test: TestRecord, metric: Metric) {
  switch (metric) {
    case 'qpm':
      return test.qpm == null ? null : test.qpm;
    case 'accuracy':
      return test.accuracy == null ? null : test.accuracy;
    case 'avgMs':
      return test.avgMs == null ? null : test.avgMs;
    default:
      return test.score || 0;
  }
}

function filterTests(tests: TestRecord[], filters: Filters = {}) {
  var now = Date.now();
  var limit = rangeMs(filters.range);
  var duration = filters.duration;
  var op = filters.op || 'all';
  return tests
    .filter(function (t) {
      if (duration && duration !== 'all' && t.duration !== Number(duration)) return false;
      if (now - t.ts > limit) return false;
      if (op !== 'all' && !(t.ops && t.ops[op])) return false;
      return true;
    })
    .sort(function (a, b) {
      return a.ts - b.ts;
    });
}

function mean(values: number[]) {
  if (!values.length) return 0;
  var sum = 0;
  for (var i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

function median(values: number[]) {
  if (!values.length) return 0;
  var sorted = values.slice().sort(function (a, b) {
    return a - b;
  });
  var mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function stdev(values: number[]) {
  if (values.length < 2) return 0;
  var m = mean(values);
  var sum = 0;
  for (var i = 0; i < values.length; i++) sum += Math.pow(values[i] - m, 2);
  return Math.sqrt(sum / (values.length - 1));
}

/* consistency: 100 - coefficient of variation of solve times, floored at 0 */
function consistency(test: Pick<TestRecord, "problems">) {
  var times = (test.problems || [])
    .filter(function (p) {
      return p.timeMs >= 0;
    })
    .map(function (p) {
      return p.timeMs;
    });
  if (times.length < 2) return null;
  var m = mean(times);
  if (!m) return null;
  return Math.max(0, 100 - (stdev(times) / m) * 100);
}

function summarize(tests: TestRecord[]) {
  var scores = tests.map(function (t) {
    return t.score || 0;
  });
  var qpms = tests
    .map(function (t) {
      return t.qpm;
    })
    .filter(function (v) {
      return v != null;
    });
  var accs = tests
    .map(function (t) {
      return t.accuracy;
    })
    .filter(function (v) {
      return v != null;
    });
  var problems = tests.reduce(function (sum, t) {
    return sum + (t.solved || 0);
  }, 0);
  var best = tests.length
    ? tests.reduce<TestRecord | null>(function (acc, t) {
        if (!acc) return t;
        return t.score > acc.score ? t : acc;
      }, null)
    : null;

  return {
    count: tests.length,
    best: best,
    bestScore: best ? best.score : 0,
    avg: mean(scores),
    avg10: mean(scores.slice(-10)),
    avg100: mean(scores.slice(-100)),
    median: median(scores),
    avgQpm: qpms.length ? mean(qpms) : null,
    avgAccuracy: accs.length ? mean(accs) : null,
    hasAccuracy: accs.length > 0,
    problems: problems,
    imported: tests.filter(function (t) {
      return t.imported;
    }).length,
    totalTimeMs: tests.reduce(function (sum, t) {
      return sum + (t.totalTimeMs || 0);
    }, 0),
  };
}

function rollingAverage(values: number[], windowSize: number) {
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var from = Math.max(0, i - windowSize + 1);
    out.push(mean(values.slice(from, i + 1)));
  }
  return out;
}

function timeSeries(tests: TestRecord[], metric: Metric) {
  const points: { x: number; y: number; test: TestRecord }[] = [];
  tests.forEach(function (t) {
    var y = metricValue(t, metric);
    if (y == null) return;
    points.push({ x: t.ts, y: y, test: t });
  });
  var values = points.map(function (p) {
    return p.y;
  });
  var avg = rollingAverage(values, 10).map(function (v, i) {
    return { x: points[i].x, y: v, test: points[i].test };
  });
  return { points: points, average: avg };
}

function histogram(tests: TestRecord[], binCount = 18) {
  binCount = binCount || 18;
  var scores = tests.map(function (t) {
    return t.score || 0;
  });
  if (!scores.length) return [];
  var min = Math.min.apply(null, scores);
  var max = Math.max.apply(null, scores);
  if (min === max) max = min + 1;
  var step = (max - min) / binCount;
  const bins: { x0: number; x1: number; count: number }[] = [];
  for (var i = 0; i < binCount; i++) {
    bins.push({ x0: min + step * i, x1: min + step * (i + 1), count: 0 });
  }
  scores.forEach(function (s) {
    var idx = Math.min(binCount - 1, Math.floor((s - min) / step));
    bins[idx].count += 1;
  });
  return bins;
}

function dayKey(ts: number) {
  var d = new Date(ts);
  var m = d.getMonth() + 1;
  var day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
}

function dailyMap(tests: TestRecord[]) {
  const map: Record<string, { tests: number; problems: number; score: number }> = {};
  tests.forEach(function (t) {
    var key = dayKey(t.ts);
    if (!map[key]) map[key] = { tests: 0, problems: 0, score: 0 };
    map[key].tests += 1;
    map[key].problems += t.solved || 0;
    map[key].score += t.score || 0;
  });
  return map;
}

function opStats(tests: TestRecord[]) {
  const ops = ['add', 'sub', 'mul', 'div'] as const;
  const out = {} as Record<Operation, OpStats>;
  ops.forEach(function (op) {
    out[op] = { op: op, n: 0, timeSum: 0, keystrokes: 0, errors: 0, avgMs: null, accuracy: null, avgMsPerOp: null };
  });
  tests.forEach(function (t) {
    (t.problems || []).forEach(function (p) {
      if (p.timeMs < 0) return;
      var bucket = out[p.op];
      if (!bucket) return;
      bucket.n += 1;
      bucket.timeSum += p.timeMs;
      bucket.keystrokes += p.keystrokes || 0;
      bucket.errors += p.errors || 0;
    });
  });
  ops.forEach(function (op) {
    var b = out[op];
    b.avgMs = b.n ? b.timeSum / b.n : null;
    b.accuracy = b.keystrokes ? ((b.keystrokes - b.errors) / b.keystrokes) * 100 : null;
    b.avgMsPerOp = b.avgMs;
  });
  return out;
}

function bestsByDuration(tests: TestRecord[]) {
  const map: Record<string, TestRecord> = {};
  tests.forEach(function (t) {
    if (!map[t.duration] || t.score > map[t.duration].score) map[t.duration] = t;
  });
  return Object.keys(map)
    .map(function (k) {
      return map[k];
    })
    .sort(function (a, b) {
      return a.duration - b.duration;
    });
}

/* --------------------------- target score --------------------------- */
function targetFor(targets: Record<number, number> | undefined, duration: number) {
  var v = Number((targets || {})[duration]);
  return isFinite(v) && v > 0 ? v : 0;
}

/* the one round length shared by every test, or null when they differ */
function singleDuration(tests: TestRecord[]) {
  var found = null;
  for (var i = 0; i < tests.length; i++) {
    if (found === null) found = tests[i].duration;
    else if (found !== tests[i].duration) return null;
  }
  return found;
}

function targetSummary(tests: TestRecord[], target: number) {
  var hits = 0;
  let best: number | null = null;
  tests.forEach(function (t) {
    if ((t.score || 0) >= target) hits += 1;
    if (best === null || t.score > best) best = t.score;
  });
  return { hits, count: tests.length, best, target };
}

/* --------------------------- progress table --------------------------- */
function meanOrNull(values: (number | null)[]) {
  var ok = values.filter(function (v): v is number {
    return v != null && isFinite(v);
  });
  return ok.length ? mean(ok) : null;
}

function windowMetrics(tests: TestRecord[]) {
  var scores = tests.map(function (t) {
    return t.score || 0;
  });
  return {
    count: tests.length,
    avgScore: scores.length ? mean(scores) : null,
    bestScore: scores.length ? Math.max.apply(null, scores) : null,
    qpm: meanOrNull(
      tests.map(function (t) {
        return t.qpm;
      }),
    ),
    accuracy: meanOrNull(
      tests.map(function (t) {
        return t.accuracy;
      }),
    ),
    /* a round with nothing solved has an average time of 0, which is "no data" */
    avgMs: meanOrNull(
      tests.map(function (t) {
        return t.avgMs !== null && t.avgMs > 0 ? t.avgMs : null;
      }),
    ),
    consistency: meanOrNull(
      tests.map(function (t) {
        return t.consistency;
      }),
    ),
    ops: opStats(tests),
  };
}

var OP_NAMES = { add: 'Addition', sub: 'Subtraction', mul: 'Multiplication', div: 'Division' };
var OP_SIGNS = { add: '+', sub: '−', mul: '×', div: '÷' };

/**
 * progress(tests, size) compares the latest `size` rounds with the `size`
 * rounds before them. Every row carries both values, the change and the
 * relative change, and a verdict: better / worse / same / null (no data).
 */
function progress(tests: TestRecord[], size: number) {
  size = Math.max(1, Math.floor(Number(size)) || 10);
  var sorted = tests.slice().sort(function (a, b) {
    return a.ts - b.ts;
  });
  var cut = Math.max(0, sorted.length - size);
  var recent = sorted.slice(cut);
  var previous = sorted.slice(Math.max(0, cut - size), cut);
  var before = windowMetrics(previous);
  var latest = windowMetrics(recent);

  const defs: ProgressMetric[] = [
    { group: 'Overall', key: 'avgScore', label: 'Average score', unit: '', better: 'higher', digits: 1, get: function (m) { return m.avgScore; } },
    { group: 'Overall', key: 'bestScore', label: 'Best score', unit: '', better: 'higher', digits: 0, get: function (m) { return m.bestScore; } },
    { group: 'Overall', key: 'qpm', label: 'Questions / min', unit: '', better: 'higher', digits: 1, get: function (m) { return m.qpm; } },
    { group: 'Overall', key: 'accuracy', label: 'Accuracy', unit: '%', changeUnit: ' pts', better: 'higher', digits: 1, get: function (m) { return m.accuracy; } },
    { group: 'Overall', key: 'avgMs', label: 'Avg time / problem', unit: 's', better: 'lower', digits: 2, scale: 0.001, get: function (m) { return m.avgMs; } },
    { group: 'Overall', key: 'consistency', label: 'Consistency', unit: '', better: 'higher', digits: 0, get: function (m) { return m.consistency; } },
  ];
  (['add', 'sub', 'mul', 'div'] as const).forEach(function (op) {
    defs.push({
      group: 'Solve time by operation',
      key: 'time-' + op,
      op: op,
      label: OP_SIGNS[op] + ' ' + OP_NAMES[op],
      unit: 's',
      better: 'lower',
      digits: 2,
      scale: 0.001,
      optional: true,
      get: function (m) {
        return m.ops[op].avgMs;
      },
    });
  });
  (['add', 'sub', 'mul', 'div'] as const).forEach(function (op) {
    defs.push({
      group: 'Accuracy by operation',
      key: 'acc-' + op,
      op: op,
      label: OP_SIGNS[op] + ' ' + OP_NAMES[op],
      unit: '%',
      changeUnit: ' pts',
      better: 'higher',
      digits: 1,
      optional: true,
      get: function (m) {
        return m.ops[op].accuracy;
      },
    });
  });

  const rows: (Omit<ProgressMetric, "get" | "op"> & { op: Operation | null; previous: number | null; latest: number | null; delta: number | null; pct: number | null; verdict: "same" | "better" | "worse" | null })[] = [];
  defs.forEach(function (def) {
    var a = def.get(before);
    var b = def.get(latest);
    if (def.scale) {
      if (a != null) a *= def.scale;
      if (b != null) b *= def.scale;
    }
    if (def.optional && a == null && b == null) return;
    var delta = a != null && b != null ? b - a : null;
    var pct = delta != null && a ? (delta / a) * 100 : null;
    let verdict: "same" | "better" | "worse" | null = null;
    if (delta != null) {
      if (delta === 0 || (pct != null && Math.abs(pct) < 0.5)) verdict = 'same';
      else verdict = (def.better === 'higher') === delta > 0 ? 'better' : 'worse';
    }
    rows.push({
      group: def.group,
      key: def.key,
      op: def.op || null,
      label: def.label,
      unit: def.unit,
      changeUnit: def.changeUnit || def.unit,
      digits: def.digits,
      better: def.better,
      previous: a,
      latest: b,
      delta: delta,
      pct: pct,
      verdict: verdict,
    });
  });

  const lengths: Record<number, boolean> = {};
  sorted.forEach(function (t) {
    lengths[t.duration] = true;
  });

  return {
    size: size,
    recentCount: recent.length,
    previousCount: previous.length,
    mixedLengths: Object.keys(lengths).length > 1,
    rows: rows,
  };
}

export const stats = {
  targetFor: targetFor,
  singleDuration: singleDuration,
  targetSummary: targetSummary,
  progress: progress,
  RANGES: RANGES,
  rangeMs: rangeMs,
  metricValue: metricValue,
  filterTests: filterTests,
  summarize: summarize,
  timeSeries: timeSeries,
  histogram: histogram,
  dailyMap: dailyMap,
  dayKey: dayKey,
  opStats: opStats,
  bestsByDuration: bestsByDuration,
  consistency: consistency,
  movingAverage: rollingAverage,
  mean: mean,
  stdev: stdev,
};
