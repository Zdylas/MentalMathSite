import type { Metric, Operation, TestRecord } from './types';

export interface Filters {
  duration?: string;
  range?: string;
  op?: Operation | 'all';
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

export const stats = {
  targetFor: targetFor,
  singleDuration: singleDuration,
  RANGES: RANGES,
  rangeMs: rangeMs,
  metricValue: metricValue,
  filterTests: filterTests,
  timeSeries: timeSeries,
  histogram: histogram,
  dailyMap: dailyMap,
  dayKey: dayKey,
  consistency: consistency,
  movingAverage: rollingAverage,
  mean: mean,
  stdev: stdev,
};
