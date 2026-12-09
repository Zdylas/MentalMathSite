import { recentTests, shortcutsEnabled, view } from './ui';
import { LastTest } from './last-test';

export function Setup() {
  return (
    <section class="view" id="view-setup" hidden={view() !== 'setup'}>
      <div class="page">
        <header class="page-head">
          <h1>Arithmetic Game</h1>
          <p class="page-sub">
            A fast-paced speed drill — solve as many arithmetic problems as you can before
            the clock runs out.
          </p>
        </header>

        <div class="setup-layout">
          <section class="card">
            <div class="card-head">
              <h2>Game setup</h2>
              <span class="card-sub">Same rules as arithmetic.zetamac.com</span>
            </div>
            <form id="setup-form" class="game-options" method="post" action="#">
              <dl>
                <dt>
                  <label><input checked name="add" type="checkbox" />Addition</label>
                </dt>
                <dd>
                  Range: (<input type="text" name="add_left_min" id="add_left_min" value="2" /> to
                  <input type="text" name="add_left_max" id="add_left_max" value="100" />) + (<input
                    type="text" name="add_right_min" id="add_right_min" value="2" /> to
                  <input type="text" name="add_right_max" id="add_right_max" value="100" />)
                </dd>
                <dt>
                  <label><input checked name="sub" type="checkbox" />Subtraction</label>
                </dt>
                <dd>Addition problems in reverse.</dd>
                <dt>
                  <label><input checked name="mul" type="checkbox" />Multiplication</label>
                </dt>
                <dd>
                  Range: (<input type="text" name="mul_left_min" id="mul_left_min" value="2" /> to
                  <input type="text" name="mul_left_max" id="mul_left_max" value="12" />) × (<input
                    type="text" name="mul_right_min" id="mul_right_min" value="2" /> to
                  <input type="text" name="mul_right_max" id="mul_right_max" value="100" />)
                </dd>
                <dt>
                  <label><input checked name="div" type="checkbox" />Division</label>
                </dt>
                <dd>Multiplication problems in reverse.</dd>
              </dl>
              <p class="setup-duration">
                Duration:
                <select name="duration" id="opt-duration">
                  <option value="30">30 seconds</option>
                  <option value="60">60 seconds</option>
                  <option selected value="120">120 seconds</option>
                  <option value="300">300 seconds</option>
                  <option value="600">600 seconds</option>
                </select>
              </p>
              <p class="setup-error" id="setup-error" hidden>
                Please enable at least one operation.
              </p>
              <button class="btn primary" type="submit">Start</button>
            </form>
            <p class="key-hints left" id="setup-hints" hidden={!shortcutsEnabled()}><kbd>enter</kbd> start · <kbd>?</kbd> all shortcuts</p>
          </section>

          <aside class="card">
            <div class="card-head">
              <h2>Last test</h2>
              <span class="card-sub" id="last-test-sub">{recentTests().tests.length ? recentTests().tests.length + " rounds recorded" : ""}</span>
            </div>
            <LastTest />
            <p class="setup-links">
              <a href="#/stats">Stats</a> · <a href="#/settings">Settings</a>
            </p>
          </aside>
        </div>
      </div>
    </section>
  );
}
