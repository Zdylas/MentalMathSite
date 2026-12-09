import { For, Show } from 'solid-js';
import { num, secs, statPanels } from './ui';
import type { Operation } from './types';

const labels: Record<Operation, string> = { add: '+ Addition', sub: '− Subtraction', mul: '× Multiplication', div: '÷ Division' };

export function SummaryCards() {
  const summary = () => statPanels().summary;
  const decimals = () => statPanels().decimals;
  const target = () => statPanels().target;
  const targetSummary = () => statPanels().targetSummary;
  const cards = () => [
    ['Tests', summary().count, summary().problems + ' problems solved'],
    ['Best score', summary().bestScore, bestDate(summary().best?.ts)],
    ['Average', num(summary().avg10, decimals()), 'last 10 tests'],
    ['Average', num(summary().avg100, decimals()), 'last 100 tests'],
    ['Questions / min', num(summary().avgQpm, 1), 'average'],
    ['Accuracy', summary().avgAccuracy == null ? '—' : num(summary().avgAccuracy, 1) + '%',
      summary().avgAccuracy == null ? 'no keystroke data' : 'keystrokes correct'],
  ];
  return (
    <>
      <For each={cards()}>{([label, value, sub]) => (
        <div class="card stat-card">
          <div class="stat-label">{label}</div><div class="stat-value">{value}</div><div class="stat-sub">{sub}</div>
        </div>
      )}</For>
      <div class="card stat-card">
        <div class="stat-label">Target{target() ? ' ' + target() : ''}</div>
        <div class="stat-value">{target() ? targetSummary().hits + ' / ' + targetSummary().count : '—'}</div>
        <div class="stat-sub">
          <Show when={statPanels().duration} fallback={summary().count ? 'pick a session length' : 'no rounds yet'}>{duration => (
            <Show when={target()} fallback={<a href="#/settings">set one for {duration()}s rounds</a>}>
              {targetSummary().count === 0
                ? 'no rounds yet'
                : targetSummary().hits
                  ? Math.round((targetSummary().hits / targetSummary().count) * 100) + '% of rounds'
                  : 'best ' + targetSummary().best + ' · ' + (target() - (targetSummary().best ?? 0)) + ' short'}
            </Show>
          )}</Show>
        </div>
      </div>
    </>
  );
}

function bestDate(timestamp: number | undefined) {
  return timestamp === undefined ? 'no tests yet' : shortDate(timestamp);
}

function shortDate(timestamp: number) {
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function OperationBreakdown() {
  const rows = () => statPanels().operations;
  const maxTime = () => Math.max(0, ...rows().map(row => row.avgMs ?? 0));
  return (
    <Show when={rows().length} fallback={<p class="muted">No problems solved in this range.</p>}>
      <For each={rows()}>{row => (
        <div class="op-row">
          <span class="op-name">{labels[row.op]}</span>
          <span class="op-bar"><i style={{ width: (maxTime() ? (row.avgMs ?? 0) / maxTime() * 100 : 0).toFixed(1) + '%' }} /></span>
          <span class="op-value">{secs(row.avgMs)}</span>
          <span class="op-acc">{num(row.accuracy, 1)}%</span>
        </div>
      )}</For>
    </Show>
  );
}

export function PersonalBests() {
  return (
    <Show when={statPanels().bests.length} fallback={<p class="muted">No personal bests yet.</p>}>
      <table class="table">
        <thead><tr><th>Length</th><th>Score</th><th>Acc</th><th>Cons.</th><th>Date</th></tr></thead>
        <tbody>
          <For each={statPanels().bests}>{test => (
            <tr>
              <td>{test.duration}s</td><td class="strong">{test.score}</td>
              <td>{test.accuracy == null ? '—' : num(test.accuracy, 1) + '%'}</td>
              <td>{num(test.consistency, 0)}</td><td>{shortDate(test.ts)}</td>
            </tr>
          )}</For>
        </tbody>
      </table>
    </Show>
  );
}
