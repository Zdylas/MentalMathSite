import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import config from './firebase-web.json';
import type { connectFirebase, ScoreAccount } from './firebase-client';
import { store } from './store';

const options: Record<string, string> = config;

export function ScoreSync() {
  const [account, setAccount] = createSignal<ScoreAccount | null>(null);
  const [status, setStatus] = createSignal('Connecting to score sync…');
  const [error, setError] = createSignal('');
  const [ready, setReady] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  let client: ReturnType<typeof connectFirebase> | undefined;
  let unsubscribe: (() => void) | undefined;
  let disposed = false;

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
      return;
    }
    try {
      const { connectFirebase } = await import('./firebase-client.js');
      if (disposed) return;
      client = connectFirebase(options, next => {
        unsubscribe?.();
        setAccount(next);
        store.setScoreAccount(next);
        setReady(true);
        setError('');
        setStatus(next ? 'Loading account history…' : 'Scores are saved in this browser.');
        unsubscribe = next?.listen((records, fromCache, pending) => {
          if (store.scoreAccount() !== next) return;
          store.setAccountTests(records);
          setStatus(pending ? 'Scores waiting to sync…'
            : fromCache ? 'Showing cached scores while connecting…' : 'Scores synced.');
        }, reportError);
      }, reportError);
    } catch (error) {
      reportError(error instanceof Error ? error : new Error(String(error)));
      setStatus('Score sync is unavailable.');
    }
  });

  onCleanup(() => {
    disposed = true;
    client?.stop();
    unsubscribe?.();
    store.setScoreAccount(null);
  });

  return (
    <section class="card">
      <div class="card-head"><h2>Score sync</h2></div>
      <Show when={account()?.email}><p class="card-note">Signed in as {account()?.email}</p></Show>
      <p role="status" class="card-note">{status()}</p>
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
            <button class="btn" type="button" disabled={busy()} onClick={() => act(async () => {
              await store.copyGuestScores();
              if (account()) setStatus('Browser scores copied to your account.');
            })}>
              Copy browser scores to account
            </button>
          </Show>
        </div>
      </Show>
    </section>
  );
}
