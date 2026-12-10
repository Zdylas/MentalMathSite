import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import config from './firebase-web.json';
import type { connectFirebase, ScoreAccount } from './firebase-client';
import { store } from './store';

const options: Record<string, string> = config;
const [account, setAccount] = createSignal<ScoreAccount | null>(null);
const [leaderboardConnection, setLeaderboardConnection] = createSignal<ReturnType<typeof connectFirebase> | string>();
const [leaderboardSyncError, setLeaderboardSyncError] = createSignal('');
export { account as scoreAccount, leaderboardConnection, leaderboardSyncError };

export function ScoreSync() {
  const [status, setStatus] = createSignal('Connecting to score sync…');
  const [error, setError] = createSignal('');
  const [ready, setReady] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  let client: ReturnType<typeof connectFirebase> | undefined;
  let unsubscribe: (() => void) | undefined;
  let syncGuestScores: (() => void) | undefined;
  let leaderboardRevision = 0;
  let disposed = false;

  const guestScoreSaved = () => syncGuestScores?.();

  function reportError(error: Error) {
    setError(error.message);
  }

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (error) {
      reportError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      setBusy(false);
    }
  }

  onMount(async () => {
    if (!options.apiKey || !options.authDomain || !options.projectId || !options.appId) {
      setStatus('Score sync has not been configured.');
      setLeaderboardConnection('The leaderboard has not been configured.');
      return;
    }
    window.addEventListener('guest-score-saved', guestScoreSaved);
    try {
      const { connectFirebase } = await import('./firebase-client.js');
      if (disposed) return;
      client = connectFirebase(options, next => {
        unsubscribe?.();
        syncGuestScores = undefined;
        setAccount(next);
        store.setScoreAccount(next);
        setReady(true);
        setError('');
        setLeaderboardSyncError('');
        setStatus(next ? 'Loading account history…' : 'Sign in to sync this browser’s scores across devices.');
        unsubscribe = next?.listen((records, fromCache, pending) => {
          if (store.scoreAccount() !== next) return;
          const rounds = store.setAccountTests(records);
          setStatus(pending ? 'Scores waiting to sync…'
            : fromCache ? 'Showing cached scores while connecting…' : 'Scores synced.');
          if (fromCache || pending) return;

          const revision = ++leaderboardRevision;
          void next.syncLeaderboard(rounds).then(() => {
            if (store.scoreAccount() === next && revision === leaderboardRevision) setLeaderboardSyncError('');
          }, () => {
            if (store.scoreAccount() === next && revision === leaderboardRevision) {
              setLeaderboardSyncError('Could not update your leaderboard scores.');
            }
          });

          if (!syncGuestScores) {
            syncGuestScores = () => {
              void store.syncGuestScores(next).catch(error => {
                if (store.scoreAccount() === next) reportError(error);
              });
            };
            syncGuestScores();
          }
        }, error => {
          reportError(error);
          setLeaderboardSyncError('Could not load your account history to update the leaderboard.');
        });
      }, reportError);
      setLeaderboardConnection(client);
    } catch (error) {
      reportError(error instanceof Error ? error : new Error(String(error)));
      setStatus('Score sync is unavailable.');
      setLeaderboardConnection('Could not connect to the leaderboard.');
    }
  });

  onCleanup(() => {
    disposed = true;
    window.removeEventListener('guest-score-saved', guestScoreSaved);
    client?.stop();
    unsubscribe?.();
    setAccount(null);
    setLeaderboardConnection(undefined);
    setLeaderboardSyncError('');
    store.setScoreAccount(null);
  });

  return (
    <section class="card" id="score-sync">
      <div class="card-head"><h2>Score sync</h2></div>
      <Show when={account()?.email}><p class="card-note">Signed in as {account()?.email}</p></Show>
      <p role="status" class="card-note">{status()}</p>
      <p class="card-note">Your display name and best qualifying scores appear on the public leaderboard when you sign in.</p>
      <Show when={error()}><p role="alert" class="card-note">{error()}</p></Show>
      <Show when={ready()}>
        <div class="btn-row">
          <Show when={account()} fallback={
            <button class="btn" type="button" disabled={busy()} onClick={() => act(() => client!.signIn())}>
              Sign in with Google
            </button>
          }>
            <button class="btn" type="button" disabled={busy()} onClick={() => act(() => client!.signOut())}>
              Sign out
            </button>
          </Show>
        </div>
      </Show>
    </section>
  );
}
