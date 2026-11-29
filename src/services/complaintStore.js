import { cellKey, haversineKm, neighbourCells } from '../domain/complaints.js';

/**
 * Two interchangeable stores with the same async interface:
 *   create(record) · findNearby({ lat, lon, radiusKm, limit }) · get(id)
 *   confirm(id, voterHash) · updateStatus(id, { status, note })
 *
 * Memory: zero-config default, fine for one instance and for tests.
 * Firestore: durable and shared across Cloud Run instances. Turn it on with
 * COMPLAINTS_STORE=firestore.
 */

/**
 * @typedef {Object} ComplaintStore
 * @property {'memory' | 'firestore'} kind
 * @property {(record: any) => Promise<any>} create
 * @property {(query: { lat: number, lon: number, radiusKm: number, limit: number }) => Promise<any[]>} findNearby
 * @property {(id: string) => Promise<any | null>} get
 * @property {(id: string, voterHash: string) => Promise<{ record: any, added: boolean } | null>} confirm
 * @property {(id: string, update: { status: string, note: string }) => Promise<any | null>} updateStatus
 */

const MAX_VOTERS = 500;
const DEFAULT_MAX_RECORDS = 5000;
const FIRESTORE_QUERY_LIMIT = 1000;

/**
 * Remove server-only fields before a record leaves the API.
 * @param {any} record
 * @returns {any}
 */
export function toPublic({ voterHashes: _voters, cell: _cell, ...record }) {
  return record;
}

const byNewest = (/** @type {any} */ a, /** @type {any} */ b) => b.createdAt.localeCompare(a.createdAt);

/**
 * @param {any[]} records
 * @param {{ lat: number, lon: number, radiusKm: number, limit: number }} query
 */
function nearby(records, { lat, lon, radiusKm, limit }) {
  return records
    .map((record) => ({ ...record, distanceKm: Math.round(haversineKm({ lat, lon }, record) * 100) / 100 }))
    .filter((record) => record.distanceKm <= radiusKm)
    .sort(byNewest)
    .slice(0, limit);
}

/**
 * @param {any} record
 * @param {string} voterHash
 */
function withConfirmation(record, voterHash) {
  if (record.voterHashes.includes(voterHash)) return { record, added: false };
  return {
    record: {
      ...record,
      confirmations: record.confirmations + 1,
      voterHashes: [...record.voterHashes, voterHash].slice(-MAX_VOTERS),
      updatedAt: new Date().toISOString(),
    },
    added: true,
  };
}

/**
 * In-memory complaint store for local runs, tests, and single-instance deploys.
 * @param {{ maxRecords?: number }} [options]
 * @returns {ComplaintStore}
 */
export function createMemoryComplaintStore({ maxRecords = DEFAULT_MAX_RECORDS } = {}) {
  const records = new Map();

  return {
    kind: 'memory',
    create(record) {
      records.set(record.id, record);
      if (records.size > maxRecords) records.delete(records.keys().next().value);
      return Promise.resolve(record);
    },
    findNearby(query) {
      return Promise.resolve(nearby([...records.values()], query));
    },
    get(id) {
      return Promise.resolve(records.get(id) ?? null);
    },
    confirm(id, voterHash) {
      const record = records.get(id);
      if (!record) return Promise.resolve(null);
      const result = withConfirmation(record, voterHash);
      records.set(id, result.record);
      return Promise.resolve(result);
    },
    updateStatus(id, { status, note }) {
      const record = records.get(id);
      if (!record) return Promise.resolve(null);
      const next = { ...record, status, statusNote: note, updatedAt: new Date().toISOString() };
      records.set(id, next);
      return Promise.resolve(next);
    },
  };
}

/**
 * @param {{ firestore: import('@google-cloud/firestore').Firestore, collection?: string }} deps
 * @returns {ComplaintStore}
 */
export function createFirestoreComplaintStore({ firestore, collection = 'complaints' }) {
  const reports = firestore.collection(collection);

  return {
    kind: 'firestore',
    async create(record) {
      await reports.doc(record.id).set({ ...record, cell: cellKey(record.lat, record.lon) });
      return record;
    },
    async findNearby(query) {
      // Equality on an indexed cell key needs no composite index. Distance is filtered in memory.
      const snapshot = await reports
        .where('cell', 'in', neighbourCells(query.lat, query.lon))
        .limit(FIRESTORE_QUERY_LIMIT)
        .get();
      return nearby(
        snapshot.docs.map((doc) => doc.data()),
        query,
      );
    },
    async get(id) {
      const doc = await reports.doc(id).get();
      return doc.exists ? doc.data() : null;
    },
    confirm(id, voterHash) {
      return firestore.runTransaction(async (transaction) => {
        const ref = reports.doc(id);
        const doc = await transaction.get(ref);
        if (!doc.exists) return null;
        const result = withConfirmation(doc.data(), voterHash);
        if (result.added) transaction.set(ref, result.record);
        return result;
      });
    },
    async updateStatus(id, { status, note }) {
      const ref = reports.doc(id);
      const doc = await ref.get();
      if (!doc.exists) return null;
      const changes = { status, statusNote: note, updatedAt: new Date().toISOString() };
      await ref.update(changes);
      return { ...doc.data(), ...changes };
    },
  };
}

/**
 * Pick the store from config. Firestore is imported only when it is used.
 * @param {{ backend: string, projectId?: string, databaseId?: string, collection?: string }} options
 * @returns {Promise<ComplaintStore>}
 */
export async function createComplaintStore({ backend, projectId, databaseId, collection }) {
  if (backend !== 'firestore') return createMemoryComplaintStore();
  const { Firestore } = await import('@google-cloud/firestore');
  const options = { ...(projectId ? { projectId } : {}), ...(databaseId ? { databaseId } : {}) };
  return createFirestoreComplaintStore({ firestore: new Firestore(options), collection });
}
