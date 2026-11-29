import { DIY_FILTER_BOX_CADR, INDOOR_SOURCES, dailyDose, roomVolume } from '../exposure.js';

export const EXHAUST_CAPTURE = 0.6;
export const RECIRCULATION_CABIN_FACTOR = 0.5;
export const DEFAULT_CABIN_FACTOR = 0.8;

// Induction removes the flame, but the food itself still gives off fumes.
const COOKING_SOURCES = Object.freeze({
  lpg: { id: 'lpgCooking', scale: 1 },
  induction: { id: 'lpgCooking', scale: 0.5 },
  biomass: { id: 'biomassCooking', scale: 1 },
});

/**
 * Remove an indoor source by ID from a scenario.
 * @param {any} scenario
 * @param {string} id
 * @returns {any}
 */
export const withoutSource = (scenario, id) => ({
  ...scenario,
  sources: scenario.sources.filter((/** @type {{ id: string }} */ s) => s.id !== id),
});

/**
 * Build an indoor emission source descriptor.
 * @param {keyof typeof INDOOR_SOURCES} id
 * @param {number} [scale]
 * @returns {{ id: string, emission: number, hours: number }}
 */
export const source = (id, scale = 1) => ({
  id,
  emission: INDOOR_SOURCES[id].emission * scale,
  hours: INDOOR_SOURCES[id].hours,
});

/**
 * Translate the household profile into model inputs.
 * @param {import('../../types.js').Profile} profile validated household profile
 * @returns {any}
 */
export function baselineScenario(profile) {
  const { home, commute, lifestyle } = profile;
  const exhaustScale = home.kitchenExhaust ? 1 - EXHAUST_CAPTURE : 1;
  const sources = [];
  const cooking = COOKING_SOURCES[home.cookingFuel];

  if (cooking) {
    sources.push(source(/** @type {keyof typeof INDOOR_SOURCES} */ (cooking.id), cooking.scale * exhaustScale));
  }
  if (home.incense) sources.push(source('incense'));
  if (home.smokingIndoors) sources.push(source('smoking'));
  if (home.heating === 'brazier') sources.push(source('brazier'));

  return {
    volumeM3: roomVolume(home.roomAreaM2),
    ventilation: home.ventilation,
    cadr: home.purifierCadr,
    sources,
    commute: { ...commute },
    carCabinFactor: DEFAULT_CABIN_FACTOR,
    exerciseMinutes: lifestyle.exerciseMinutes,
    exerciseIndoors: false,
    exerciseAtCleanWindow: false,
    maskOutdoors: false,
    errandHours: lifestyle.errandHours,
  };
}

/**
 * Compute outdoor PM2.5 inputs for a scenario.
 * @param {any} scenario
 * @param {{ mean24h: number, windows: any }} air
 * @returns {{ outdoorMean: number, exerciseOutdoor: number }}
 */
export function airFor(scenario, air) {
  const exerciseOutdoor = scenario.exerciseAtCleanWindow && air.windows ? air.windows.best.meanPm25 : air.mean24h;
  return { outdoorMean: air.mean24h, exerciseOutdoor };
}

/**
 * Compute total daily PM2.5 dose for a scenario.
 * @param {any} scenario
 * @param {{ mean24h: number, windows: any }} air
 * @returns {any}
 */
export const doseOf = (scenario, air) => dailyDose(scenario, airFor(scenario, air));

export { DIY_FILTER_BOX_CADR };
