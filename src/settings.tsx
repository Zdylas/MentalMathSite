import { view } from './ui';

export function Settings() {
  return (
    <section class="view" id="view-settings" hidden={view() !== 'settings'}>
      <div class="page">
        <header class="page-head">
          <h1>Settings</h1>
          <p class="page-sub">Preferences are saved in this browser</p>
        </header>

        <section class="card">
          <div class="card-head"><h2>Game defaults</h2></div>
          <p class="card-note">
            These pre-fill the start screen. The drill itself behaves exactly like
            zetamac.
          </p>
          <div class="settings-grid">
            <div class="field">
              <label for="s-duration">Duration</label>
              <select id="s-duration">
                <option value="30">30 seconds</option>
                <option value="60">60 seconds</option>
                <option value="120">120 seconds</option>
                <option value="300">300 seconds</option>
                <option value="600">600 seconds</option>
              </select>
            </div>
            <div class="field">
              <label>Operations</label>
              <div class="chips">
                <label class="toggle-chip"><input type="checkbox" id="s-add" />Addition</label>
                <label class="toggle-chip"><input type="checkbox" id="s-sub" />Subtraction</label>
                <label class="toggle-chip"><input type="checkbox" id="s-mul" />Multiplication</label>
                <label class="toggle-chip"><input type="checkbox" id="s-div" />Division</label>
              </div>
            </div>
            <div class="field">
              <label>Addition range</label>
              <div class="range-row">
                <span class="range-part">
                  (<input type="number" id="s-add_left_min" /> to
                  <input type="number" id="s-add_left_max" />)
                </span>
                <span class="range-op">+</span>
                <span class="range-part">
                  (<input type="number" id="s-add_right_min" /> to
                  <input type="number" id="s-add_right_max" />)
                </span>
              </div>
            </div>
            <div class="field">
              <label>Multiplication range</label>
              <div class="range-row">
                <span class="range-part">
                  (<input type="number" id="s-mul_left_min" /> to
                  <input type="number" id="s-mul_left_max" />)
                </span>
                <span class="range-op">×</span>
                <span class="range-part">
                  (<input type="number" id="s-mul_right_min" /> to
                  <input type="number" id="s-mul_right_max" />)
                </span>
              </div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2>Appearance</h2></div>
          <div class="settings-grid">
            <div class="field">
              <label for="s-theme">Theme</label>
              <select id="s-theme">
                <option value="dark">Dark</option>
                <option value="light">Light</option>
                <option value="8008">8008</option>
              </select>
            </div>
            <div class="field">
              <label for="s-font">Font</label>
              <select id="s-font">
                <option value="default">Inter (default)</option>
                <option value="atkinson">Atkinson Hyperlegible</option>
              </select>
              <p class="card-note" id="font-note"></p>
            </div>
            <div class="field">
              <label for="s-fontsize">Interface size</label>
              <div class="range-row">
                <input type="range" id="s-fontsize" min="14" max="20" step="1" />
                <span class="range-value" id="s-fontsize-value">16px</span>
              </div>
            </div>
            <div class="field">
              <label>Layout</label>
              <div class="chips">
                <label class="toggle-chip"><input type="checkbox" id="s-compact" />Compact cards</label>
                <label class="toggle-chip"><input type="checkbox" id="s-animations" />Animations</label>
              </div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2>Gameplay</h2></div>
          <p class="card-note">
            Extras. With every option off, the drill is identical to zetamac (keyboard
            shortcuts are on by default).
          </p>
          <div class="settings-grid">
            <div class="field">
              <label>Extras</label>
              <div class="chips">
                <label class="toggle-chip"><input type="checkbox" id="s-sound" />Sound on answer</label>
                <label class="toggle-chip"><input type="checkbox" id="s-livestats" />Live stats under the card</label>
                <label class="toggle-chip"><input type="checkbox" id="s-wakelock" />Keep screen awake</label>
              </div>
            </div>
            <div class="field">
              <label>Keyboard</label>
              <div class="chips">
                <label class="toggle-chip"><input type="checkbox" id="s-shortcuts" />Keyboard shortcuts</label>
              </div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2>Target score</h2>
            <span class="card-sub">Per round length · 0 turns it off</span>
          </div>
          <p class="card-note">
            Draws a dashed goal line on the performance chart, shows how often you reach it on
            the stats page, and puts a ✓ next to rounds that did.
          </p>
          <div class="settings-grid">
            <div class="field">
              <label for="s-target-30">30 seconds</label>
              <input type="number" id="s-target-30" min="0" step="1" />
            </div>
            <div class="field">
              <label for="s-target-60">60 seconds</label>
              <input type="number" id="s-target-60" min="0" step="1" />
            </div>
            <div class="field">
              <label for="s-target-120">120 seconds</label>
              <input type="number" id="s-target-120" min="0" step="1" />
            </div>
            <div class="field">
              <label for="s-target-300">300 seconds</label>
              <input type="number" id="s-target-300" min="0" step="1" />
            </div>
            <div class="field">
              <label for="s-target-600">600 seconds</label>
              <input type="number" id="s-target-600" min="0" step="1" />
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <h2>Colours</h2>
            <span class="card-sub">Pick a palette, or set each line exactly</span>
          </div>
          <div class="settings-grid">
            <div class="field">
              <label>Accent palette</label>
              <div class="chips" id="palette">
                <button class="swatch" id="swatch-theme" data-accent="theme" style="--sw: #e2b714" title="Theme default"></button>
                <button class="swatch" data-accent="yellow" style="--sw: #e2b714" title="Yellow"></button>
                <button class="swatch" data-accent="green" style="--sw: #81b64c" title="Green"></button>
                <button class="swatch" data-accent="blue" style="--sw: #3a88c5" title="Blue"></button>
                <button class="swatch" data-accent="purple" style="--sw: #a880ff" title="Purple"></button>
                <button class="swatch" data-accent="red" style="--sw: #ca4754" title="Red"></button>
                <button class="swatch" data-accent="orange" style="--sw: #f28c28" title="Orange"></button>
                <button class="swatch" data-accent="pink" style="--sw: #ff5c8a" title="Pink"></button>
                <button class="swatch" data-accent="cyan" style="--sw: #35c4c4" title="Cyan"></button>
                <button class="swatch" data-accent="mono" style="--sw: #e8e8e8" title="Monochrome"></button>
              </div>
              <p class="card-note">
                The palette sets the accent used across the interface. Custom colours below
                override it.
              </p>
            </div>
            <div class="field">
              <label>Custom colours</label>
              <div class="color-rows">
                <div class="color-row">
                  <span class="color-label">Accent</span>
                  <input type="color" id="c-accent" />
                  <input type="text" class="hex" id="c-accent-hex" maxlength={7} spellcheck={false} />
                  <button class="link-btn" data-clear-color="accent">default</button>
                </div>
                <div class="color-row">
                  <span class="color-label">Trend line</span>
                  <input type="color" id="c-trend" />
                  <input type="text" class="hex" id="c-trend-hex" maxlength={7} spellcheck={false} />
                  <button class="link-btn" data-clear-color="trend">default</button>
                </div>
                <div class="color-row">
                  <span class="color-label">Average line</span>
                  <input type="color" id="c-avg" />
                  <input type="text" class="hex" id="c-avg-hex" maxlength={7} spellcheck={false} />
                  <button class="link-btn" data-clear-color="avg">default</button>
                </div>
                <div class="color-row">
                  <span class="color-label">Round dots</span>
                  <input type="color" id="c-dot" />
                  <input type="text" class="hex" id="c-dot-hex" maxlength={7} spellcheck={false} />
                  <button class="link-btn" data-clear-color="dot">default</button>
                </div>
              </div>
              <div class="btn-row">
                <button class="btn" id="btn-reset-colors">Reset colours</button>
              </div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2>Stats</h2></div>
          <div class="settings-grid">
            <div class="field">
              <label for="s-range">Default chart range</label>
              <select id="s-range">
                <option value="12h">12h</option>
                <option value="24h">24h</option>
                <option value="7d">7d</option>
                <option value="30d">30d</option>
                <option value="all">All</option>
              </select>
            </div>
            <div class="field">
              <label for="s-metric">Default metric</label>
              <select id="s-metric">
                <option value="score">Score</option>
                <option value="qpm">Questions / min</option>
                <option value="accuracy">Accuracy</option>
                <option value="avgMs">Avg time / problem</option>
              </select>
            </div>
            <div class="field">
              <label for="s-heatmap">Activity metric</label>
              <select id="s-heatmap">
                <option value="problems">Problems solved</option>
                <option value="tests">Tests run</option>
              </select>
            </div>
            <div class="field">
              <label for="s-trend">Trend window</label>
              <select id="s-trend">
                <option value="3">3 rounds</option>
                <option value="5">5 rounds</option>
                <option value="10">10 rounds</option>
                <option value="20">20 rounds</option>
              </select>
            </div>
            <div class="field">
              <label for="s-decimals">Decimals</label>
              <div class="chips">
                <label class="toggle-chip">
                  <input type="checkbox" id="s-decimals" />Always show decimals
                </label>
              </div>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head"><h2>Data</h2></div>
          <div class="settings-grid">
            <div class="field">
              <label for="s-history">History limit</label>
              <select id="s-history">
                <option value="100">100 tests</option>
                <option value="500">500 tests</option>
                <option value="2000">2000 tests</option>
                <option value="0">Unlimited</option>
              </select>
            </div>
            <div class="field">
              <label>Manage</label>
              <div class="btn-row">
                <button class="btn" id="btn-export">Export JSON</button>
                <button class="btn" id="btn-import">Import JSON</button>
                <button class="btn danger" id="btn-clear">Clear history</button>
                <button class="btn" id="btn-reset">Reset settings</button>
                <input type="file" id="file-import" accept="application/json,.json" hidden />
              </div>
              <p class="card-note">
                Import accepts this app's backup export, or a zetamac score log such as
                <code>{'{"settings":{},"scores":[{"t":1750000000000,"s":42,"d":120,"k":"1111|2,100,2,100|2,12,2,100|120"}]}'}</code>.
              </p>
              <p class="card-note" id="storage-note"></p>
              <p class="card-note" id="data-note"></p>
              <p class="card-note"><a href="#/stats">Manage Google sign-in and score sync in Profile.</a></p>
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}
