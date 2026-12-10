import { stats } from './stats';

interface Point {
  x: number;
  y: number;
  tip?: string;
}

interface Series {
  label: string;
  color: string;
  points: Point[];
  opacity?: number;
  dot?: boolean;
  radius?: number;
  width?: number;
  smooth?: boolean;
  dashed?: boolean;
}

interface PerformanceChartOptions {
  scatter: Series[];
  lines: Series[];
  hLines?: { y: number; label: string; color: string; width?: number }[];
  yMin?: number;
  yMax?: number | null;
  height?: number;
  xFormat?: (value: number) => string;
  yFormat?: (value: number) => string | number;
  emptyText?: string;
}

interface HistogramOptions {
  valueLabel?: string;
  bins: { x0: number; x1: number; count: number }[];
  color?: string;
  height?: number;
  emptyText?: string;
}

interface HeatmapOptions {
  data: Record<string, { problems: number; tests: number; score: number }>;
  metric?: 'problems' | 'tests' | 'score';
  valueLabel?: string;
}

/* ------------------------------------------------------------------
   charts.ts - dependency free SVG charts (performance, histogram,
   heatmap, sparkline) with a shared hover tooltip.
   ------------------------------------------------------------------ */

var NS = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(name: K, attrs?: Record<string, string | number | null | undefined>) {
  var node = document.createElementNS(NS, name);
  if (attrs) {
    Object.keys(attrs).forEach(function (key) {
      if (attrs[key] !== null && attrs[key] !== undefined) node.setAttribute(key, String(attrs[key]));
    });
  }
  return node;
}

function clear(node: HTMLElement) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

function tipNode() {
  var t = document.getElementById('chart-tooltip');
  if (!t) {
    t = document.createElement('div');
    t.id = 'chart-tooltip';
    t.className = 'tooltip';
    document.body.appendChild(t);
  }
  return t;
}

function showTip(evt: MouseEvent, html: string) {
  var t = tipNode();
  t.innerHTML = html;
  t.hidden = false;
  var rect = t.getBoundingClientRect();
  var width = document.documentElement.clientWidth;
  var height = document.documentElement.clientHeight;
  var x = evt.clientX + 14;
  var y = evt.clientY + 14;
  if (x + rect.width > width - 8) x = evt.clientX - rect.width - 14;
  if (y + rect.height > height - 8) y = evt.clientY - rect.height - 14;
  t.style.left = Math.max(8, Math.min(x, width - rect.width - 8)) + 'px';
  t.style.top = Math.max(8, Math.min(y, height - rect.height - 8)) + 'px';
}

function hideTip() {
  tipNode().hidden = true;
}

function bindTip(mark: Element, html: string) {
  const show = (event: Event) => {
    if (event instanceof MouseEvent) showTip(event, html);
  };
  mark.addEventListener('mouseenter', show);
  mark.addEventListener('click', show);
  mark.addEventListener('mouseleave', hideTip);
}

function niceStep(range: number, count: number) {
  var raw = Math.abs(range) / (count || 1);
  if (!raw || !isFinite(raw)) raw = 1;
  var mag = Math.pow(10, Math.floor(Math.log10(raw)));
  var norm = raw / mag;
  var step;
  if (norm <= 1) step = 1;
  else if (norm <= 2) step = 2;
  else if (norm <= 5) step = 5;
  else step = 10;
  return step * mag;
}

function niceScale(min: number, max: number, count: number) {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  var step = niceStep(max - min, count);
  var lo = Math.floor(min / step) * step;
  var hi = Math.ceil(max / step) * step;
  if (hi === lo) hi = lo + step;
  var ticks = [];
  for (var v = lo; v <= hi + step * 0.001; v += step) {
    ticks.push(Math.round(v * 1e6) / 1e6);
  }
  return { lo: lo, hi: hi, ticks: ticks };
}

function emptyState(container: HTMLElement, message: string) {
  var div = document.createElement('div');
  div.className = 'chart-empty';
  div.textContent = message;
  container.appendChild(div);
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

/* straight polyline path */
function linePath(points: Point[]) {
  var d = '';
  points.forEach(function (p, i) {
    d += (i ? ' L ' : 'M ') + p.x.toFixed(1) + ' ' + p.y.toFixed(1);
  });
  return d;
}

/* catmull-rom style smooth curve, clamped inside the plot area */
function smoothPath(points: Point[], lo: number, hi: number) {
  if (points.length < 3) return linePath(points);
  var d = 'M ' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1);
  for (var i = 0; i < points.length - 1; i++) {
    var p0 = points[i - 1] || points[i];
    var p1 = points[i];
    var p2 = points[i + 1];
    var p3 = points[i + 2] || p2;
    var c1x = p1.x + (p2.x - p0.x) / 6;
    var c1y = clamp(p1.y + (p2.y - p0.y) / 6, lo, hi);
    var c2x = p2.x - (p3.x - p1.x) / 6;
    var c2y = clamp(p2.y - (p3.y - p1.y) / 6, lo, hi);
    d +=
      ' C ' +
      c1x.toFixed(1) +
      ' ' +
      c1y.toFixed(1) +
      ', ' +
      c2x.toFixed(1) +
      ' ' +
      c2y.toFixed(1) +
      ', ' +
      p2.x.toFixed(1) +
      ' ' +
      p2.y.toFixed(1);
  }
  return d;
}

/* ------------------------------------------------------------------
   performanceChart - one dot per round, a smoothed trend line and a
   flatter moving average, on a plain index x axis.

   cfg = {
     scatter: [{label, color, points:[{x, y, tip}]}],
     lines:   [{label, color, points:[{x, y}], smooth, dashed}],
     yMin, yMax, fixedScale, height, xFormat, yFormat, tipFormat
   }
   ------------------------------------------------------------------ */
function performanceChart(container: HTMLElement, cfg: PerformanceChartOptions) {
  clear(container);
  var scatter = cfg.scatter || [];
  var lines = cfg.lines || [];
  if (!scatter.length && !lines.length) {
    emptyState(container, cfg.emptyText || 'No data in selected range.');
    return;
  }

  var w = container.clientWidth || 640;
  var h = cfg.height || 280;
  var pad = { l: 46, r: 18, t: 18, b: 30 };
  var legendX = pad.l;
  var legendY = 10;
  const legend = scatter.concat(lines, (cfg.hLines || []).map(line => ({
    label: line.label, color: line.color, dashed: true, points: [],
  }))).flatMap(series => {
    if (!series.label) return [];
    const width = 22 + series.label.length * 6.5;
    if (legendX !== pad.l && legendX + width > w) {
      legendX = pad.l;
      legendY += 16;
    }
    const entry = { series, label: series.label, x: legendX, y: legendY };
    legendX += width;
    return [entry];
  });
  pad.t = legendY + 8;
  var innerW = w - pad.l - pad.r;
  var innerH = h - pad.t - pad.b;

  const allX: number[] = [];
  const allY: number[] = [];
  scatter.concat(lines).forEach(function (s) {
    (s.points || []).forEach(function (p) {
      allX.push(p.x);
      allY.push(p.y);
    });
  });
  if (!allX.length) {
    emptyState(container, cfg.emptyText || 'No data in selected range.');
    return;
  }
  (cfg.hLines || []).forEach(function (h) {
    allY.push(h.y);
  });

  var xMin = Math.min.apply(null, allX);
  var xMax = Math.max.apply(null, allX);
  if (xMin === xMax) {
    xMin -= 0.5;
    xMax += 0.5;
  }

  var yMin = cfg.yMin != null ? cfg.yMin : 0;
  var yMax = cfg.yMax;
  if (yMax == null) {
    var observedMax = Math.max.apply(null, allY);
    var scale = niceScale(yMin, observedMax, 5);
    yMin = scale.lo;
    yMax = scale.hi;
  }
  if (yMax === yMin) yMax = yMin + 1;

  var sx = function (v: number) {
    return pad.l + ((v - xMin) / (xMax - xMin)) * innerW;
  };
  const upper = yMax;
  var sy = function (v: number) {
    return pad.t + innerH - ((v - yMin) / (upper - yMin)) * innerH;
  };

  var root = svg('svg', {
    viewBox: '0 0 ' + w + ' ' + h,
    width: '100%',
    height: h,
    class: 'chart-svg',
    role: 'img',
  });

  /* gridlines */
  var tickStep = niceStep(yMax - yMin, 5);
  for (var t = yMin; t <= yMax + tickStep * 0.001; t += tickStep) {
    var y = sy(t);
    root.appendChild(
      svg('line', { x1: pad.l, y1: y, x2: w - pad.r, y2: y, class: 'grid-line' }),
    );
    var lbl = svg('text', { x: pad.l - 8, y: y + 4, class: 'axis-label', 'text-anchor': 'end' });
    lbl.textContent = String(cfg.yFormat ? cfg.yFormat(t) : Math.round(t));
    root.appendChild(lbl);
  }

  /* horizontal reference lines (the target score) */
  (cfg.hLines || []).forEach(function (h) {
    var hy = sy(h.y);
    if (hy < pad.t - 0.5 || hy > pad.t + innerH + 0.5) return;
    root.appendChild(
      svg('line', {
        x1: pad.l,
        y1: hy,
        x2: w - pad.r,
        y2: hy,
        stroke: h.color,
        'stroke-width': h.width || 1.6,
        'stroke-dasharray': '6 4',
        class: 'target-line',
      }),
    );
  });

  /* x labels - evenly spaced round numbers */
  var labelCount = Math.min(6, Math.max(2, Math.round(xMax - xMin) + 1));
  var lastLabel = null;
  for (var i = 0; i < labelCount; i++) {
    var value = Math.round(xMin + ((xMax - xMin) * i) / (labelCount - 1));
    var text = cfg.xFormat ? cfg.xFormat(value) : String(value);
    if (lastLabel !== null && text === lastLabel) continue;
    lastLabel = text;
    var tx = svg('text', {
      x: sx(value),
      y: h - 10,
      class: 'axis-label',
      'text-anchor': i === 0 ? 'start' : i === labelCount - 1 ? 'end' : 'middle',
    });
    tx.textContent = text;
    root.appendChild(tx);
  }

  /* lines */
  lines.forEach(function (s) {
    var pts = (s.points || []).map(function (p) {
      return { x: sx(p.x), y: sy(p.y) };
    });
    if (!pts.length) return;
    var d = s.smooth ? smoothPath(pts, pad.t, pad.t + innerH) : linePath(pts);
    root.appendChild(
      svg('path', {
        d: d,
        fill: 'none',
        stroke: s.color,
        'stroke-width': s.width || 2.5,
        'stroke-dasharray': s.dashed ? '5 4' : null,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      }),
    );
  });

  /* scatter points */
  const renderedDots: { circle: Element; tip: string }[] = [];
  scatter.forEach(function (s) {
    (s.points || []).forEach(function (p) {
      var circle = svg('circle', {
        cx: sx(p.x),
        cy: sy(p.y),
        r: s.radius || 3.2,
        fill: s.color,
        opacity: s.opacity == null ? 0.55 : s.opacity,
        class: 'chart-point',
      });
      const tip = p.tip || '';
      circle.addEventListener('mouseenter', function (event) {
        circle.setAttribute('r', String((s.radius || 3.2) + 2.5));
        if (tip && event instanceof MouseEvent) showTip(event, tip);
      });
      circle.addEventListener('mouseleave', function () {
        circle.setAttribute('r', String(s.radius || 3.2));
        hideTip();
      });
      renderedDots.push({ circle, tip });
      root.appendChild(circle);
    });
  });

  if (renderedDots.length) {
    root.addEventListener('click', function (event) {
      if (!(event instanceof MouseEvent)) return;
      let nearest: { tip: string; dist: number } | null = null;
      for (const dot of renderedDots) {
        if (!dot.tip) continue;
        const rect = dot.circle.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dist = Math.hypot(event.clientX - cx, event.clientY - cy);
        if (dist <= 22 && (!nearest || dist < nearest.dist)) {
          nearest = { tip: dot.tip, dist };
        }
      }
      if (nearest) showTip(event, nearest.tip);
    });
  }

  /* legend */
  legend.forEach(function ({ series: s, label, x, y }) {
    if (s.dot) {
      root.appendChild(
        svg('circle', {
          cx: x + 4,
          cy: y - 4,
          r: 3.5,
          fill: s.color,
          opacity: s.opacity == null ? 0.55 : s.opacity,
        }),
      );
    } else {
      root.appendChild(
        svg('rect', {
          x: x,
          y: y - 7,
          width: 10,
          height: 3,
          rx: 1.5,
          fill: s.color,
          opacity: s.dashed ? 0.7 : 1,
        }),
      );
    }
    var text = svg('text', { x: x + 13, y, class: 'legend-label' });
    text.textContent = label;
    root.appendChild(text);
  });

  container.appendChild(root);
}

/* -------------------------- histogram ----------------------------- */
function histogram(container: HTMLElement, cfg: HistogramOptions) {
  clear(container);
  var bins = cfg.bins || [];
  if (!bins.length || !bins.some(function (b) {
    return b.count > 0;
  })) {
    emptyState(container, cfg.emptyText || 'No data in selected range.');
    return;
  }
  var w = Math.max(260, container.clientWidth || 520);
  var h = cfg.height || 220;
  var pad = { l: 34, r: 12, t: 14, b: 30 };
  var innerW = w - pad.l - pad.r;
  var innerH = h - pad.t - pad.b;
  var maxCount = bins.reduce(function (m, b) {
    return Math.max(m, b.count);
  }, 0);
  var slot = innerW / bins.length;
  var barW = Math.max(3, slot * 0.72);

  var root = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, width: '100%', height: h, class: 'chart-svg' });

  var ticks = 4;
  for (var i = 0; i <= ticks; i++) {
    var value = (maxCount / ticks) * i;
    var y = pad.t + innerH - (value / (maxCount || 1)) * innerH;
    root.appendChild(
      svg('line', { x1: pad.l, y1: y, x2: w - pad.r, y2: y, class: 'grid-line' }),
    );
    var lbl = svg('text', { x: pad.l - 8, y: y + 4, class: 'axis-label', 'text-anchor': 'end' });
    lbl.textContent = String(Math.round(value));
    root.appendChild(lbl);
  }

  bins.forEach(function (b, idx) {
    var barH = (b.count / (maxCount || 1)) * innerH;
    var x = pad.l + slot * idx + (slot - barW) / 2;
    var y = pad.t + innerH - barH;
    var rect = svg('rect', {
      x: x,
      y: y,
      width: barW,
      height: Math.max(b.count ? 2 : 0, barH),
      rx: 2,
      fill: cfg.color || 'var(--accent)',
      opacity: 0.85,
      class: 'chart-bar',
    });
    bindTip(rect, '<strong>' + Math.round(b.x0) + ' – ' + Math.round(b.x1) +
      '</strong><br />' + (cfg.valueLabel || 'tests') + ': ' + b.count);
    root.appendChild(rect);
    if (b.count) {
      var count = svg('text', {
        x: x + barW / 2,
        y: y - 4,
        class: 'axis-label',
        'text-anchor': 'middle',
      });
      count.textContent = String(b.count);
      root.appendChild(count);
    }
  });

  var first = bins[0];
  var last = bins[bins.length - 1];
  var x1 = svg('text', { x: pad.l, y: h - 10, class: 'axis-label', 'text-anchor': 'start' });
  x1.textContent = String(Math.round(first.x0));
  root.appendChild(x1);
  var x2 = svg('text', { x: w - pad.r, y: h - 10, class: 'axis-label', 'text-anchor': 'end' });
  x2.textContent = String(Math.round(last.x1));
  root.appendChild(x2);

  container.appendChild(root);
}

/* --------------------------- heatmap ----------------------------- */
function heatmap(container: HTMLElement, cfg: HeatmapOptions) {
  const touchLayout = matchMedia('(max-width: 640px), (pointer: coarse)').matches;
  const previousLeft = container.scrollLeft;
  const atRecentEnd = previousLeft >= container.scrollWidth - container.clientWidth - 1;
  clear(container);
  var data = cfg.data || {};
  var metric = cfg.metric || 'problems';
  const weeks = 53;
  var gap = 3;
  var padL = 30;
  var padT = 18;

  var today = new Date();
  today.setHours(0, 0, 0, 0);
  var dow = (today.getDay() + 6) % 7; // monday = 0
  /* calendar arithmetic, not millisecond arithmetic: adding n * 86400000 ms
     lands on the wrong day across a daylight-saving change */
  function addDays(d: Date, n: number) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }
  var thisMonday = addDays(today, -dow);
  const firstDay = addDays(today, -364);
  const firstKey = stats.dayKey(firstDay.getTime());
  const lastKey = stats.dayKey(today.getTime());

  var available = container.clientWidth || 420;
  var cell = Math.max(
    touchLayout ? 14 : 8,
    Math.min(20, (available - padL - (weeks - 1) * gap) / weeks),
  );

  var maxValue = 0;
  Object.keys(data).forEach(function (key) {
    if (key < firstKey || key > lastKey) return;
    var v = data[key][metric] || 0;
    if (v > maxValue) maxValue = v;
  });

  function level(value: number) {
    if (!value) return 0;
    if (maxValue <= 1) return 4;
    var ratio = value / maxValue;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  }

  var w = padL + weeks * cell + (weeks - 1) * gap;
  var h = padT + 7 * (cell + gap) + 6;

  var root = svg('svg', {
    viewBox: '0 0 ' + w + ' ' + h,
    width: '100%',
    height: h,
    class: 'chart-svg heatmap',
    preserveAspectRatio: 'xMinYMin meet',
    style: 'min-width: ' + w + 'px',
  });

  const monthLabels: { month: number; x: number }[] = [];
  for (var col = 0; col < weeks; col++) {
    const x = padL + col * (cell + gap);
    var weekStart = addDays(thisMonday, -(weeks - 1 - col) * 7);
    for (var row = 0; row < 7; row++) {
      var date = addDays(weekStart, row);
      if (date < firstDay || date > today) continue;
      var key = stats.dayKey(date.getTime());
      var entry = data[key];
      var value = entry ? entry[metric] || 0 : 0;
      var y = padT + row * (cell + gap);
      var rect = svg('rect', {
        x: x,
        y: y,
        width: cell,
        height: cell,
        rx: 3,
        class: 'heat-cell heat-' + level(value),
      });
      bindTip(rect, '<strong>' + date.toLocaleDateString(undefined, {
        weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
      }) + '</strong><br />' + (cfg.valueLabel || 'problems') + ': ' + value);
      root.appendChild(rect);
    }
    var month = (weekStart < firstDay ? firstDay : weekStart).getMonth();
    if (monthLabels.length === 0 || monthLabels[monthLabels.length - 1].month !== month) {
      monthLabels.push({ month: month, x: x });
    }
  }

  monthLabels.forEach(function (m) {
    var text = svg('text', { x: m.x, y: 11, class: 'axis-label', 'text-anchor': 'start' });
    text.textContent = new Date(2020, m.month, 1).toLocaleDateString(undefined, { month: 'short' });
    root.appendChild(text);
  });

  ['Mon', 'Wed', 'Fri'].forEach(function (label, idx) {
    var row = idx * 2;
    var text = svg('text', {
      x: padL - 6,
      y: padT + row * (cell + gap) + cell - 2,
      class: 'axis-label',
      'text-anchor': 'end',
    });
    text.textContent = label;
    root.appendChild(text);
  });

  container.appendChild(root);
  if (touchLayout) container.scrollLeft = atRecentEnd ? container.scrollWidth : previousLeft;
}

/* -------------------------- sparkline ---------------------------- */
function sparkline(values: number[], opts: { width?: number; height?: number } = {}) {
  var w = opts.width || 90;
  var h = opts.height || 22;
  if (!values || values.length < 2) {
    return '<svg width="' + w + '" height="' + h + '"></svg>';
  }
  var min = Math.min.apply(null, values);
  var max = Math.max.apply(null, values);
  if (min === max) {
    min -= 1;
    max += 1;
  }
  var d = '';
  values.forEach(function (v, i) {
    var x = (i / (values.length - 1)) * (w - 2) + 1;
    var y = h - 2 - ((v - min) / (max - min)) * (h - 4);
    d += (i ? ' L ' : 'M ') + x.toFixed(1) + ' ' + y.toFixed(1);
  });
  return (
    '<svg width="' +
    w +
    '" height="' +
    h +
    '" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" class="sparkline"><path d="' +
    d +
    '" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-linejoin="round" /></svg>'
  );
}

export const charts = {
  performance: performanceChart,
  histogram: histogram,
  heatmap: heatmap,
  sparkline: sparkline,
  niceScale: niceScale,
  showTip: showTip,
  hideTip: hideTip,
};
