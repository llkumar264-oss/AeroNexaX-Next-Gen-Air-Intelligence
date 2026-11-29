import { CACHE_TTL_MS } from '../lib/constants.js';
import { TtlCache } from '../lib/cache.js';

const GEOCODING_CACHE_MAX_ENTRIES = 2000;
const GEOCODING_RESULT_LIMIT = '6';

/**
 * Place search for the location box.
 * @param {{ fetchJson: (service: string, url: URL) => Promise<any>, baseUrl: string, ttlMs?: number }} deps
 */
export function createGeocodingService({ fetchJson, baseUrl, ttlMs = CACHE_TTL_MS.geocoding }) {
  const cache = new TtlCache({ ttlMs, maxEntries: GEOCODING_CACHE_MAX_ENTRIES });

  /** @param {string} query */
  async function search(query) {
    const url = new URL(baseUrl);
    url.search = new URLSearchParams({
      name: query,
      count: GEOCODING_RESULT_LIMIT,
      language: 'en',
      format: 'json',
    }).toString();
    const payload = await fetchJson('Place search', url);

    return (payload.results ?? []).map((/** @type {any} */ place) => ({
      id: place.id,
      name: place.name,
      region: [place.admin1, place.country].filter(Boolean).join(', '),
      lat: place.latitude,
      lon: place.longitude,
    }));
  }

  return {
    /** @param {string} query already validated, 2–80 characters */
    search: (query) => cache.getOrCompute(query.trim().toLowerCase(), () => search(query.trim())),
  };
}
