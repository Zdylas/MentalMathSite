import { strict as assert } from 'node:assert';
import { registerHooks } from 'node:module';
import {
  bestLeaderboardEntries, normalizeDisplayName, qualifiesForLeaderboard, rankLeaderboardEntries,
} from '../src/leaderboard.ts';

const standard = {
  id: 'standard', ts: 1750000000000, duration: 120, score: 42, qpm: 21, accuracy: 95,
  ops: { add: true, sub: true, mul: true, div: true },
  ranges: {
    add_left_min: 2, add_left_max: 100, add_right_min: 2, add_right_max: 100,
    mul_left_min: 2, mul_left_max: 12, mul_right_min: 2, mul_right_max: 100,
  },
};
const faster = { ...standard, id: 'faster', duration: 30, score: 20, qpm: 40, accuracy: null };
const accurate = { ...standard, id: 'accurate', ts: standard.ts + 1, accuracy: 99 };
const later = { ...accurate, id: 'later', ts: accurate.ts + 1 };
const disqualified = [
  { ...standard, id: 'long', duration: 300, score: 99 },
  { ...standard, id: 'missing-op', ops: { ...standard.ops, div: false }, score: 99 },
  { ...standard, id: 'custom', ranges: { ...standard.ranges, mul_left_max: 100 }, score: 99 },
  { ...standard, id: 'missing-range', ranges: {}, score: 99 },
];
assert.ok(qualifiesForLeaderboard(standard));
assert.ok(qualifiesForLeaderboard(faster));
assert.ok(disqualified.every(round => !qualifiesForLeaderboard(round)));
assert.equal(normalizeDisplayName('  Alice Example  '), 'Alice Example');
assert.equal(normalizeDisplayName('猫'.repeat(24)), '猫'.repeat(24));
for (const invalid of ['', 'A', 'A'.repeat(25), 'alice@example.com', 'Alice\nBob', 'Alice\0Bob', 'Alice\u2028Bob']) {
  assert.throws(() => normalizeDisplayName(invalid), /2–24 characters/);
}

const alice = bestLeaderboardEntries([standard, faster, later, accurate, ...disqualified], 'alice', 'Alice');
assert.equal(alice.size, 2);
assert.equal(alice.get(120).roundId, 'accurate');
assert.equal(alice.get(30).roundId, 'faster');
const top = { ...alice.get(120), uid: 'top', score: 55 };
const tied = { ...alice.get(120), uid: 'zelda' };
assert.deepEqual(
  rankLeaderboardEntries([tied, { ...alice.get(120), score: 1 }, alice.get(30), alice.get(120), top], 120),
  [top, alice.get(120), tied],
);

const docs = new Map();
const listeners = new Map();
const auth = { currentUser: { uid: 'alice', displayName: 'Google Name', email: 'alice@example.com' } };
let writes = 0;
const snapshot = ref => ({ ref, exists: () => docs.has(ref), data: () => docs.get(ref) });
const profileRef = 'arithmeticScoreSync/alice';
const query = path => [...docs.keys()].filter(ref => ref.startsWith(path + '/')).map(snapshot);
const sdk = {
  initializeApp() {},
  getAuth: () => auth,
  GoogleAuthProvider: class { setCustomParameters() {} },
  onAuthStateChanged: (auth, update) => { update(auth.currentUser); return () => {}; },
  signInWithPopup() {},
  signOut() {},
  initializeFirestore() {},
  persistentLocalCache() {},
  persistentMultipleTabManager() {},
  collection: (_db, ...path) => path.join('/'),
  doc: (path, id) => path + '/' + id,
  setDoc: async (ref, value) => { docs.set(ref, value); },
  getDocsFromServer: async path => ({ docs: query(path), size: query(path).length }),
  where: (field, _operator, value) => ({ field, value }),
  query: (path, filter) => ({ path, filter }),
  onSnapshot: (target, _options, update) => {
    const { path, filter } = typeof target === 'string' ? { path: target } : target;
    listeners.set(path, (fromCache, hasPendingWrites = false) => update({
      ...snapshot(path),
      docs: query(path).filter(row => !filter || row.data()[filter.field] === filter.value),
      metadata: { fromCache, hasPendingWrites },
    }));
    return () => listeners.delete(path);
  },
  runTransaction: async (_db, run) => {
    const pending = [];
    await run({
      get: async ref => {
        assert.equal(pending.length, 0, 'Transaction reads happen before writes');
        return snapshot(ref);
      },
      set: (ref, value) => pending.push(() => docs.set(ref, value)),
      delete: ref => pending.push(() => docs.delete(ref)),
    });
    for (const write of pending) write();
    writes += pending.length;
  },
  writeBatch: () => {
    const pending = [];
    return {
      delete: ref => pending.push(ref),
      commit: async () => { for (const ref of pending) docs.delete(ref); },
    };
  },
};
globalThis.leaderboardTestSdk = sdk;
const source = Object.keys(sdk).map(name => `export const ${name} = globalThis.leaderboardTestSdk.${name};`).join('\n');
const hooks = registerHooks({
  resolve(specifier, context, next) {
    return specifier.startsWith('https://www.gstatic.com/firebasejs/')
      ? { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true }
      : next(specifier, context);
  },
});
const { connectFirebase } = await import('../src/firebase-client.js');
hooks.deregister();

let account;
const client = connectFirebase({}, next => { account = next; }, assert.fail);
const entryPath = 'arithmeticLeaderboard/120/entries';
const entryRef = entryPath + '/alice';
const shortEntryRef = 'arithmeticLeaderboard/30/entries/alice';
const scorePath = 'arithmeticScoreSync/alice/rounds';
const rounds = [standard, faster, later, accurate, ...disqualified];
await Promise.all(rounds.map(account.save));
await account.syncLeaderboard(rounds);
assert.equal(writes, 0, 'Private rounds save without a public entry before choosing a name');
assert.equal(query(scorePath).length, rounds.length);

let profile;
const stopProfile = account.listenProfile(value => { profile = value; }, assert.fail);
listeners.get(profileRef)(true);
assert.equal(profile, undefined, 'Cached absence cannot trigger setup');
listeners.get(profileRef)(false);
assert.equal(profile, null);
await assert.rejects(account.setDisplayName('Alice@'), /2–24 characters/);
await account.setDisplayName('  Alice  ');
assert.deepEqual(docs.get(profileRef), { displayName: 'Alice', nameChangesUsed: 0 });
listeners.get(profileRef)(false, true);
assert.equal(profile, null);
listeners.get(profileRef)(false);
assert.deepEqual(profile, { displayName: 'Alice', nameChangesUsed: 0 });
await account.syncLeaderboard(rounds);
assert.equal(docs.get(entryRef).roundId, 'accurate');
assert.equal(docs.get(entryRef).displayName, 'Alice');
assert.equal(docs.get(shortEntryRef).roundId, 'faster');
assert.equal(writes, 3);
await account.syncLeaderboard(rounds);
await account.syncLeaderboard([standard]);
assert.equal(writes, 3, 'An identical or stale history does not write');

const update = { ...accurate, id: 'new-best', score: 60, qpm: 30 };
await account.save(update);
await account.syncLeaderboard([...rounds, update]);
assert.equal(docs.get(entryRef).roundId, 'new-best');

await assert.rejects(account.setDisplayName('  Alice  '), /different/);
await account.setDisplayName('Ally');
assert.equal(docs.get(shortEntryRef).displayName, 'Ally');
assert.equal(docs.get(entryRef).displayName, 'Ally');
assert.equal(docs.get(entryRef).roundId, 'new-best');
docs.delete(scorePath + '/faster');
await account.setDisplayName('Ace');
assert.ok(!docs.has(shortEntryRef), 'Renaming removes a row with a missing source');
await account.setDisplayName('Aces');
await assert.rejects(account.setDisplayName('Fourth change'), /No display name changes left/);
listeners.get(profileRef)(false);
assert.deepEqual(profile, { displayName: 'Aces', nameChangesUsed: 3 });
assert.equal(docs.get(entryRef).displayName, 'Aces');

let feed;
const stop = client.listenLeaderboard(120, (entries, fromCache) => { feed = { entries, fromCache }; }, assert.fail);
const legacyRef = entryPath + '/legacy';
docs.set(legacyRef, { ...docs.get(entryRef), uid: 'legacy', displayName: 'Email Prefix', hasCustomDisplayName: undefined });
listeners.get(entryPath)(true);
assert.deepEqual(feed, { entries: [docs.get(entryRef)], fromCache: true });
await account.clear();
assert.equal(query(scorePath).length, 0);
assert.ok(!docs.has(entryRef));
assert.ok(!docs.has(shortEntryRef));
assert.deepEqual(docs.get(profileRef), { displayName: 'Aces', nameChangesUsed: 3 });
await account.syncLeaderboard([update]);
assert.ok(!docs.has(entryRef), 'A stale snapshot cannot restore a cleared score');
listeners.get(entryPath)(false);
assert.deepEqual(feed, { entries: [], fromCache: false });
stop();
assert.ok(!listeners.has(entryPath));
stopProfile();
assert.ok(!listeners.has(profileRef));

console.log('Leaderboard qualification, ranking, Firebase sync, and clear checks passed.');
