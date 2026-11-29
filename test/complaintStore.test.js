import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createComplaintStore,
  createFirestoreComplaintStore,
  createMemoryComplaintStore,
  toPublic,
} from '../src/services/complaintStore.js';

/** Minimal in-memory stand-in for the parts of the Firestore SDK the store uses. */
function fakeFirestore() {
  const docs = new Map();
  const snapshot = (/** @type {string} */ id) => ({ exists: docs.has(id), data: () => structuredClone(docs.get(id)) });
  const ref = (/** @type {string} */ id) => ({
    id,
    set: (/** @type {any} */ data) => {
      docs.set(id, structuredClone(data));
      return Promise.resolve();
    },
    get: () => Promise.resolve(snapshot(id)),
    update: (/** @type {any} */ changes) => {
      docs.set(id, { ...docs.get(id), ...changes });
      return Promise.resolve();
    },
  });
  const collection = {
    doc: ref,
    where: (/** @type {string} */ field, /** @type {string} */ op, /** @type {unknown[]} */ values) => ({
      limit: () => ({
        get: () =>
          Promise.resolve({
            docs: [...docs.values()]
              .filter((d) => op === 'in' && values.includes(d[field]))
              .map((d) => ({ data: () => d })),
          }),
      }),
    }),
  };
  return {
    docs,
    collection: () => collection,
    runTransaction: (/** @type {(tx: any) => Promise<any>} */ fn) =>
      fn({
        get: (/** @type {any} */ r) => r.get(),
        set: (/** @type {any} */ r, /** @type {any} */ data) => r.set(data),
      }),
  };
}

const record = (/** @type {string} */ id, overrides = {}) => ({
  id,
  category: 'garbage_burning',
  lat: 28.61,
  lon: 77.21,
  status: 'open',
  confirmations: 1,
  voterHashes: ['a'],
  createdAt: `2026-11-26T0${id.length}:00:00Z`,
  ...overrides,
});

/** @type {Array<[string, () => import('../src/services/complaintStore.js').ComplaintStore]>} */
const stores = [
  ['memory', () => createMemoryComplaintStore({ maxRecords: 3 })],
  ['firestore', () => createFirestoreComplaintStore({ firestore: /** @type {any} */ (fakeFirestore()) })],
];

for (const [name, make] of stores) {
  describe(`${name} complaint store`, () => {
    it('finds reports within the radius, newest first', async () => {
      const store = make();
      await store.create(record('a'));
      await store.create(record('bb'));
      await store.create(record('far', { lat: 28.75 }));
      const found = await store.findNearby({ lat: 28.61, lon: 77.21, radiusKm: 2, limit: 10 });
      assert.deepEqual(
        found.map((/** @type {any} */ r) => r.id),
        ['bb', 'a'],
      );
      assert.equal(found[0].distanceKm, 0);
    });

    it('counts one confirmation per person', async () => {
      const store = make();
      await store.create(record('a'));
      assert.equal((await store.confirm('a', 'b'))?.added, true);
      const repeat = await store.confirm('a', 'b');
      assert.equal(repeat?.added, false);
      assert.equal(repeat?.record.confirmations, 2);
      assert.equal(await store.confirm('missing', 'b'), null);
    });

    it('updates status', async () => {
      const store = make();
      await store.create(record('a'));
      const updated = await store.updateStatus('a', { status: 'resolved', note: 'Fined' });
      assert.equal(updated?.status, 'resolved');
      assert.equal((await store.get('a'))?.statusNote, 'Fined');
      assert.equal(await store.updateStatus('missing', { status: 'open', note: '' }), null);
    });
  });
}

describe('store details', () => {
  it('evicts the oldest record past the memory cap', async () => {
    const store = createMemoryComplaintStore({ maxRecords: 2 });
    for (const id of ['a', 'b', 'c']) await store.create(record(id));
    assert.equal(await store.get('a'), null);
  });

  it('strips server-only fields from public records', () => {
    const view = toPublic({ ...record('a'), cell: '1:2' });
    assert.equal(view.voterHashes, undefined);
    assert.equal(view.cell, undefined);
    assert.equal(view.id, 'a');
  });

  it('createComplaintStore returns memory store when backend is not firestore', async () => {
    const store = await createComplaintStore({ backend: 'memory' });
    await store.create(record('mem-1'));
    assert.equal((await store.get('mem-1'))?.id, 'mem-1');
    const filtered = await store.findNearby({
      lat: 28.61,
      lon: 77.21,
      radiusKm: 5,
      limit: 10,
    });
    assert.equal(filtered.length, 1);
    const none = await store.findNearby({
      lat: 0,
      lon: 0,
      radiusKm: 1,
      limit: 10,
    });
    assert.equal(none.length, 0);
  });
});
