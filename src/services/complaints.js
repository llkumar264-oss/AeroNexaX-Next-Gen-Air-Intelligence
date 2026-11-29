import { createHash, randomUUID } from 'node:crypto';
import { findDuplicate, roundCoordinate, summarizeReports, triageByRules } from '../domain/complaints.js';
import { toPublic } from './complaintStore.js';

const MAX_LIST = 100;
const NEARBY_FETCH_LIMIT = 1000;
const DUPLICATE_FETCH_LIMIT = 200;
const VOTER_HASH_LENGTH = 32;
const ISO_DATE_LENGTH = 10;

/**
 * Community-report workflow: triage (AI with rule fallback), duplicate
 * merging, one confirmation per person, and moderation.
 * @param {{
 *   store: import('./complaintStore.js').ComplaintStore,
 *   assistant: { triageComplaint: (input: any) => Promise<any> },
 *   salt: string,
 *   now?: () => number,
 * }} deps
 */
export function createComplaintService({ store, assistant, salt, now = Date.now }) {
  // Only a salted hash of the IP is kept, to stop the same person confirming twice.
  const voterHash = (/** @type {string} */ ip) =>
    createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, VOTER_HASH_LENGTH);

  return {
    /** @param {{ lat: number, lon: number, radiusKm: number, status?: string, category?: string }} query */
    async list({ lat, lon, radiusKm, status, category }) {
      const records = await store.findNearby({ lat, lon, radiusKm, limit: NEARBY_FETCH_LIMIT });
      const items = records
        .filter(
          (/** @type {any} */ record) =>
            (!status || record.status === status) && (!category || record.category === category),
        )
        .slice(0, MAX_LIST)
        .map(toPublic);
      return { items, stats: summarizeReports(records, { now: now() }) };
    },

    /**
     * @param {{ location: { lat: number, lon: number, name: string }, category: string, description: string,
     *   userSeverity?: number, ip: string, air: { level: number, airLabel?: string, pm25?: number }, language: string }} input
     */
    async submit({ location, category, description, userSeverity, ip, air, language }) {
      const point = { lat: roundCoordinate(location.lat), lon: roundCoordinate(location.lon) };
      const date = new Date(now()).toISOString().slice(0, ISO_DATE_LENGTH);
      const report = { category, description, placeName: location.name, userSeverity };
      const rules = triageByRules(report, { ...air, date });

      // Merge with an existing report before spending an AI call.
      const nearby = await store.findNearby({ ...point, radiusKm: 1, limit: DUPLICATE_FETCH_LIMIT });
      const duplicate = findDuplicate(nearby, { ...point, category: rules.category }, { now: now() });
      if (duplicate) {
        const confirmed = await store.confirm(duplicate.id, voterHash(ip));
        if (confirmed) {
          return { outcome: confirmed.added ? 'confirmed' : 'already-confirmed', item: toPublic(confirmed.record) };
        }
      }

      const triage = await assistant.triageComplaint({ report, air, date, language, fallback: rules });
      const timestamp = new Date(now()).toISOString();
      const record = {
        id: randomUUID(),
        ...triage,
        description,
        userSeverity: userSeverity ?? null,
        ...point,
        placeName: location.name,
        status: 'open',
        statusNote: '',
        confirmations: 1,
        voterHashes: [voterHash(ip)],
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await store.create(record);
      return { outcome: 'created', item: toPublic(record) };
    },

    /**
     * @param {string} id
     * @param {string} ip
     */
    async confirm(id, ip) {
      const result = await store.confirm(id, voterHash(ip));
      return result && { added: result.added, item: toPublic(result.record) };
    },

    /**
     * @param {string} id
     * @param {string} status
     * @param {string} note
     */
    async setStatus(id, status, note) {
      const record = await store.updateStatus(id, { status, note });
      return record && toPublic(record);
    },
  };
}
