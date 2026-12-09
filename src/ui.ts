import { batch, createSignal } from 'solid-js';
import { createStore } from 'solid-js/store';
import { charts } from './charts';
import { engine } from './engine';
import { stats } from './stats';
import { store } from './store';
import type { Settings } from './store';
import type { Filters } from './stats';
import type { ColorSlot, GameOptions, Metric, Operation, Operations, RangeKey, Ranges, RoundResult, TestRecord } from './types';

type View = 'setup' | 'game' | 'stats' | 'settings';
const [view, setView] = createSignal<View>('setup');
const [round, setRound] = createStore({
  duration: 120,
  timeLeft: 120,
  score: 0,
  problem: '',
  finished: false,
  liveStats: false,
  resultNote: '',
});
const [history, setHistory] = createSignal({
  tests: [] as TestRecord[],
  targets: {} as Settings['targets'],
  selected: -1,
});
const [recentTests, setRecentTests] = createSignal({
  tests: [] as TestRecord[],
  targets: {} as Settings['targets'],
});
export { view, round, history, recentTests };

export function selectHistory(index: number) {
  setHistory(current => ({ ...current, selected: current.selected === index ? -1 : index }));
}

const [statPanels, setStatPanels] = createSignal({
  summary: stats.summarize([]),
  targetSummary: stats.targetSummary([], 0),
  decimals: 0,
  target: 0,
  duration: null as number | null,
  operations: Object.values(stats.opStats([])).filter(op => op.n > 0),
  bests: [] as TestRecord[],
});
export { statPanels };

const [progressPanel, setProgressPanel] = createSignal({
  progress: stats.progress([], 10),
  duration: 'all',
  count: 0,
});
const [shortcutsEnabled, setShortcutsEnabled] = createSignal(true);
export { progressPanel, shortcutsEnabled };

const operations = ['add', 'sub', 'mul', 'div'] as const;
const colorSlots = ['accent', 'trend', 'avg', 'dot'] as const;

/* ------------------------------------------------------------------
   ui.ts - views, routing and rendering.
   ------------------------------------------------------------------ */

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('Missing app element: ' + id);
  return node as T;
}

function field(id: string) {
  return el<HTMLInputElement>(id);
}

function qs<T extends HTMLElement = HTMLElement>(sel: string) {
  return document.querySelector<T>(sel);
}

function qsa(sel: string) {
  return Array.from(document.querySelectorAll<HTMLElement>(sel));
}

const ACCENTS: Record<string, string> = {
  yellow: '#e2b714',
  green: '#81b64c',
  blue: '#3a88c5',
  purple: '#a880ff',
  red: '#ca4754',
  orange: '#f28c28',
  pink: '#ff5c8a',
  cyan: '#35c4c4',
  mono: '#e8e8e8',
};

/* whole-look presets; `own` means the theme brings its own accent colour.
   Add a theme here, to the Theme dropdown in settings.tsx and to app.css. */
const THEMES: Record<string, { accent: string; own: boolean }> = {
  dark: { accent: '#e2b714', own: false },
  light: { accent: '#e2b714', own: false },
  '8008': { accent: '#f44c7f', own: true },
};

function themeInfo(name: string) {
  return THEMES[name] || THEMES.dark;
}

function hexToRgba(hex: string, alpha: number) {
  var h = String(hex).replace('#', '').trim();
  if (h.length === 3) {
    h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  }
  if (!/^[0-9a-f]{6}$/i.test(h)) return hex;
  var r = parseInt(h.substr(0, 2), 16);
  var g = parseInt(h.substr(2, 2), 16);
  var b = parseInt(h.substr(4, 2), 16);
  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
}

/* the colour actually in use for a given slot */
function effectiveColor(settings: Settings, key: ColorSlot) {
  const colors = settings.colors || store.defaults().colors;
  if (colors[key]) return colors[key];
  var accent = ACCENTS[settings.accent] || themeInfo(settings.theme).accent;
  if (key === 'accent' || key === 'trend' || key === 'dot') return accent;
  return settings.theme === 'light' ? '#2f2f2f' : '#e6e6e6';
}

var state = {
  game: null as ReturnType<typeof engine.createGame> | null,
  options: null as GameOptions | null,
  wakeLock: null as WakeLockSentinel | null,
  audioCtx: null as AudioContext | null,
  filtersInit: false,
  historyRows: '25',
  progressWindow: '10',
  opNames: { add: 'Addition', sub: 'Subtraction', mul: 'Multiplication', div: 'Division' },
  opSigns: { add: '+', sub: '−', mul: '×', div: '÷' },
};

/* ------------------------------ format ---------------------------- */
export function num(value: number | null | undefined, decimals?: number) {
  if (value === null || value === undefined || isNaN(value)) return '—';
  var d = decimals === undefined ? 0 : decimals;
  return Number(value).toFixed(d);
}
export function secs(ms: number | null) {
  if (!ms && ms !== 0) return '—';
  return (ms / 1000).toFixed(2) + 's';
}
function clock(ts: number) {
  var d = new Date(ts);
  return (
    String(d.getHours()).padStart(2, '0') +
    ':' +
    String(d.getMinutes()).padStart(2, '0') +
    ':' +
    String(d.getSeconds()).padStart(2, '0')
  );
}
export function dateTime(ts: number) {
  var d = new Date(ts);
  return (
    d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) +
    ' ' +
    clock(ts)
  );
}
export function opLabel(ops: Operations) {
  if (!ops) return '';
  const order = operations;
  var on = order.filter(function (k) {
    return ops[k];
  });
  if (!on.length) return '—';
  return on
    .map(function (k) {
      return state.opSigns[k];
    })
    .join('');
}

/* ---------------------------- confirm dialog ----------------------- */
function askConfirm(title: string, text: string, okLabel?: string) {
  return new Promise<boolean>(function (resolve) {
    var modal = el('confirm-modal');
    var ok = el('confirm-ok');
    var cancel = el('confirm-cancel');
    el('confirm-title').textContent = title;
    el('confirm-text').textContent = text;
    ok.textContent = okLabel || 'Confirm';
    modal.hidden = false;

    function close(result: boolean) {
      modal.hidden = true;
      ok.removeEventListener('click', onOk);
      cancel.removeEventListener('click', onCancel);
      document.removeEventListener('keydown', onKey);
      resolve(result);
    }
    function onOk() {
      close(true);
    }
    function onCancel() {
      close(false);
    }
    function onKey(evt: KeyboardEvent) {
      if (evt.key === 'Escape') close(false);
    }

    ok.addEventListener('click', onOk);
    cancel.addEventListener('click', onCancel);
    document.addEventListener('keydown', onKey);
    ok.focus();
  });
}

/* ------------------------------ theme ----------------------------- */
function applyTheme(settings: Settings) {
  var root = document.documentElement;
  root.setAttribute('data-theme', THEMES[settings.theme] ? settings.theme : 'dark');
  root.setAttribute(
    'data-accent',
    ACCENTS[settings.accent] || settings.accent === 'theme' ? settings.accent : 'theme',
  );
  root.setAttribute('data-font', settings.font === 'atkinson' ? 'atkinson' : 'default');
  root.style.setProperty('--ui-font-size', settings.fontSize + 'px');

  const colors = settings.colors || store.defaults().colors;
  var props = {
    accent: '--accent',
    trend: '--chart-trend',
    avg: '--chart-avg',
    dot: '--chart-dot',
  };
  colorSlots.forEach(function (key) {
    if (colors[key]) root.style.setProperty(props[key], colors[key]);
    else root.style.removeProperty(props[key]);
  });

  /* keep the heat map in step with a custom accent */
  if (colors.accent) {
    root.style.setProperty('--heat-1', hexToRgba(colors.accent, 0.28));
    root.style.setProperty('--heat-2', hexToRgba(colors.accent, 0.48));
    root.style.setProperty('--heat-3', hexToRgba(colors.accent, 0.72));
    root.style.setProperty('--heat-4', hexToRgba(colors.accent, 1));
  } else {
    ['--heat-1', '--heat-2', '--heat-3', '--heat-4'].forEach(function (prop) {
      root.style.removeProperty(prop);
    });
  }

  document.body.classList.toggle('compact', !!settings.compact);
  document.body.classList.toggle('no-animations', !settings.animations);
}

/* ------------------------------ views ----------------------------- */
function showView(name: View) {
  setView(name);
  document.title =
    {
      setup: 'Arithmetic Game',
      game: 'Arithmetic Game',
      stats: 'Your Stats – Arithmetic Game',
      settings: 'Settings – Arithmetic Game',
    }[name] || 'Arithmetic Game';
  updateHints();
}

/* a round that is still running when the person leaves the game screen is
   thrown away: the timer is stopped and nothing is saved */
function abandonGame() {
  if (state.game && !round.finished) {
    state.game.destroy();
    state.game = null;
    releaseWakeLock();
    var answer = field('game-answer');
    if (answer) answer.value = '';
  }
}

function route() {
  var hash = location.hash.replace(/^#\/?/, '');
  var name = (hash.split('/')[0] || 'setup').trim();
  if (name !== 'play') abandonGame();
  if (name === 'play') {
    if (!state.game) {
      location.replace('#/');
      return;
    }
    showView('game');
    var answer = qs<HTMLInputElement>('#view-game .answer');
    if (answer && !answer.disabled) answer.focus();
    return;
  }
  if (name === 'stats') {
    showView('stats');
    renderStats();
    return;
  }
  if (name === 'settings') {
    showView('settings');
    renderSettings();
    return;
  }
  state.game = null;
  showView('setup');
  renderSetup();
}

/* ----------------------------- setup ------------------------------ */
function readSetupForm() {
  var form = el<HTMLFormElement>('setup-form');
  var data = new FormData(form);
  function val(name: string, fallback: number) {
    var v = data.get(name);
    return v === null || v === '' ? fallback : v;
  }
  return {
    add: data.get('add') !== null,
    sub: data.get('sub') !== null,
    mul: data.get('mul') !== null,
    div: data.get('div') !== null,
    add_left_min: Number(val('add_left_min', 2)),
    add_left_max: Number(val('add_left_max', 100)),
    add_right_min: Number(val('add_right_min', 2)),
    add_right_max: Number(val('add_right_max', 100)),
    mul_left_min: Number(val('mul_left_min', 2)),
    mul_left_max: Number(val('mul_left_max', 12)),
    mul_right_min: Number(val('mul_right_min', 2)),
    mul_right_max: Number(val('mul_right_max', 100)),
    duration: Number(val('duration', 120)),
  };
}

/* returns an error message, or '' when the options can be played */
function validateOptions(o: GameOptions) {
  if (!o.add && !o.sub && !o.mul && !o.div) return 'Please enable at least one operation.';
  function bad(a: number, b: number) {
    return !(isFinite(a) && isFinite(b) && a % 1 === 0 && b % 1 === 0);
  }
  if (o.add || o.sub) {
    if (bad(o.add_left_min, o.add_left_max) || bad(o.add_right_min, o.add_right_max)) {
      return 'Addition ranges must be whole numbers.';
    }
    if (o.add_left_min > o.add_left_max || o.add_right_min > o.add_right_max) {
      return 'In an addition range the first number must not be larger than the second.';
    }
  }
  if (o.mul || o.div) {
    if (bad(o.mul_left_min, o.mul_left_max) || bad(o.mul_right_min, o.mul_right_max)) {
      return 'Multiplication ranges must be whole numbers.';
    }
    if (o.mul_left_min > o.mul_left_max || o.mul_right_min > o.mul_right_max) {
      return 'In a multiplication range the first number must not be larger than the second.';
    }
    if (!o.add && !o.sub && !o.mul && o.mul_left_min === 0 && o.mul_left_max === 0) {
      return 'Division needs a left operand other than 0.';
    }
  }
  return '';
}

function applyDefaultsToForm(settings: Settings) {
  var d = settings.defaults;
  operations.forEach(function (op) {
    var box = el('setup-form').querySelector<HTMLInputElement>('[name="' + op + '"]');
    if (box) box.checked = !!d.ops[op];
  });
  (Object.keys(d.ranges) as RangeKey[]).forEach(function (key) {
    var input = field(key);
    if (input) input.value = String(d.ranges[key]);
  });
  field('opt-duration').value = String(d.duration);
}

function renderSetup() {
  setRecentTests({ tests: store.tests(), targets: store.settings().targets });
}

/* ------------------------------ game ------------------------------ */
function beep() {
  try {
    const Ctx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!state.audioCtx) state.audioCtx = new Ctx();
    var ctx = state.audioCtx;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 660;
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
    osc.stop(ctx.currentTime + 0.13);
  } catch (e) {
    /* audio is optional */
  }
}

function requestWakeLock() {
  var settings = store.settings();
  if (!settings.wakeLock || !navigator.wakeLock) return;
  const game = state.game;
  navigator.wakeLock
    .request('screen')
    .then(function (lock) {
      if (state.game !== game || round.finished) return lock.release();
      state.wakeLock = lock;
    })
    .catch(function () {});
}

function releaseWakeLock() {
  if (state.wakeLock) {
    try {
      state.wakeLock.release();
    } catch (e) {}
    state.wakeLock = null;
  }
}

function startGame(options: GameOptions) {
  const settings = store.settings();
  const account = store.scoreAccount();
  abandonGame();
  state.options = options;

  const answer = field('game-answer');
  answer.value = '';
  batch(() => {
    setRound({
      duration: options.duration,
      timeLeft: options.duration,
      score: 0,
      finished: false,
      liveStats: settings.liveStats,
      resultNote: '',
    });
    showView('game');
  });
  location.hash = '#/play';
  answer.focus();

  state.game = engine.createGame(options, {
    onProblem(problem) {
      setRound('problem', problem.prettyProblem);
      answer.value = '';
    },
    onScore(score) {
      setRound('score', score);
      if (settings.sound) beep();
    },
    onTimeLeft(seconds) {
      setRound('timeLeft', Math.max(0, seconds));
    },
    onFinish(result) {
      finishGame(result, options, account);
    },
  });
  state.game.start();
  requestWakeLock();
}

function buildRecord(result: RoundResult, options: GameOptions) {
  var problems = result.problemLog.map(function (p) {
    return {
      problem: p.problem,
      answer: p.answer,
      timeMs: p.timeMs,
      entry: p.entry,
      op: p.op,
      keystrokes: p.keystrokes || 0,
      errors: p.errors || 0,
      pasted: !!p.pasted,
      solved: p.timeMs >= 0,
    };
  });
  var solved = problems.filter(function (p) {
    return p.solved;
  });
  var keystrokes = problems.reduce(function (s, p) {
    return s + p.keystrokes;
  }, 0);
  var errors = problems.reduce(function (s, p) {
    return s + p.errors;
  }, 0);
  var totalTimeMs = solved.reduce(function (s, p) {
    return s + p.timeMs;
  }, 0);

  const record: TestRecord = {
    id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    ts: Date.now(),
    duration: options.duration,
    score: result.score,
    solved: result.score,
    ops: {
      add: !!options.add,
      sub: !!options.sub,
      mul: !!options.mul,
      div: !!options.div,
    },
    ranges: {
      add_left_min: options.add_left_min,
      add_left_max: options.add_left_max,
      add_right_min: options.add_right_min,
      add_right_max: options.add_right_max,
      mul_left_min: options.mul_left_min,
      mul_left_max: options.mul_left_max,
      mul_right_min: options.mul_right_min,
      mul_right_max: options.mul_right_max,
    },
    keystrokes: keystrokes,
    errors: errors,
    accuracy: keystrokes ? ((keystrokes - errors) / keystrokes) * 100 : 100,
    qpm: options.duration ? (result.score / (options.duration / 60)) * 1 : 0,
    totalTimeMs: totalTimeMs,
    avgMs: solved.length ? totalTimeMs / solved.length : 0,
    problems: problems,
    consistency: null,
  };
  record.consistency = stats.consistency(record);
  return record;
}

function finishGame(result: RoundResult, options: GameOptions, account: ReturnType<typeof store.scoreAccount>) {
  releaseWakeLock();
  const record = buildRecord(result, options);
  const game = state.game;
  const saving = store.addTest(record, account);

  const goal = stats.targetFor(store.settings().targets, record.duration);
  const goalText = !goal
    ? ''
    : record.score >= goal
      ? ' · target ' + goal + ' reached ✓'
      : ' · ' + (goal - record.score) + ' short of the ' + goal + ' target';
  batch(() => {
    const status = saving instanceof Promise ? 'Waiting to sync'
      : saving ? 'Saved in this browser' : 'Could not save in this browser';
    setRound('resultNote', status + ' · score ' + record.score + ' in ' + record.duration + 's' + goalText);
    setRound('finished', true);
  });
  if (saving instanceof Promise) {
    saving.then(() => {
      if (state.game === game) setRound('resultNote', round.resultNote.replace('Waiting to sync', 'Saved'));
    }, error => {
      if (state.game === game) setRound('resultNote', 'Score sync failed · ' + error.message);
    });
  }
  renderSetup();
  updateHints();
}

function renderProgress(all: TestRecord[], filters: Filters) {
  const size = Number(state.progressWindow) || 10;
  field('f-progress-window').value = String(size);
  const pool = stats.filterTests(all, { duration: filters.duration, op: filters.op });
  const progress = stats.progress(pool, size);
  setProgressPanel({ progress, duration: filters.duration || 'all', count: pool.length });
  el('progress-sub').textContent = progress.previousCount
    ? 'latest ' + progress.recentCount + ' vs the ' + progress.previousCount + ' before' +
      (progress.previousCount < size ? ' (all there are)' : '') + ' · ignores the chart range'
    : '';
}

/* --------------------------- font note ---------------------------- */
function updateFontNote(s: Settings) {
  var note = el('font-note');
  if (!note) return;
  if (s.font !== 'atkinson') {
    note.textContent = 'Atkinson Hyperlegible is built to be easy to read.';
    return;
  }
  if (!(document.fonts && document.fonts.load)) {
    note.textContent = '';
    return;
  }
  var missing =
    'Atkinson Hyperlegible was not found, so Inter is used for now. Install the font, or put its files in the fonts folder (see fonts/README.md).';
  note.textContent = 'Checking for the font…';
  document.fonts
    .load('16px "Atkinson Hyperlegible"')
    .then(function (faces) {
      note.textContent =
        faces && faces.length ? 'Atkinson Hyperlegible is loaded.' : missing;
    })
    .catch(function () {
      note.textContent = missing;
    });
}

/* ---------------------------- shortcuts ---------------------------- */
function updateHints() {
  setShortcutsEnabled(store.settings().shortcuts !== false);
}

function openShortcuts() {
  el('shortcuts-modal').hidden = false;
  el('shortcuts-close').focus();
}

function closeShortcuts() {
  el('shortcuts-modal').hidden = true;
}

/* a field where letters are typed: shortcuts must leave those keys alone */
function isTextEntry(node: EventTarget | null) {
  if (!(node instanceof HTMLElement)) return false;
  var tag = node.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT' || node.isContentEditable) return true;
  if (tag !== 'INPUT') return false;
  return (
    ['checkbox', 'radio', 'range', 'button', 'submit', 'color', 'file'].indexOf(
      (node as HTMLInputElement).type.toLowerCase(),
    ) === -1
  );
}

function roundRunning() {
  return !!(state.game && !round.finished && view() === 'game');
}

function onShortcut(evt: KeyboardEvent) {
  if (evt.defaultPrevented || evt.ctrlKey || evt.metaKey || evt.altKey || evt.isComposing) return;
  var key = evt.key;

  /* the help window: Escape always closes it, and nothing else reacts */
  if (!el('shortcuts-modal').hidden) {
    if (key === 'Escape') {
      evt.preventDefault();
      closeShortcuts();
    }
    return;
  }
  if (qs('.modal-backdrop:not([hidden])')) return; /* a confirm dialog has the keyboard */
  if (store.settings().shortcuts === false) return;

  const target = evt.target instanceof HTMLElement ? evt.target : null;

  if (roundRunning()) {
    if (key === 'Escape') {
      evt.preventDefault();
      abandonGame();
      location.hash = '#/';
    } else if (key === 'Tab' && !evt.shiftKey && state.options) {
      evt.preventDefault();
      if (!evt.repeat) startGame(state.options);
    } else if (/^[0-9-]$/.test(key) && target !== el('game-answer') && !isTextEntry(target)) {
      el('game-answer').focus(); /* focus slipped away: the digit still lands in the answer */
    }
    return;
  }

  if (isTextEntry(target)) return;
  var roundOver = view() === 'game' && round.finished;

  if (key === 'Enter') {
    if (evt.repeat) return;
    if (target && (target.tagName === 'A' || target.tagName === 'BUTTON')) return; /* native */
    if (view() === 'setup') {
      evt.preventDefault();
      var form = el<HTMLFormElement>('setup-form');
      form.requestSubmit();
    } else if (roundOver && state.options) {
      evt.preventDefault();
      startGame(state.options);
    }
    return;
  }
  if (key === 'Escape') {
    if (roundOver) {
      evt.preventDefault();
      location.hash = '#/';
    }
    return;
  }
  if (key === '?') {
    evt.preventDefault();
    openShortcuts();
    return;
  }
  var k = String(key).toLowerCase();
  if (k === 't') location.hash = '#/';
  else if (k === 's') location.hash = '#/stats';
  else if (k === ',') location.hash = '#/settings';
}

/* ------------------------------ stats ----------------------------- */
function readFilters() {
  return {
    duration: field('f-duration').value,
    range: field('f-range').value,
    metric: field('f-metric').value as Metric,
    op: (qs('#f-ops .chip.is-active')?.dataset.op || 'all') as Operation | 'all',
  };
}

function renderStats() {
  var settings = store.settings();
  if (!state.filtersInit) {
    /* first visit: use the defaults saved in settings */
    state.filtersInit = true;
    field('f-range').value = settings.chartRange || '7d';
    field('f-metric').value = settings.metric || 'score';
  }
  var filters = readFilters();
  var all = store.tests();
  var tests = stats.filterTests(all, filters);
  var summary = stats.summarize(tests);
  var d = settings.decimals ? 2 : 0;

  /* target score: needs one round length (the filter, or the only one in the data) */
  var tgtDuration =
    filters.duration !== 'all' ? Number(filters.duration) : stats.singleDuration(tests);
  var target = tgtDuration ? stats.targetFor(settings.targets, tgtDuration) : 0;
  setStatPanels({
    summary,
    targetSummary: stats.targetSummary(tests, target),
    decimals: d,
    target,
    duration: tgtDuration,
    operations: Object.values(stats.opStats(tests)).filter(op => op.n > 0),
    bests: stats.bestsByDuration(all),
  });

  /* performance over time - one dot per round, a smoothed trend and a
     flatter long average, on a plain round-number x axis */
  var series = stats.timeSeries(tests, filters.metric);
  var metricLabel = {
    score: 'score',
    qpm: 'questions/min',
    accuracy: 'accuracy',
    avgMs: 'avg time (ms)',
  }[filters.metric];
  var trendWindow = Number(settings.trendWindow) || 5;
  var avgWindow = 10;

  var values = series.points.map(function (p) {
    return p.y;
  });
  var trendValues = stats.movingAverage(values, trendWindow);
  var avgValues = stats.movingAverage(values, avgWindow);

  var dots = series.points.map(function (p, i) {
    var acc = p.test.accuracy == null ? '—' : num(p.test.accuracy, 1) + '%';
    var shown =
      filters.metric === 'accuracy' ? num(p.y, 1) + '%' : num(p.y, 1);
    return {
      x: i + 1,
      y: p.y,
      tip:
        '<strong>Round ' +
        (i + 1) +
        '</strong><br />' +
        dateTime(p.x) +
        '<br />' +
        metricLabel +
        ': ' +
        shown +
        '<br />score ' +
        Number(p.test.score) +
        ' · ' +
        acc +
        ' acc · ' +
        Number(p.test.duration) +
        's',
    };
  });

  el('performance-sub').textContent =
    'each round · trend = ' +
    trendWindow +
    '-round average · line = ' +
    avgWindow +
    '-round average';

  /* the goal line: score, or the same goal expressed in questions/min */
  var targetY = null;
  if (target && filters.metric === 'score') targetY = target;
  else if (target && tgtDuration && filters.metric === 'qpm') targetY = target / (tgtDuration / 60);
  var scoreTop = Math.max.apply(null, values.concat([0, filters.metric === 'score' && targetY ? targetY : 0]));
  var yMaxFixed =
    filters.metric === 'accuracy'
      ? 100
      : filters.metric === 'score'
        ? scoreTop > 100
          ? charts.niceScale(0, scoreTop, 5).hi
          : 100
        : null;

  charts.performance(el('chart-performance'), {
    scatter: [
      {
        label: 'each round',
        color: 'var(--chart-dot)',
        dot: true,
        opacity: 0.6,
        points: dots,
      },
    ],
    lines: [
      {
        label: 'trend (' + trendWindow + ')',
        color: 'var(--chart-trend)',
        points: trendValues.map(function (v, i) {
          return { x: i + 1, y: v };
        }),
        smooth: true,
        width: 2.6,
      },
      {
        label: 'avg of ' + avgWindow,
        color: 'var(--chart-avg)',
        points: avgValues.map(function (v, i) {
          return { x: i + 1, y: v };
        }),
        width: 2,
      },
    ],
    yMin: 0,
    yMax: yMaxFixed,
    xFormat: function (v) {
      return String(Math.round(v));
    },
    yFormat: function (v) {
      return filters.metric === 'avgMs' ? Math.round(v) : num(v, 0);
    },
    height: 280,
    hLines: targetY
      ? [
          {
            y: targetY,
            label: 'target ' + (filters.metric === 'qpm' ? num(targetY, 1) : target),
            color: 'var(--good)',
          },
        ]
      : [],
  });

  renderProgress(all, filters);

  /* activity heatmap - the window is wider than the chart range so the
     calendar keeps its shape even on a fresh profile */
  var weeks =
    ({ '12h': 4, '24h': 8, '7d': 13, '30d': 26, all: 26 } as Record<string, number>)[filters.range] || 26;
  charts.heatmap(el('chart-heatmap'), {
    data: stats.dailyMap(all),
    metric: settings.heatmap === "tests" ? "tests" : "problems",
    weeks: weeks,
    valueLabel: settings.heatmap === 'tests' ? 'tests' : 'problems',
  });
  var heatSub = el('heatmap-sub');
  if (heatSub) {
    heatSub.textContent =
      settings.heatmap === 'tests' ? 'Tests run per day' : 'Problems solved per day';
  }

  /* distribution */
  var bins = stats.histogram(tests, 16);
  el('distribution-sub').textContent = tests.length + ' tests';
  charts.histogram(el('chart-distribution'), {
    bins: bins,
    valueLabel: 'tests',
  });

  /* history - capped and scrollable so it never runs down the page */
  field('f-history-limit').value = state.historyRows;
  var history = tests.slice().reverse();
  var limit = state.historyRows === 'all' ? history.length : Number(state.historyRows) || 50;
  var shown = history.slice(0, limit);
  el('history-sub').textContent =
    history.length > shown.length
      ? 'showing ' + shown.length + ' of ' + history.length
      : history.length + ' tests';
  setHistory({ tests: shown, targets: settings.targets, selected: -1 });
}

/* ---------------------------- settings ---------------------------- */
function renderSettings() {
  var s = store.settings();
  field('s-duration').value = String(s.defaults.duration);
  operations.forEach(function (op) {
    field('s-' + op).checked = !!s.defaults.ops[op];
  });
  (Object.keys(s.defaults.ranges) as RangeKey[]).forEach(function (key) {
    var input = field('s-' + key);
    if (input) input.value = String(s.defaults.ranges[key]);
  });
  field('s-theme').value = THEMES[s.theme] ? s.theme : 'dark';
  var themeSwatch = el('swatch-theme');
  if (themeSwatch) themeSwatch.style.setProperty('--sw', themeInfo(s.theme).accent);
  field('s-font').value = s.font === 'atkinson' ? 'atkinson' : 'default';
  updateFontNote(s);
  field('s-shortcuts').checked = s.shortcuts !== false;
  [30, 60, 120, 300, 600].forEach(function (d) {
    var input = field('s-target-' + d);
    if (input) input.value = String(stats.targetFor(s.targets, d));
  });
  qsa('#palette .swatch').forEach(function (btn) {
    btn.classList.toggle('is-active', btn.getAttribute('data-accent') === s.accent);
  });
  colorSlots.forEach(function (key) {
    var value = effectiveColor(s, key);
    var picker = field('c-' + key);
    var hex = field('c-' + key + '-hex');
    if (picker) picker.value = value;
    if (hex) hex.value = value;
  });
  field('s-fontsize').value = String(s.fontSize);
  el('s-fontsize-value').textContent = s.fontSize + 'px';
  field('s-compact').checked = !!s.compact;
  field('s-animations').checked = !!s.animations;
  field('s-sound').checked = !!s.sound;
  field('s-livestats').checked = !!s.liveStats;
  field('s-wakelock').checked = !!s.wakeLock;
  field('s-range').value = s.chartRange;
  field('s-metric').value = s.metric;
  field('s-heatmap').value = s.heatmap;
  field('s-trend').value = String(s.trendWindow || 5);
  field('s-decimals').checked = !!s.decimals;
  field('s-history').value = String(s.historyLimit);

  var kb = (store.usageBytes() / 1024).toFixed(1);
  el('storage-note').textContent = store.scoreAccount()
    ? store.tests().length + ' account rounds shown'
    : 'Storage used: ' + kb + ' KB · ' + store.tests().length + ' tests stored';
}

function saveDefaults() {
  var ops = {
    add: field('s-add').checked,
    sub: field('s-sub').checked,
    mul: field('s-mul').checked,
    div: field('s-div').checked,
  };
  if (!ops.add && !ops.sub && !ops.mul && !ops.div) {
    el('data-note').textContent = 'At least one operation must stay enabled.';
    return;
  }
  const ranges = {} as Ranges;
  ([
    'add_left_min',
    'add_left_max',
    'add_right_min',
    'add_right_max',
    'mul_left_min',
    'mul_left_max',
    'mul_right_min',
    'mul_right_max',
  ] as const).forEach(function (key) {
    var value = Number(field('s-' + key).value);
    ranges[key] = isNaN(value) ? 0 : value;
  });
  store.updateSettings({
    defaults: {
      duration: Number(field('s-duration').value),
      ops: ops,
      ranges: ranges,
    },
  });
  applyDefaultsToForm(store.settings());
  el('data-note').textContent = 'Defaults saved.';
}

function bindSettings() {
  el('s-duration').addEventListener('change', saveDefaults);
  ['s-add', 's-sub', 's-mul', 's-div'].forEach(function (id) {
    el(id).addEventListener('change', saveDefaults);
  });
  [
    's-add_left_min',
    's-add_left_max',
    's-add_right_min',
    's-add_right_max',
    's-mul_left_min',
    's-mul_left_max',
    's-mul_right_min',
    's-mul_right_max',
  ].forEach(function (id) {
    el(id).addEventListener('change', saveDefaults);
  });

  el('s-theme').addEventListener('change', function () {
    var settings = store.settings();
    var next = field('s-theme').value;
    const patch: Partial<Settings> = { theme: next };
    if (themeInfo(next).own) {
      /* a theme with its own accent: use it, and let go of a custom accent colour */
      var colors = Object.assign({}, settings.colors);
      colors.accent = '';
      patch.accent = 'theme';
      patch.colors = colors;
    }
    store.updateSettings(patch);
    applyTheme(store.settings());
    renderSettings();
  });
  el('s-font').addEventListener('change', function () {
    store.updateSettings({ font: field('s-font').value });
    applyTheme(store.settings());
    updateFontNote(store.settings());
  });
  el('s-shortcuts').addEventListener('change', function () {
    store.updateSettings({ shortcuts: field('s-shortcuts').checked });
    updateHints();
  });
  [30, 60, 120, 300, 600].forEach(function (d) {
    el('s-target-' + d).addEventListener('change', function () {
      var value = Math.max(0, Math.floor(Number(field('s-target-' + d).value)) || 0);
      const targets: Record<number, number> = {};
      targets[d] = value;
      store.updateSettings({ targets: targets });
      field('s-target-' + d).value = String(value);
    });
  });
  /* palette swatches */
  qsa('#palette .swatch').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const accent = btn.dataset.accent || 'theme';
      var settings = store.settings();
      var colors = Object.assign({}, settings.colors);
      colors.accent = ''; /* the preset takes over again */
      store.updateSettings({ accent: accent, colors: colors });
      applyTheme(store.settings());
      renderSettings();
    });
  });

  /* custom colours */
  function setCustomColor(key: ColorSlot, value: string) {
    var settings = store.settings();
    var colors = Object.assign({}, settings.colors);
    colors[key] = value;
    store.updateSettings({ colors: colors });
    applyTheme(store.settings());
    var picker = field('c-' + key);
    var hex = field('c-' + key + '-hex');
    if (picker) picker.value = value;
    if (hex) hex.value = value;
  }

  colorSlots.forEach(function (key) {
    var picker = field('c-' + key);
    var hex = field('c-' + key + '-hex');
    if (picker) {
      picker.addEventListener('input', function () {
        setCustomColor(key, picker.value);
      });
    }
    if (hex) {
      hex.addEventListener('change', function () {
        var value = hex.value.trim();
        if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) {
          hex.value = effectiveColor(store.settings(), key);
          return;
        }
        setCustomColor(key, value);
      });
    }
  });

  qsa('[data-clear-color]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const key = btn.dataset.clearColor as ColorSlot;
      var settings = store.settings();
      var colors = Object.assign({}, settings.colors);
      colors[key] = '';
      store.updateSettings({ colors: colors });
      applyTheme(store.settings());
      renderSettings();
    });
  });

  el('btn-reset-colors').addEventListener('click', function () {
    /* the settings merge treats {} as "no change", so each colour is blanked explicitly */
    store.updateSettings({
      colors: { accent: '', trend: '', avg: '', dot: '' },
      accent: 'theme',
    });
    applyTheme(store.settings());
    renderSettings();
  });
  el('s-fontsize').addEventListener('input', function () {
    store.updateSettings({ fontSize: Number(field('s-fontsize').value) });
    el('s-fontsize-value').textContent = field('s-fontsize').value + 'px';
    applyTheme(store.settings());
  });
  el('s-compact').addEventListener('change', function () {
    store.updateSettings({ compact: field('s-compact').checked });
    applyTheme(store.settings());
  });
  el('s-animations').addEventListener('change', function () {
    store.updateSettings({ animations: field('s-animations').checked });
    applyTheme(store.settings());
  });
  el('s-sound').addEventListener('change', function () {
    store.updateSettings({ sound: field('s-sound').checked });
  });
  el('s-livestats').addEventListener('change', function () {
    store.updateSettings({ liveStats: field('s-livestats').checked });
  });
  el('s-wakelock').addEventListener('change', function () {
    store.updateSettings({ wakeLock: field('s-wakelock').checked });
  });
  el('s-range').addEventListener('change', function () {
    store.updateSettings({ chartRange: field('s-range').value });
  });
  el('s-metric').addEventListener('change', function () {
    store.updateSettings({ metric: field('s-metric').value });
  });
  el('s-heatmap').addEventListener('change', function () {
    store.updateSettings({ heatmap: field('s-heatmap').value });
  });
  el('s-trend').addEventListener('change', function () {
    store.updateSettings({ trendWindow: Number(field('s-trend').value) });
  });
  el('s-decimals').addEventListener('change', function () {
    store.updateSettings({ decimals: field('s-decimals').checked });
  });
  el('s-history').addEventListener('change', function () {
    store.updateSettings({ historyLimit: Number(field('s-history').value) });
  });

  el('btn-export').addEventListener('click', function () {
    var blob = new Blob([store.exportData()], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'zetamac-tracker-' + stats.dayKey(Date.now()) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    el('data-note').textContent = store.scoreAccount()
      ? 'Exported account history.' : 'Exported ' + store.tests().length + ' tests.';
  });

  el('btn-import').addEventListener('click', function () {
    el('file-import').click();
  });

  el('file-import').addEventListener('change', function () {
    const input = field('file-import');
    const file = input.files?.[0];
    if (!file) return;
    var reader = new FileReader();
    const account = store.scoreAccount();
    reader.onload = async function () {
      try {
        if (account !== store.scoreAccount()) throw new Error('The signed-in account changed.');
        var res = await store.importData(String(reader.result));
        if (account !== store.scoreAccount()) return;
        var msg;
        if (res.format === 'backup') {
          msg = 'Restored ' + res.total + ' tests from your backup.';
        } else {
          msg = 'Imported ' + res.added + ' scores';
          if (res.skipped) msg += ' (' + res.skipped + ' already in your history)';
          msg += ' — ' + res.total + ' tests in total.';
        }
        el('data-note').textContent = msg;
        renderSettings();
      } catch (e) {
        el('data-note').textContent = 'Import failed: ' + (e instanceof Error ? e.message : String(e));
      }
    };
    reader.readAsText(file);
    input.value = '';
  });

  el('btn-clear').addEventListener('click', function () {
    const account = store.scoreAccount();
    askConfirm(
      'Delete all recorded tests?',
      account ? 'Every round in your account will be deleted from all devices.'
        : 'Every round stored in this browser will be removed. This cannot be undone.',
      'Delete everything',
    ).then(async function (confirmed) {
      if (!confirmed || account !== store.scoreAccount()) return;
      try {
        await store.clearTests();
        if (account !== store.scoreAccount()) return;
        el('data-note').textContent = 'History cleared.';
        renderSettings();
      } catch (error) {
        el('data-note').textContent = 'Could not clear history. ' + (error instanceof Error ? error.message : error);
      }
    });
  });

  el('btn-reset').addEventListener('click', function () {
    askConfirm(
      'Reset all settings?',
      'Your theme, colours and game defaults go back to their original values. Your test history is kept.',
      'Reset settings',
    ).then(function (confirmed) {
      if (!confirmed) return;
      store.resetSettings();
      applyTheme(store.settings());
      applyDefaultsToForm(store.settings());
      renderSettings();
      el('data-note').textContent = 'Settings reset.';
    });
  });
}

/* ------------------------------ init ------------------------------ */
function init() {
  var settings = store.settings();
  applyTheme(settings);
  applyDefaultsToForm(settings);

  el('setup-form').addEventListener('submit', function (evt) {
    evt.preventDefault();
    var options = readSetupForm();
    var problem = validateOptions(options);
    if (problem) {
      el('setup-error').textContent = problem;
      el('setup-error').hidden = false;
      return;
    }
    el('setup-error').hidden = true;
    startGame(options);
  });

  const listeners = new AbortController();
  const { signal } = listeners;
  document.addEventListener('keydown', onShortcut, { signal });
  el('btn-shortcuts').addEventListener('click', openShortcuts);
  el('shortcuts-close').addEventListener('click', closeShortcuts);
  el('shortcuts-modal').addEventListener('click', function (evt) {
    if (evt.target === el('shortcuts-modal')) closeShortcuts();
  });
  el('f-progress-window').addEventListener('change', function () {
    state.progressWindow = field('f-progress-window').value;
    renderStats();
  });

  var answer = field('game-answer');
  var prevValue = '';
  answer.addEventListener('input', function () {
    if (!state.game) return;
    state.game.handleInput(answer.value, prevValue);
    prevValue = answer.value;
  });
  answer.addEventListener('focus', function () {
    prevValue = answer.value;
  });

  el('try-again').addEventListener('click', function (evt) {
    evt.preventDefault();
    if (round.finished && state.options) {
      startGame(state.options);
    } else {
      location.hash = '#/';
    }
  });

  /* stats controls */
  ['f-duration', 'f-range', 'f-metric'].forEach(function (id) {
    el(id).addEventListener('change', renderStats);
  });
  qsa('#f-ops .chip').forEach(function (chip) {
    chip.addEventListener('click', function () {
      qsa('#f-ops .chip').forEach(function (c) {
        c.classList.remove('is-active');
      });
      chip.classList.add('is-active');
      renderStats();
    });
  });

  el('f-history-limit').addEventListener('change', function () {
    state.historyRows = field('f-history-limit').value;
    renderStats();
  });

  bindSettings();

  window.addEventListener('hashchange', route, { signal });
  window.addEventListener('score-history', () => {
    renderSetup();
    if (view() === 'stats') renderStats();
    if (view() === 'settings') renderSettings();
  }, { signal });
  let resizeTimer: number | undefined;
  window.addEventListener('resize', function () {
    if (!el('view-stats').hidden) {
      clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (view() === 'stats') renderStats();
      }, 150);
    }
  }, { signal });

  route();
  return () => {
    listeners.abort();
    clearTimeout(resizeTimer);
    state.game?.destroy();
    state.game = null;
    releaseWakeLock();
  };
}

export const ui = {
  init: init,
  route: route,
  renderStats: renderStats,
  startGame: startGame,
  readSetupForm: readSetupForm,
};
