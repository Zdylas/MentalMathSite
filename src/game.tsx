import { round, shortcutsEnabled, view } from './ui';

export function Game() {
  return (
    <section class="view" id="view-game" hidden={view() !== 'game'}>
      <div class="game-stage">
        <div class="game-hud">
          <div class="hud-card">
            <div class="hud-label">Seconds left</div>
            <div class="hud-value" classList={{ "is-low": round.timeLeft <= 10 }} id="game-timer">{round.timeLeft}</div>
          </div>
          <div class="hud-card hud-right">
            <div class="hud-label">Score</div>
            <div class="hud-value" id="game-score">{round.score}</div>
          </div>
        </div>

        <div class="game-progress"><i id="game-progress" style={{ width: (round.timeLeft / round.duration) * 100 + "%" }} /></div>

        <section class="card game-card">
          <div class="game-row" id="game-active" hidden={round.finished}>
            <span class="question"><span class="problem" id="game-problem">{round.problem}</span>{' '}<span class="eq">=</span></span>
            <input
              class="answer"
              id="game-answer" aria-label="Answer" disabled={round.finished}
              autocomplete="off"
              autocapitalize="off"
              spellcheck={false}
              inputmode="numeric"
            />
          </div>
          <div class="game-over" id="game-over" hidden={!round.finished}>
            <p class="game-over-score" id="game-over-score">Score: {round.score}</p>
            <p class="game-over-links">
              <a href="#/play" id="try-again">Try again</a>
              or <a href="#/" id="change-settings">change settings</a>.
            </p>
          </div>
        </section>

        <p class="game-links" id="game-links">
          {round.finished && <>{round.resultNote} · <a href="#/stats">View stats</a></>}
        </p>
        <p class="key-hints" id="key-hints" hidden={!shortcutsEnabled() || view() !== 'game'}>
          {round.finished
            ? <><kbd>enter</kbd> play again · <kbd>esc</kbd> change settings</>
            : <><kbd>tab</kbd> restart · <kbd>esc</kbd> quit</>}
        </p>
        <p class="game-live" id="game-live" hidden={!round.liveStats}>
          Solved {round.score} · {Math.round(round.score / (round.duration / 60))} problems/min
        </p>
      </div>
    </section>
  );
}
