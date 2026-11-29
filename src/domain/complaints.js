/**
 * Community pollution reports: categories, routing to the right authority,
 * rule-based triage, duplicate detection and dashboard statistics.
 * Pure functions. Storage lives in services/complaintStore.js.
 */

import { clamp, round } from './math.js';

export const COMPLAINT_CATEGORIES = Object.freeze({
  garbage_burning: {
    label: 'Garbage or leaf burning',
    authority: 'Municipal sanitation / solid-waste department',
    baseSeverity: 4,
    keywords: ['garbage', 'waste', 'leaves', 'leaf', 'kooda', 'kachra', 'plastic', 'trash', 'tyre', 'tire'],
  },
  construction_dust: {
    label: 'Construction or demolition dust',
    authority: 'Municipal building department or the pollution control board',
    baseSeverity: 3,
    keywords: ['construction', 'demolition', 'cement', 'sand', 'building', 'debris', 'malba'],
  },
  vehicle_smoke: {
    label: 'Visibly smoky vehicle',
    authority: 'Traffic police or transport department (emission-check enforcement)',
    baseSeverity: 2,
    keywords: ['exhaust', 'truck', 'bus', 'diesel', 'vehicle', 'black smoke', 'tempo'],
  },
  industrial: {
    label: 'Factory or industrial emissions',
    authority: 'State pollution control board',
    baseSeverity: 4,
    keywords: ['factory', 'chimney', 'industrial', 'plant', 'kiln', 'boiler', 'furnace'],
  },
  crop_burning: {
    label: 'Crop residue (stubble) burning',
    authority: 'District administration / agriculture department',
    baseSeverity: 5,
    keywords: ['stubble', 'crop', 'parali', 'paddy', 'field', 'farm'],
  },
  road_dust: {
    label: 'Unpaved or dusty road',
    authority: 'Municipal roads / public works department',
    baseSeverity: 2,
    keywords: ['road', 'unpaved', 'pothole', 'dusty', 'sweeping'],
  },
  generator: {
    label: 'Diesel generator',
    authority: 'Pollution control board',
    baseSeverity: 3,
    keywords: ['generator', 'dg set', 'genset'],
  },
  other: {
    label: 'Other air pollution',
    authority: 'Local municipal body or pollution control board',
    baseSeverity: 2,
    keywords: [],
  },
});

export const CATEGORY_IDS = Object.freeze(Object.keys(COMPLAINT_CATEGORIES));
export const STATUSES = Object.freeze(['open', 'in_review', 'resolved']);

const EARTH_RADIUS_KM = 6371;
const HALF_CIRCLE_DEG = 180;
const FULL_CIRCLE_DEG = 360;
const COORDINATE_DECIMALS = 3;
const SEVERE_AIR_LEVEL = 4;
const MIN_SEVERITY = 1;
const MAX_SEVERITY = 5;
const MAX_SUMMARY_LENGTH = 140;
const SUMMARY_TRUNCATE_LENGTH = 137;
const DEFAULT_DUPLICATE_RADIUS_KM = 0.3;
const DUPLICATE_WINDOW_HOURS = 6;
const MS_PER_HOUR = 3_600_000;
const DEFAULT_DUPLICATE_WINDOW_MS = DUPLICATE_WINDOW_HOURS * MS_PER_HOUR;
const ISO_DATE_LENGTH = 10;
const DAYS_IN_TREND = 7;
const MS_PER_DAY = 86_400_000;
const HOTSPOT_LIMIT = 3;

const toRad = (/** @type {number} */ deg) => (deg * Math.PI) / HALF_CIRCLE_DEG;

/**
 * Great-circle distance in km.
 * @param {{ lat: number, lon: number }} a
 * @param {{ lat: number, lon: number }} b
 * @returns {number}
 */
export function haversineKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/**
 * Initial bearing from a to b in degrees (0 = north), used by the radar view.
 * @param {{ lat: number, lon: number }} a
 * @param {{ lat: number, lon: number }} b
 * @returns {number}
 */
export function bearingDeg(a, b) {
  const y = Math.sin(toRad(b.lon - a.lon)) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lon - a.lon));
  return ((Math.atan2(y, x) * HALF_CIRCLE_DEG) / Math.PI + FULL_CIRCLE_DEG) % FULL_CIRCLE_DEG;
}

/** Grid cell (~11 km) used to index reports for nearby queries. */
export const CELL_SIZE_DEG = 0.1;
/**
 * @param {number} lat
 * @param {number} lon
 * @returns {string}
 */
export const cellKey = (lat, lon) => `${Math.floor(lat / CELL_SIZE_DEG)}:${Math.floor(lon / CELL_SIZE_DEG)}`;

/**
 * The cell and its eight neighbours: enough to cover any radius up to ~9 km.
 * @param {number} lat
 * @param {number} lon
 * @returns {string[]}
 */
export function neighbourCells(lat, lon) {
  const row = Math.floor(lat / CELL_SIZE_DEG);
  const col = Math.floor(lon / CELL_SIZE_DEG);
  const cells = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) cells.push(`${row + dr}:${col + dc}`);
  }
  return cells;
}

/**
 * Round a coordinate to ~100 m precision. Enough to act on, without pinpointing a home.
 * @param {number} value
 * @returns {number}
 */
export const roundCoordinate = (value) => round(value, COORDINATE_DECIMALS);

/**
 * Guess a category from free text when the reporter chose "other".
 * @param {string} description
 * @returns {string}
 */
export function guessCategory(description) {
  const text = description.toLowerCase();
  let best = { id: 'other', hits: 0 };
  for (const [id, { keywords }] of Object.entries(COMPLAINT_CATEGORIES)) {
    const hits = keywords.filter((word) => text.includes(word)).length;
    if (hits > best.hits) best = { id, hits };
  }
  return best.id;
}

/**
 * Formal complaint letter the reporter can send to the authority.
 * @param {{ category: string, description: string, placeName: string, date: string, airLabel?: string }} input
 * @returns {string}
 */
export function draftLetter({ category, description, placeName, date, airLabel }) {
  const { label, authority } = COMPLAINT_CATEGORIES[/** @type {keyof typeof COMPLAINT_CATEGORIES} */ (category)];
  const air = airLabel
    ? ` Air quality in the area is currently rated “${airLabel}”, which makes this source especially harmful.`
    : '';
  return [
    `To: ${authority}`,
    `Subject: ${label} near ${placeName}`,
    '',
    'Respected Sir/Madam,',
    '',
    `I wish to report ${label.toLowerCase()} near ${placeName}, observed on ${date}.${air}`,
    '',
    `Details: ${description}`,
    '',
    'I request an inspection and action under the applicable air-pollution rules, and an update on the steps taken.',
    '',
    'Thank you,',
    'A concerned resident',
  ].join('\n');
}

/**
 * Deterministic triage, used directly and as the AI fallback.
 * @param {{ category: string, description: string, placeName: string, userSeverity?: number }} report
 * @param {{ level?: number, airLabel?: string, date: string }} context
 */
export function triageByRules(report, { level = 0, airLabel, date }) {
  const category = report.category === 'other' ? guessCategory(report.description) : report.category;
  const meta = COMPLAINT_CATEGORIES[/** @type {keyof typeof COMPLAINT_CATEGORIES} */ (category)];
  // Any extra source hurts most when the air is already unhealthy.
  const airBoost = level >= SEVERE_AIR_LEVEL ? 1 : 0;
  const base = report.userSeverity ? Math.round((meta.baseSeverity + report.userSeverity) / 2) : meta.baseSeverity;
  const summary =
    report.description.length > MAX_SUMMARY_LENGTH
      ? `${report.description.slice(0, SUMMARY_TRUNCATE_LENGTH)}…`
      : report.description;

  return {
    category,
    severity: clamp(base + airBoost, MIN_SEVERITY, MAX_SEVERITY),
    authority: meta.authority,
    summary,
    letter: draftLetter({ category, description: report.description, placeName: report.placeName, date, airLabel }),
    triageSource: 'rules',
  };
}

/**
 * A report of the same kind, close by and recent, counts as a confirmation, not a new report.
 * @param {any[]} reports
 * @param {{ category: string, lat: number, lon: number }} candidate
 * @param {{ radiusKm?: number, windowMs?: number, now?: number }} [options]
 * @returns {any | null}
 */
export function findDuplicate(
  reports,
  candidate,
  { radiusKm = DEFAULT_DUPLICATE_RADIUS_KM, windowMs = DEFAULT_DUPLICATE_WINDOW_MS, now = Date.now() } = {},
) {
  return (
    reports.find(
      (report) =>
        report.category === candidate.category &&
        report.status !== 'resolved' &&
        now - Date.parse(report.createdAt) < windowMs &&
        haversineKm(report, candidate) <= radiusKm,
    ) ?? null
  );
}

const dayKey = (/** @type {number} */ epoch) => new Date(epoch).toISOString().slice(0, ISO_DATE_LENGTH);

/**
 * Dashboard statistics for the reports around a point.
 * @param {any[]} reports public report records
 * @param {{ now?: number }} [options]
 */
export function summarizeReports(reports, { now = Date.now() } = {}) {
  const byStatus = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  const byCategory = new Map();
  const cells = new Map();

  for (const report of reports) {
    byStatus[report.status] += 1;
    byCategory.set(report.category, (byCategory.get(report.category) ?? 0) + 1);

    const key = `${report.lat.toFixed(2)},${report.lon.toFixed(2)}`;
    const cell = cells.get(key) ?? {
      lat: report.lat,
      lon: report.lon,
      count: 0,
      confirmations: 0,
      categories: new Map(),
    };
    cell.count += 1;
    cell.confirmations += report.confirmations;
    cell.categories.set(report.category, (cell.categories.get(report.category) ?? 0) + 1);
    cells.set(key, cell);
  }

  const last7Days = Array.from({ length: DAYS_IN_TREND }, (_, i) => ({
    date: dayKey(now - (DAYS_IN_TREND - 1 - i) * MS_PER_DAY),
    count: 0,
  }));
  const dayIndex = new Map(last7Days.map((day, i) => [day.date, i]));
  for (const report of reports) {
    const index = dayIndex.get(dayKey(Date.parse(report.createdAt)));
    if (index !== undefined) last7Days[index].count += 1;
  }

  const hotspots = [...cells.values()]
    .sort((a, b) => b.confirmations - a.confirmations)
    .slice(0, HOTSPOT_LIMIT)
    .map(({ categories, ...cell }) => ({
      ...cell,
      topCategory: [...categories.entries()].sort((a, b) => b[1] - a[1])[0][0],
    }));

  const resolvedShare = reports.length ? Math.round((byStatus.resolved / reports.length) * 100) : 0;

  return {
    total: reports.length,
    byStatus,
    resolvedShare,
    confirmations: reports.reduce((sum, report) => sum + report.confirmations, 0),
    byCategory: [...byCategory.entries()]
      .map(([id, count]) => ({
        id,
        label: COMPLAINT_CATEGORIES[/** @type {keyof typeof COMPLAINT_CATEGORIES} */ (id)].label,
        count,
      }))
      .sort((a, b) => b.count - a.count),
    last7Days,
    hotspots,
  };
}
