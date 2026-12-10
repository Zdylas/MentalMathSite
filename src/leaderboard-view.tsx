import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js';
import { leaderboardDurations, rankLeaderboardEntries } from './leaderboard';
import type { LeaderboardDuration, LeaderboardEntry } from './leaderboard';
import { chooseDisplayName, leaderboardConnection, leaderboardSyncError, scoreAccount, scoreProfile } from './score-sync';
import { dateTime, num, view } from './ui';

export function Leaderboard() {
  const [duration, setDuration] = createSignal<LeaderboardDuration>(120);
  const [entries, setEntries] = createSignal<LeaderboardEntry[]>([]);
  const [status, setStatus] = createSignal('');
  const [error, setError] = createSignal('');

  createEffect(() => {
    if (view() !== 'leaderboard') return;
    const length = duration();
    const client = leaderboardConnection();
    setEntries([]);
    setError('');
    setStatus('Loading leaderboard…');
    if (typeof client === 'string') {
      setStatus('');
      setError(client);
      return;
    }
    if (!client) return;
    onCleanup(client.listenLeaderboard(length, (rows, fromCache) => {
      const ranked = rankLeaderboardEntries(rows, length);
      setEntries(ranked);
      setStatus(fromCache
        ? ranked.length ? 'Showing cached scores while connecting…' : 'Waiting for a connection to load scores…'
        : ranked.length ? '' : 'No qualifying scores yet.');
    }, error => {
      setStatus('');
      setError(error instanceof Error && 'code' in error && error.code === 'permission-denied'
        ? 'The leaderboard is unavailable. Firestore denied access.'
        : 'Could not load leaderboard scores.');
    }));
  });

  return (
    <section class="view" id="view-leaderboard" hidden={view() !== 'leaderboard'}>
      <div class="page">
        <header class="page-head"><h1>Leaderboard</h1></header>
        <section class="card" aria-label="Best scores by duration">
          <p class="card-note">
            Rounds must use all four operations (+, −, ×, ÷) and the standard ranges.
            Addition uses 2–100 for both operands. Multiplication uses 2–12 on the left
            and 2–100 on the right. Subtraction and division reverse those problems.
          </p>
          <Show when={!scoreAccount()}>
            <p class="card-note"><a href="#/stats">Sign in on Profile</a> and choose a display name to publish your best qualifying scores.</p>
          </Show>
          <Show when={scoreAccount() && scoreProfile() === null}>
            <p class="card-note">Choose a display name to publish your best qualifying scores.</p>
            <button class="btn choose-display-name" type="button" onClick={chooseDisplayName}>Choose display name</button>
          </Show>
          <div class="btn-row leaderboard-durations" role="group" aria-label="Round duration">
            <For each={leaderboardDurations}>{length => (
              <button class="btn" type="button" aria-pressed={duration() === length}
                onClick={() => setDuration(length)}>{length}s</button>
            )}</For>
          </div>
          <Show when={status()}><p class="card-note" role="status">{status()}</p></Show>
          <Show when={error()}><p class="card-note" role="alert">{error()}</p></Show>
          <Show when={leaderboardSyncError()}><p class="card-note" role="alert">{leaderboardSyncError()}</p></Show>
          <Show when={entries().length}>
            <div class="leaderboard-scroll" tabindex={0} role="region" aria-label={`${duration()}-second rankings`}>
              <table class="table">
                <thead><tr><th>Rank</th><th>Player</th><th>Best score</th><th>QPM</th><th>Accuracy</th><th>Date</th></tr></thead>
                <tbody>
                  <For each={entries()}>{(entry, index) => (
                    <tr>
                      <td>{index() + 1}</td>
                      <td>
                        {entry.displayName}
                        <Show when={entry.uid === scoreAccount()?.uid}><span class="leaderboard-you">You</span></Show>
                      </td>
                      <td class="strong">{entry.score}</td>
                      <td>{num(entry.qpm, 1)}</td>
                      <td>{entry.accuracy === null ? '—' : num(entry.accuracy, 1) + '%'}</td>
                      <td>{dateTime(entry.ts)}</td>
                    </tr>
                  )}</For>
                </tbody>
              </table>
            </div>
          </Show>
        </section>
      </div>
    </section>
  );
}
