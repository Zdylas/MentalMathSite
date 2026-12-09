import { Show } from 'solid-js';
import { charts } from './charts';
import { stats } from './stats';
import { dateTime, num, opLabel, recentTests, secs } from './ui';

export function LastTest() {
  const scores = () => recentTests().tests.slice(-12).map(test => test.score);
  return (
    <div id="last-test-panel" class="last-test-panel">
      <Show when={recentTests().tests.at(-1)} fallback={
        <p class="muted">No tests yet. Start a round and your results will show up here.</p>
      }>{last => {
        const target = () => stats.targetFor(recentTests().targets, last().duration);
        const met = () => last().score >= target();
        return (
          <>
            <div class="last-test-score">{last().score}</div>
            <div class="last-test-meta">{dateTime(last().ts)} · {last().duration}s · {opLabel(last().ops)}</div>
            <Show when={target()}>
              <div class="last-test-target" classList={{ 'is-hit': met() }}>
                Target {target()} · {met() ? 'reached ✓' : target() - last().score + ' short'}
              </div>
            </Show>
            <div class="last-test-grid">
              <div><span>Questions/min</span><b>{num(last().qpm, 1)}</b></div>
              <div><span>Accuracy</span><b>{last().accuracy == null ? '—' : num(last().accuracy, 1) + '%'}</b></div>
              <div><span>Avg time</span><b>{secs(last().avgMs)}</b></div>
            </div>
            <div class="last-test-trend">
              <div innerHTML={charts.sparkline(scores(), { width: 220, height: 42 })} />
              <span>last {scores().length} rounds</span>
            </div>
          </>
        );
      }}</Show>
    </div>
  );
}
