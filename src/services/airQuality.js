import { CACHE_TTL_MS } from '../lib/constants.js';
import { TtlCache } from '../lib/cache.js';
import { dailyOutlook, findAirWindows } from '../domain/windows.js';

const CURRENT_FIELDS = ['pm2_5', 'pm10', 'nitrogen_dioxide', 'ozone', 'sulphur_dioxide', 'carbon_monoxide'];
const HOURLY_FIELDS = ['pm2_5', 'pm10'];
const MS_PER_SECOND = 1000;
const HOUR_MS = 3_600_000;
const HOURS_IN_HORIZON = 24;
const CACHE_MAX_ENTRIES = 1000;

/** Open-Meteo field → our pollutant key. */
/** @type {Record<string, string>} */
const FIELD_MAP = Object.freeze({
  pm2_5: 'pm25',
  pm10: 'pm10',
  nitrogen_dioxide: 'no2',
  ozone: 'o3',
  sulphur_dioxide: 'so2',
  carbon_monoxide: 'co',
});

const finiteOrNull = (/** @type {unknown} */ value) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/**
 * Coordinates are rounded to ~1 km before lookup. The model grid is coarser
 * than that anyway, so neighbours share cache entries, and precise locations
 * are never sent upstream.
 * @param {number} lat
 * @param {number} lon
 * @returns {string}
 */
export const coordinateKey = (lat, lon) => `${lat.toFixed(2)},${lon.toFixed(2)}`;

/**
 * Convert an Open-Meteo response into the app's normalised shape.
 * @param {any} payload
 */
export function normalizeConditions(payload) {
  const offsetMs = (payload.utc_offset_seconds ?? 0) * MS_PER_SECOND;
  const pollutants = Object.fromEntries(
    CURRENT_FIELDS.map((field) => [FIELD_MAP[field], finiteOrNull(payload.current?.[field])]),
  );

  const times = /** @type {string[]} */ (payload.hourly?.time ?? []);
  const hourly = times.map((time, index) => ({
    time,
    epoch: Date.parse(`${time}:00Z`) - offsetMs,
    pm25: finiteOrNull(payload.hourly.pm2_5?.[index]),
    pm10: finiteOrNull(payload.hourly.pm10?.[index]),
  }));

  return {
    coordinates: { lat: payload.latitude, lon: payload.longitude },
    timezone: payload.timezone ?? 'UTC',
    observedAt: payload.current?.time ?? null,
    pollutants,
    hourly,
  };
}

/**
 * @param {{ fetchJson: (service: string, url: URL) => Promise<any>, baseUrl: string, ttlMs?: number, now?: () => number }} deps
 */
export function createAirQualityService({ fetchJson, baseUrl, ttlMs = CACHE_TTL_MS.airQuality, now = Date.now }) {
  const cache = new TtlCache({ ttlMs, maxEntries: CACHE_MAX_ENTRIES, now });

  /**
   * @param {number} lat
   * @param {number} lon
   */
  async function fetchConditions(lat, lon) {
    const url = new URL(baseUrl);
    url.search = new URLSearchParams({
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      current: CURRENT_FIELDS.join(','),
      hourly: HOURLY_FIELDS.join(','),
      forecast_days: '4',
      past_days: '0',
      timezone: 'auto',
    }).toString();
    return normalizeConditions(await fetchJson('Air-quality service', url));
  }

  return {
    /**
     * Current pollutants, a 24 h forecast with its clean and dirty windows,
     * and a multi-day outlook.
     * @param {number} lat
     * @param {number} lon
     */
    async getConditions(lat, lon) {
      const conditions = await cache.getOrCompute(coordinateKey(lat, lon), () => fetchConditions(lat, lon));
      const windows = findAirWindows(conditions.hourly, { now: now() });
      const horizon = conditions.hourly
        .filter((/** @type {{ epoch: number }} */ point) => point.epoch > now() - HOUR_MS)
        .slice(0, HOURS_IN_HORIZON);
      return { ...conditions, hourly: horizon, windows, outlook: dailyOutlook(conditions.hourly) };
    },
  };
}
