import { onCleanup, onMount } from 'solid-js';
import { ui, view } from './ui';
import { Setup } from './setup';
import { Game } from './game';
import { Stats } from './stats-view';
import { Settings } from './settings';
import { Leaderboard } from './leaderboard-view';
import { DisplayNamePrompt, scoreAccount, scoreProfile } from './score-sync';

export function App() {
  onMount(() => onCleanup(ui.init()));
  const accountLabel = () => scoreProfile()?.displayName || scoreAccount()?.email;
  return (
    <>
      <div id="app">
        <header class="topnav" id="topnav">
          <a class="brand" href="#/">Arithmetic<span>Game</span></a>
          <nav class="topnav-links" aria-label="Main navigation">
            <a href="#/" data-nav="setup" classList={{ "is-active": view() === "setup" }}
              aria-current={view() === "setup" ? "page" : undefined}>Test</a>
            <a
              href="#/leaderboard"
              data-nav="leaderboard"
              classList={{ "is-active": view() === "leaderboard" }}
              aria-current={view() === "leaderboard" ? "page" : undefined}
            >
              Leaderboard
            </a>
            <a
              href="#/settings"
              data-nav="settings"
              class="nav-icon"
              classList={{ "is-active": view() === "settings" }}
              aria-label="Settings"
              aria-current={view() === "settings" ? "page" : undefined}
              title="Settings"
            >
              <span aria-hidden="true">⚙︎</span>
            </a>
            <a
              href="#/stats"
              data-nav="stats"
              classList={{ "is-active": view() === "stats", "nav-icon": !!accountLabel() }}
              aria-label="Profile stats"
              aria-current={view() === "stats" ? "page" : undefined}
              title={accountLabel() ? `Stats for ${accountLabel()}` : "Profile stats"}
            >
              {Array.from(accountLabel() ?? '')[0]?.toUpperCase() || 'Profile'}
            </a>
          </nav>
        </header>

        <Setup />

        <Game />

        <Stats />

        <Leaderboard />

        <Settings />
      </div>

      <div class="tooltip" id="chart-tooltip" hidden></div>

      <DisplayNamePrompt />

      <div class="modal-backdrop" id="confirm-modal" hidden>
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <h3 id="confirm-title">Are you sure?</h3>
          <p id="confirm-text"></p>
          <div class="modal-actions">
            <button class="btn" id="confirm-cancel" type="button">Cancel</button>
            <button class="btn danger" id="confirm-ok" type="button">Confirm</button>
          </div>
        </div>
      </div>

      <div class="modal-backdrop" id="shortcuts-modal" hidden>
        <div class="modal wide" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
          <h3 id="shortcuts-title">Keyboard shortcuts</h3>
          <table class="table keys">
            <tbody>
              <tr><td><kbd>Enter</kbd></td><td>Start a round, or play again after one</td></tr>
              <tr><td><kbd>Tab</kbd></td><td>Restart the round you are playing (it is not saved)</td></tr>
              <tr><td><kbd>Esc</kbd></td><td>Leave the round (not saved) · back to the start screen after a round · close this window</td></tr>
              <tr><td><kbd>T</kbd></td><td>Test (the start screen)</td></tr>
              <tr><td><kbd>S</kbd></td><td>Stats</td></tr>
              <tr><td><kbd>L</kbd></td><td>Leaderboard</td></tr>
              <tr><td><kbd>,</kbd></td><td>Settings</td></tr>
              <tr><td><kbd>?</kbd></td><td>This list</td></tr>
            </tbody>
          </table>
          <p>
            The letter shortcuts only work when you are not typing in a field, and never during a
            round. Turn every shortcut off in Settings → Gameplay.
          </p>
          <div class="modal-actions">
            <button class="btn" id="shortcuts-close" type="button">Close</button>
          </div>
        </div>
      </div>
    </>
  );
}
