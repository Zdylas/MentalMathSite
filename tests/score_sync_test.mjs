import { strict as assert } from 'node:assert';

const storage = new Map();
globalThis.window = Object.assign(new EventTarget(), {
  navigator: { locks: { request: async (_key, callback) => callback() } },
  localStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
});

const { store } = await import('../src/store.ts');
await store.importData('[{"t":1750000000000,"s":42,"d":120}]');
const [guest] = store.tests();
const saved = new Map();
let failSave = false;
const first = {
  uid: 'first',
  save: async record => {
    if (failSave) throw new Error('Save failed');
    saved.set(record.id, record);
  },
  clear: async () => saved.clear(),
};
const second = {
  uid: 'second',
  save: async () => assert.fail('A round from another account was saved here'),
};

store.setScoreAccount(first);
assert.deepEqual(store.tests(), []);
await store.syncGuestScores(first);
store.setAccountTests([...saved.values()]);
await store.syncGuestScores(first);
assert.equal(saved.size, 1);
assert.deepEqual(store.tests(), [guest]);

const imported = { ...guest, id: 'different-round', ts: guest.ts + 1, score: 55 };
const backup = JSON.stringify({ tests: [guest, imported], settings: { theme: 'light' } });
assert.equal((await store.importData(backup)).added, 1);
store.setAccountTests([...saved.values(), { id: 'invalid' }]);
assert.deepEqual(store.tests(), [guest, imported]);
assert.equal(store.settings().theme, 'dark');
assert.deepEqual(JSON.parse(store.exportData()).tests, [guest, imported]);
await assert.rejects(store.importData('{"tests":[{"id":"invalid"}]}'), /invalid round/);
assert.equal(saved.size, 2);

await store.clearTests();
assert.equal(saved.size, 0);
store.setAccountTests([]);
await store.syncGuestScores(first);
assert.equal(saved.size, 0, 'Cleared scores do not return from browser history');

const newGuestRound = { ...guest, id: 'new-guest-round' };
assert.equal(store.addTest(newGuestRound, null), true);
failSave = true;
await assert.rejects(store.syncGuestScores(first), /Save failed/);
store.setScoreAccount(second);
await store.syncGuestScores(second);
assert.equal(store.addTest(imported, first), false);
assert.deepEqual(store.tests(), []);
store.setScoreAccount(first);
failSave = false;
await store.syncGuestScores(first);
assert.deepEqual([...saved.values()], [newGuestRound]);
store.setScoreAccount(null);
assert.deepEqual(store.tests(), [guest, newGuestRound]);
console.log('Score sync store checks passed.');
