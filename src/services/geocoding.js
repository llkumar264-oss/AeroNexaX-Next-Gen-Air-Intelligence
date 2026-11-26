import { TtlCache } from '../lib/cache.js';

/**
 * Place search for the location box.
 * @param {{ fetchJson: Function, baseUrl: string }} deps
 */
export function createGeocodingService({ fetchJson, baseUrl, ttlMs = 24 * 60 * 60_000 }) {
  const cache = new TtlCache({ ttlMs, maxEntries: 2000 });

  async function search(query) {
    const url = new URL(baseUrl);
    url.search = new URLSearchParams({ name: query, count: '6', language: 'en', format: 'json' }).toString();
    const payload = await fetchJson('Place search', url);

    return (payload.results ?? []).map((place) => ({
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
