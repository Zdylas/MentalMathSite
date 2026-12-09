import { strict as assert } from 'node:assert';

const storage = new Map();
globalThis.window = Object.assign(new EventTarget(), {
  localStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  },
});

const { store } = await import('../src/store.ts');
await store.importData('[{"t":1750000000000,"s":42,"d":120}]');
const [guest] = store.tests();
const saved = new Map();
const first = {
  save: async record => saved.set(record.id, record),
  clear: async () => saved.clear(),
};
const second = {
  save: async () => assert.fail('A round from another account was saved here'),
};

store.setScoreAccount(first);
assert.deepEqual(store.tests(), []);
await store.copyGuestScores();
store.setAccountTests([...saved.values()]);
await store.copyGuestScores();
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
store.setScoreAccount(second);
assert.equal(store.addTest(imported, first), false);
assert.deepEqual(store.tests(), []);
store.setScoreAccount(null);
assert.deepEqual(store.tests(), [guest]);
console.log('Score sync store checks passed.');
