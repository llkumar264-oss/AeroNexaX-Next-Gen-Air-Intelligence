/**
 * Air-quality index maths for two standards:
 *  - US EPA AQI (PM2.5 breakpoints from the 2024 revision)
 *  - India's National Air Quality Index (CPCB NAQI)
 *
 * Pure, dependency-free ES module: imported by the server and served to the
 * browser unchanged, so both sides always agree on the numbers.
 *
 * All concentrations are in µg/m³ (CO included, converted from the mg/m³
 * CPCB table).
 */

export const STANDARDS = Object.freeze({ US: 'us', NAQI: 'naqi' });

/** Breakpoint rows: [concentrationLow, concentrationHigh, indexLow, indexHigh]. */
const BREAKPOINTS = Object.freeze({
  [STANDARDS.US]: {
    pm25: [
      [0, 9.0, 0, 50],
      [9.0, 35.4, 51, 100],
      [35.4, 55.4, 101, 150],
      [55.4, 125.4, 151, 200],
      [125.4, 225.4, 201, 300],
      [225.4, 325.4, 301, 500],
    ],
    pm10: [
      [0, 54, 0, 50],
      [54, 154, 51, 100],
      [154, 254, 101, 150],
      [254, 354, 151, 200],
      [354, 424, 201, 300],
      [424, 604, 301, 500],
    ],
  },
  [STANDARDS.NAQI]: {
    pm25: [
      [0, 30, 0, 50],
      [30, 60, 51, 100],
      [60, 90, 101, 200],
      [90, 120, 201, 300],
      [120, 250, 301, 400],
      [250, 500, 401, 500],
    ],
    pm10: [
      [0, 50, 0, 50],
      [50, 100, 51, 100],
      [100, 250, 101, 200],
      [250, 350, 201, 300],
      [350, 430, 301, 400],
      [430, 600, 401, 500],
    ],
    no2: [
      [0, 40, 0, 50],
      [40, 80, 51, 100],
      [80, 180, 101, 200],
      [180, 280, 201, 300],
      [280, 400, 301, 400],
      [400, 800, 401, 500],
    ],
    o3: [
      [0, 50, 0, 50],
      [50, 100, 51, 100],
      [100, 168, 101, 200],
      [168, 208, 201, 300],
      [208, 748, 301, 400],
      [748, 1000, 401, 500],
    ],
    so2: [
      [0, 40, 0, 50],
      [40, 80, 51, 100],
      [80, 380, 101, 200],
      [380, 800, 201, 300],
      [800, 1600, 301, 400],
      [1600, 2400, 401, 500],
    ],
    co: [
      [0, 1000, 0, 50],
      [1000, 2000, 51, 100],
      [2000, 10000, 101, 200],
      [10000, 17000, 201, 300],
      [17000, 34000, 301, 400],
      [34000, 50000, 401, 500],
    ],
  },
});

/** Upper index bound of each category, with its label. Level = array position. */
const CATEGORIES = Object.freeze({
  [STANDARDS.US]: [
    [50, 'Good'],
    [100, 'Moderate'],
    [150, 'Unhealthy for sensitive groups'],
    [200, 'Unhealthy'],
    [300, 'Very unhealthy'],
    [Infinity, 'Hazardous'],
  ],
  [STANDARDS.NAQI]: [
    [50, 'Good'],
    [100, 'Satisfactory'],
    [200, 'Moderate'],
    [300, 'Poor'],
    [400, 'Very poor'],
    [Infinity, 'Severe'],
  ],
});

export const POLLUTANTS = Object.freeze({
  pm25: {
    label: 'PM2.5',
    name: 'Fine particles',
    note: 'Reach deep into lungs and blood. The main winter-smog threat.',
  },
  pm10: { label: 'PM10', name: 'Coarse particles', note: 'Road dust and construction. Irritate airways.' },
  no2: { label: 'NO₂', name: 'Nitrogen dioxide', note: 'Mostly traffic exhaust. Inflames airways.' },
  o3: { label: 'O₃', name: 'Ozone', note: 'Forms in afternoon sunlight. Triggers asthma.' },
  so2: { label: 'SO₂', name: 'Sulphur dioxide', note: 'Coal and industry. Tightens airways.' },
  co: { label: 'CO', name: 'Carbon monoxide', note: 'From burning fuel. Dangerous in closed rooms.' },
});

/**
 * Linear interpolation of a concentration onto an index scale.
 * @param {number | null | undefined} concentration µg/m³
 * @param {number[][]} table breakpoint rows
 * @returns {number|null} rounded sub-index, or null for missing/invalid data
 */
export function subIndex(concentration, table) {
  if (typeof concentration !== 'number' || !Number.isFinite(concentration) || concentration < 0) return null;
  const row = table.find(([, high]) => concentration <= high) ?? /** @type {number[]} */ (table.at(-1));
  const [cLow, cHigh, iLow, iHigh] = row;
  const clamped = Math.min(concentration, cHigh);
  return Math.round(((iHigh - iLow) / (cHigh - cLow)) * (clamped - cLow) + iLow);
}

/**
 * @param {number} value index value
 * @param {string} standard one of STANDARDS
 * @returns {{ level: number, label: string }}
 */
export function categorize(value, standard) {
  const scale = /** @type {Record<string, Array<[number, string]>>} */ (/** @type {unknown} */ (CATEGORIES))[standard];
  if (!scale) throw new RangeError(`Unknown AQI standard: ${standard}`);
  const level = scale.findIndex(([upper]) => value <= upper);
  return { level, label: scale[level][1] };
}

/**
 * Overall index = the worst pollutant sub-index (both standards work this way).
 * @param {Record<string, number|null|undefined>} concentrations µg/m³ keyed by pollutant
 * @param {string} standard
 * @returns {{ standard: string, value: number, dominant: string, level: number, label: string } | null}
 */
export function computeIndex(concentrations, standard) {
  const tables = /** @type {Record<string, Record<string, number[][]>>} */ (BREAKPOINTS)[standard];
  if (!tables) throw new RangeError(`Unknown AQI standard: ${standard}`);

  /** @type {{ value: number, dominant: string } | null} */
  let worst = null;
  for (const [pollutant, table] of Object.entries(tables)) {
    const value = subIndex(concentrations?.[pollutant], table);
    if (value !== null && (worst === null || value > worst.value)) {
      worst = { value, dominant: pollutant };
    }
  }
  if (!worst) return null;
  return { standard, ...worst, ...categorize(worst.value, standard) };
}

/**
 * Index for a PM2.5 reading alone — used for per-hour forecast colouring.
 * @param {number | null | undefined} pm25
 * @param {string} standard
 * @returns {number | null}
 */
export function pm25Level(pm25, standard) {
  const tables = /** @type {Record<string, Record<string, number[][]>>} */ (BREAKPOINTS)[standard];
  const value = subIndex(pm25, tables.pm25);
  return value === null ? null : categorize(value, standard).level;
}

const GENERAL_ADVICE = [
  'Air is clean. A good day to air out your home.',
  'Acceptable for most people. Unusually sensitive people should take it easy outdoors.',
  'Sensitive groups should cut down long or heavy outdoor exertion.',
  'Everyone should reduce outdoor exertion. Keep windows closed at peak hours.',
  'Avoid outdoor activity. Run filtration indoors and wear a well-fitted N95 outside.',
  'Health emergency conditions. Stay indoors with filtered air and avoid all outdoor exertion.',
];

const SENSITIVE_ADVICE = [
  'No special precautions needed.',
  'Watch for coughing or breathlessness in children, older adults and anyone with asthma.',
  'Children, older adults, pregnant members and people with heart or lung conditions should stay indoors for exercise.',
  'Sensitive members should stay indoors in the cleanest room. Keep reliever medicines within reach.',
  'Sensitive members should not go outdoors unless necessary. Follow their doctor’s action plan.',
  'Sensitive members should stay in a filtered room. Seek medical help for chest pain or severe breathlessness.',
];

/**
 * @param {number} level 0–5 category level
 * @param {{ sensitive?: boolean }} [options]
 * @returns {{ general: string, sensitive: string|null }}
 */
export function healthAdvice(level, { sensitive = false } = {}) {
  const safeLevel = Math.max(0, Math.min(5, level));
  return {
    general: GENERAL_ADVICE[safeLevel],
    sensitive: sensitive ? SENSITIVE_ADVICE[safeLevel] : null,
  };
}
