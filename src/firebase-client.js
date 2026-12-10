import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  collection, doc, getDocsFromServer, initializeFirestore, onSnapshot,
  persistentLocalCache, persistentMultipleTabManager, query, runTransaction, setDoc, where, writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {
  bestLeaderboardEntries, displayNameChangeLimit, leaderboardDurations, normalizeDisplayName, sameLeaderboardEntry,
} from './leaderboard.ts';

export function connectFirebase(config, accountChanged, reportError) {
  const { databaseId, ...options } = config;
  const app = initializeApp(options);
  const auth = getAuth(app);
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  }, databaseId);
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });

  const leaderboard = duration => collection(db, 'arithmeticLeaderboard', String(duration), 'entries');

  const stop = onAuthStateChanged(auth, user => {
    if (!user) {
      accountChanged(null);
      return;
    }
    const profile = doc(collection(db, 'arithmeticScoreSync'), user.uid);
    const scores = collection(db, 'arithmeticScoreSync', user.uid, 'rounds');
    const entryRef = duration => doc(leaderboard(duration), user.uid);

    function syncLeaderboard(rounds) {
      return runTransaction(db, async transaction => {
        if (auth.currentUser?.uid !== user.uid) throw new Error('The signed-in account changed.');
        const displayName = (await transaction.get(profile)).data()?.displayName;
        if (!displayName) return;
        const best = bestLeaderboardEntries(rounds, user.uid, displayName);
        const changes = await Promise.all(leaderboardDurations.map(async duration => {
          const ref = entryRef(duration);
          const current = (await transaction.get(ref)).data();
          const desired = best.get(duration);
          if (sameLeaderboardEntry(current, desired)) return;

          // Recheck both source rounds so a stale history snapshot can't undo another device's update.
          const ids = new Set([current?.roundId, desired?.roundId].filter(Boolean));
          const sources = await Promise.all([...ids].map(id => transaction.get(doc(scores, id))));
          const records = sources.filter(source => source.exists()).map(source => source.data().record);
          const entry = bestLeaderboardEntries(records, user.uid, displayName).get(duration);
          if (!sameLeaderboardEntry(current, entry)) return { ref, entry };
        }));
        for (const change of changes) {
          if (change?.entry) transaction.set(change.ref, change.entry);
          else if (change) transaction.delete(change.ref);
        }
      });
    }

    async function setDisplayName(input, expectedChangesUsed) {
      const displayName = normalizeDisplayName(input);
      return runTransaction(db, async transaction => {
        if (auth.currentUser?.uid !== user.uid) throw new Error('The signed-in account changed.');
        const current = (await transaction.get(profile)).data();
        if (expectedChangesUsed === null && current) {
          throw new Error('Your display name was already set on another device.');
        }
        if (typeof expectedChangesUsed === 'number' && current?.nameChangesUsed !== expectedChangesUsed) {
          throw new Error('Your display name changed on another device. Try again.');
        }
        if (current?.nameChangesUsed >= displayNameChangeLimit) throw new Error('No display name changes left.');
        if (current?.displayName === displayName) throw new Error('Choose a different display name.');

        const changes = await Promise.all(leaderboardDurations.map(async duration => {
          const existing = await transaction.get(entryRef(duration));
          if (!existing.exists()) return;
          const source = await transaction.get(doc(scores, existing.data().roundId));
          const entry = source.exists()
            ? bestLeaderboardEntries([source.data().record], user.uid, displayName).get(duration)
            : undefined;
          return { ref: existing.ref, entry };
        }));

        transaction.set(profile, { displayName, nameChangesUsed: current ? current.nameChangesUsed + 1 : 0 });
        for (const change of changes) {
          if (change?.entry) transaction.set(change.ref, change.entry);
          else if (change) transaction.delete(change.ref);
        }
      });
    }

    accountChanged({
      uid: user.uid,
      email: user.email,
      // shortcut: listen to all rounds for full-history stats and export, paginate when histories outgrow a single listener.
      listen: (update, error) => onSnapshot(scores, { includeMetadataChanges: true }, snapshot => {
        update(snapshot.docs.map(round => round.data().record),
          snapshot.metadata.fromCache, snapshot.metadata.hasPendingWrites);
      }, error),
      listenProfile: (update, error) => onSnapshot(profile, { includeMetadataChanges: true }, snapshot => {
        if (snapshot.metadata.hasPendingWrites || (snapshot.metadata.fromCache && !snapshot.exists())) return;
        update(snapshot.data() ?? null);
      }, error),
      save: round => setDoc(doc(scores, round.id), { record: round }),
      setDisplayName,
      syncLeaderboard,
      clear: async () => {
        const snapshot = await getDocsFromServer(scores);
        if (auth.currentUser?.uid !== user.uid) throw new Error('The signed-in account changed.');
        const firstBatch = writeBatch(db);
        for (const duration of leaderboardDurations) firstBatch.delete(entryRef(duration));
        for (const round of snapshot.docs.slice(0, 497)) firstBatch.delete(round.ref);
        await firstBatch.commit();
        for (let i = 497; i < snapshot.size; i += 500) {
          if (auth.currentUser?.uid !== user.uid) throw new Error('The signed-in account changed.');
          const batch = writeBatch(db);
          for (const round of snapshot.docs.slice(i, i + 500)) batch.delete(round.ref);
          await batch.commit();
        }
      },
    });
  }, reportError);

  return {
    stop,
    signIn: () => signInWithPopup(auth, google),
    signOut: () => signOut(auth),
    listenLeaderboard: (duration, update, error) =>
      onSnapshot(query(leaderboard(duration), where('hasCustomDisplayName', '==', true)), { includeMetadataChanges: true }, snapshot => {
        update(snapshot.docs.map(entry => entry.data()), snapshot.metadata.fromCache);
      }, error),
  };
}
