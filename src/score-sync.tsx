import { createEffect, createSignal, onCleanup, onMount, Show } from 'solid-js';
import config from './firebase-web.json';
import type { connectFirebase, ScoreAccount } from './firebase-client';
import { displayNameChangeLimit } from './leaderboard';
import type { ScoreProfile } from './leaderboard';
import { store } from './store';
import type { TestRecord } from './types';
import { round, view } from './ui';

const options: Record<string, string> = config;
const [account, setAccount] = createSignal<ScoreAccount | null>(null);
const [profile, setProfile] = createSignal<ScoreProfile | null>();
const [showNamePrompt, setShowNamePrompt] = createSignal(false);
const [leaderboardConnection, setLeaderboardConnection] = createSignal<ReturnType<typeof connectFirebase> | string>();
const [leaderboardSyncError, setLeaderboardSyncError] = createSignal('');
export { account as scoreAccount, profile as scoreProfile, leaderboardConnection, leaderboardSyncError };
export const chooseDisplayName = () => setShowNamePrompt(true);

function DisplayNameForm(props: { currentName?: string; expectedChangesUsed: number | null; onClose: () => void }) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal('');
  let input!: HTMLInputElement;

  return (
    <form class="display-name-form" onSubmit={async event => {
      event.preventDefault();
      const current = account();
      if (!current || busy()) return;
      setBusy(true);
      setError('');
      try {
        await current.setDisplayName(input.value, props.expectedChangesUsed);
        if (account() === current) props.onClose();
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Could not save your display name.');
      } finally {
        setBusy(false);
      }
    }}>
      <label class="ctl">
        Display name
        <input ref={input} type="text" value={props.currentName ?? ''} required disabled={busy()}
          aria-describedby={props.currentName ? 'name-change-hint' : 'name-setup-hint'} />
      </label>
      <p class="card-note" id={props.currentName ? 'name-change-hint' : 'name-setup-hint'}>
        Use 2–24 characters without @ or line breaks.
      </p>
      <Show when={error()}><p class="card-note" role="alert">{error()}</p></Show>
      <div class="btn-row">
        <button class="btn" type="submit" disabled={busy()}>{busy() ? 'Saving…' : 'Save name'}</button>
        <button class="btn" type="button" disabled={busy()} onClick={props.onClose}>
          {props.currentName ? 'Cancel' : 'Not now'}
        </button>
      </div>
    </form>
  );
}

export function DisplayNamePrompt() {
  let dialog!: HTMLDialogElement;
  const isOpen = () => !!account() && profile() === null && showNamePrompt() && !(view() === 'game' && !round.finished);
  const dismiss = () => setShowNamePrompt(false);
  createEffect(() => {
    if (isOpen()) dialog.showModal();
    else if (dialog.open) dialog.close();
  });

  return (
    <dialog ref={dialog} class="modal display-name-modal" aria-labelledby="display-name-title"
      on:keydown={event => event.stopPropagation()} onCancel={event => { event.preventDefault(); dismiss(); }}>
      <h3 id="display-name-title">Choose a display name</h3>
      <p>Your name appears with your best qualifying scores on the public leaderboard.</p>
      <Show when={isOpen()}><DisplayNameForm expectedChangesUsed={null} onClose={dismiss} /></Show>
    </dialog>
  );
}

export function ScoreSync() {
  const [status, setStatus] = createSignal('Connecting to score sync…');
  const [error, setError] = createSignal('');
  const [ready, setReady] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [editingName, setEditingName] = createSignal(false);
  let client: ReturnType<typeof connectFirebase> | undefined;
  let unsubscribe: (() => void) | undefined;
  let unsubscribeProfile: (() => void) | undefined;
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
        unsubscribeProfile?.();
        syncGuestScores = undefined;
        setProfile(undefined);
        setShowNamePrompt(false);
        setEditingName(false);
        setAccount(next);
        store.setScoreAccount(next);
        setReady(true);
        setError('');
        setLeaderboardSyncError('');
        setStatus(next ? 'Loading account history…' : 'Sign in to sync this browser’s scores across devices.');
        let syncedRounds: TestRecord[] | undefined;
        const syncLeaderboard = () => {
          if (!next || !syncedRounds || !profile()) return;
          const revision = ++leaderboardRevision;
          void next.syncLeaderboard(syncedRounds).then(() => {
            if (store.scoreAccount() === next && revision === leaderboardRevision) setLeaderboardSyncError('');
          }, () => {
            if (store.scoreAccount() === next && revision === leaderboardRevision) {
              setLeaderboardSyncError('Could not update your leaderboard scores.');
            }
          });
        };
        unsubscribeProfile = next?.listenProfile(value => {
          if (store.scoreAccount() !== next) return;
          const previous = profile();
          setProfile(value);
          if (previous?.displayName !== value?.displayName) setEditingName(false);
          if (previous === undefined && value === null) chooseDisplayName();
          if (!previous && value) syncLeaderboard();
        }, reportError);
        unsubscribe = next?.listen((records, fromCache, pending) => {
          if (store.scoreAccount() !== next) return;
          const rounds = store.setAccountTests(records);
          setStatus(pending ? 'Scores waiting to sync…'
            : fromCache ? 'Showing cached scores while connecting…' : 'Scores synced.');
          if (fromCache || pending) return;
          syncedRounds = rounds;
          syncLeaderboard();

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
    unsubscribeProfile?.();
    setAccount(null);
    setProfile(undefined);
    setLeaderboardConnection(undefined);
    setLeaderboardSyncError('');
    store.setScoreAccount(null);
  });

  return (
    <section class="card" id="score-sync">
      <div class="card-head"><h2>Score sync</h2></div>
      <Show when={account()?.email}><p class="card-note">Signed in as {account()?.email}</p></Show>
      <p role="status" class="card-note">{status()}</p>
      <Show when={account()}>
        <Show when={profile() === null}>
          <p class="card-note">Choose a display name to publish your best qualifying scores.</p>
          <button class="btn choose-display-name" type="button" onClick={chooseDisplayName}>Choose display name</button>
        </Show>
        <Show when={profile()}>{current => {
          const remaining = () => displayNameChangeLimit - current().nameChangesUsed;
          return (
            <>
              <p class="card-note profile-display-name">Display name <strong>{current().displayName}</strong></p>
              <p class="card-note">{remaining() <= 0 ? 'No changes left'
                : remaining() === 1 ? '1 change left' : `${remaining()} changes left`}</p>
              <Show when={remaining() > 0}>
                <Show when={editingName()} fallback={
                  <button class="btn choose-display-name" type="button" onClick={() => setEditingName(true)}>
                    Change display name
                  </button>
                }>
                  <DisplayNameForm
                    currentName={current().displayName}
                    expectedChangesUsed={current().nameChangesUsed}
                    onClose={() => setEditingName(false)}
                  />
                </Show>
              </Show>
            </>
          );
        }}</Show>
      </Show>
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
