import { For, Show } from 'solid-js';
import { charts } from './charts';
import { dateTime, history, num, opLabel, secs, selectHistory } from './ui';
import { stats } from './stats';
import type { TestRecord } from './types';

function RoundDetail(props: { test: TestRecord }) {
  const test = props.test;
  const problems = test.problems || [];
  const mistakes = problems.filter(problem => problem.errors > 0);
  return (
    <div class="detail">
      <Show when={problems.length} fallback={
        <>
          <div class="detail-meta">
            score {test.score} · {test.duration}s · {num(test.qpm, 1)} questions/min · {dateTime(test.ts)}
          </div>
          <div class="detail-errors">Imported from a score log — no per-problem data was recorded.</div>
        </>
      }>
        <div class="detail-meta">
          score {test.score} · {test.duration}s · accuracy {num(test.accuracy, 1)}% · consistency {num(test.consistency, 0)} · {test.keystrokes} keystrokes, {test.errors} errors · average {secs(test.avgMs)}
        </div>
        <div class="problem-chips">
          <For each={problems}>{problem => (
            <span
              class="chip-problem"
              classList={{ unsolved: !problem.solved, 'has-errors': !!problem.errors }}
              title={`${problem.problem} = ${problem.answer} · ${problem.solved ? secs(problem.timeMs) : 'unanswered'} · ${problem.errors} errors`}
            >{problem.problem}</span>
          )}</For>
        </div>
        <Show when={mistakes.length}>
          <div class="detail-errors">
            Problems with mistakes: {mistakes.map(problem => `${problem.problem} = ${problem.answer}`).join(', ')}
          </div>
        </Show>
      </Show>
    </div>
  );
}

export function History() {
  return (
    <Show when={history().tests.length} fallback={
      <p class="muted">No tests recorded yet. Play a round to start your history.</p>
    }>
      <table class="table history">
        <thead><tr><th>Score</th><th>Acc</th><th>Q/min</th><th>Avg</th><th>Length</th><th>Ops</th><th>Trend</th><th>Date</th></tr></thead>
        <tbody>
          <For each={history().tests}>{(test, index) => {
            const target = () => stats.targetFor(history().targets, test.duration);
            const expanded = () => history().selected === index();
            return (
              <>
                <tr
                  class="row-click"
                  data-id={test.id}
                  tabindex={0}
                  aria-expanded={expanded()}
                  onClick={() => selectHistory(index())}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      selectHistory(index());
                    }
                  }}
                >
                  <td class="strong">
                    {test.score}
                    <Show when={target() && test.score >= target()}>
                      {' '}<span class="hit-mark" title={'Reached the target of ' + target()} aria-label="target reached">✓</span>
                    </Show>
                  </td>
                  <td>{test.accuracy == null ? '—' : num(test.accuracy, 1) + '%'}</td>
                  <td>{num(test.qpm, 1)}</td>
                  <td>{secs(test.avgMs)}</td>
                  <td>{test.duration}s</td>
                  <td>{opLabel(test.ops)}</td>
                  <td innerHTML={charts.sparkline(history().tests.slice(index(), index() + 12).reverse().map(round => round.score))} />
                  <td>{dateTime(test.ts)}</td>
                </tr>
                <tr class="detail-row" data-detail={test.id} hidden={!expanded()}>
                  <td colspan={8}><Show when={expanded()}><RoundDetail test={test} /></Show></td>
                </tr>
              </>
            );
          }}</For>
        </tbody>
      </table>
    </Show>
  );
}
