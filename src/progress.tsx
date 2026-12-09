import { For, Show } from 'solid-js';
import { progressPanel } from './ui';

function signed(value: number, digits: number) {
  const text = Math.abs(value).toFixed(digits);
  if (Number(text) === 0) return '0';
  return (value > 0 ? '+' : '−') + text;
}

export function Progress() {
  const progress = () => progressPanel().progress;
  return (
    <Show when={progress().previousCount} fallback={
      <p class="card-note">
        A comparison needs at least {progress().size + 1} rounds{progressPanel().duration === 'all' ? '' : ' of ' + progressPanel().duration + 's'} ({progressPanel().count} so far). Try a smaller window.
      </p>
    }>
      <div class="progress-wrap">
        <table class="table progress-table">
          <thead><tr><th>Metric</th><th class="num">Before</th><th class="num">Latest</th><th class="num">Change</th><th class="num">%</th></tr></thead>
          <tbody>
            <For each={progress().rows}>{(row, index) => {
              const show = (value: number | null) => value === null ? '—' : value.toFixed(row.digits) + row.unit;
              const verdict = row.verdict === 'same' ? 'about the same' : row.verdict || undefined;
              const deltaClass = 'num delta' + (row.verdict ? ' is-' + row.verdict : '');
              const arrow = row.delta === null || row.verdict === 'same' ? '' : row.delta > 0 ? '▲ ' : '▼ ';
              return (
                <>
                  <Show when={progress().rows[index() - 1]?.group !== row.group}>
                    <tr class="group"><td colspan={5}>{row.group}</td></tr>
                  </Show>
                  <tr>
                    <td class="label">{row.label}</td>
                    <td class="num">{show(row.previous)}</td>
                    <td class="num">{show(row.latest)}</td>
                    <td class={deltaClass} title={verdict}>
                      {row.delta === null ? '—' : arrow + signed(row.delta, row.digits) + (row.changeUnit === '%' ? '' : row.changeUnit)}
                    </td>
                    <td class={deltaClass} title={verdict}>{row.pct === null ? '—' : signed(row.pct, 1) + '%'}</td>
                  </tr>
                </>
              );
            }}</For>
          </tbody>
        </table>
      </div>
      <p class="card-note" style={{ 'margin-top': '12px' }}>
        Green is better, red is worse (for times, lower is better). Times and accuracy by operation need rounds recorded in this app.
        {progress().mixedLengths && progressPanel().duration === 'all' && ' Round lengths are mixed here, so pick a session length for a like-for-like score comparison.'}
      </p>
    </Show>
  );
}
