import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {
  collection, doc, getDocsFromServer, initializeFirestore, onSnapshot,
  persistentLocalCache, persistentMultipleTabManager, setDoc, writeBatch,
} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

export function connectFirebase(config, accountChanged, reportError) {
  const { databaseId, ...options } = config;
  const app = initializeApp(options);
  const auth = getAuth(app);
  const db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  }, databaseId);
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });

  const stop = onAuthStateChanged(auth, user => {
    if (!user) {
      accountChanged(null);
      return;
    }
    const scores = collection(db, 'arithmeticScoreSync', user.uid, 'rounds');
    accountChanged({
      uid: user.uid,
      email: user.email,
      // shortcut: listen to all rounds for full-history stats and export, paginate when histories outgrow a single listener.
      listen: (update, error) => onSnapshot(scores, { includeMetadataChanges: true }, snapshot => {
        update(snapshot.docs.map(round => round.data().record),
          snapshot.metadata.fromCache, snapshot.metadata.hasPendingWrites);
      }, error),
      save: round => setDoc(doc(scores, round.id), { record: round }),
      clear: async () => {
        const snapshot = await getDocsFromServer(scores);
        for (let i = 0; i < snapshot.size; i += 500) {
          if (auth.currentUser?.uid !== user.uid) throw new Error('The signed-in account changed.');
          const batch = writeBatch(db);
          for (const round of snapshot.docs.slice(i, i + 500)) batch.delete(round.ref);
          await batch.commit();
        }
      },
    });
  }, reportError);

  return { stop, signIn: () => signInWithPopup(auth, google), signOut: () => signOut(auth) };
}
