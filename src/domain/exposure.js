/**
 * Personal PM2.5 exposure model.
 *
 * Indoor air uses the standard single-zone, steady-state mass balance:
 *
 *            P·a·C_out + E/V
 *   C_in = ───────────────────
 *            a + k + CADR/V
 *
 *   P    penetration factor of outdoor particles through the building shell
 *   a    air-exchange rate (1/h)
 *   k    indoor deposition rate (1/h)
 *   E    indoor source emission rate (µg/h)
 *   V    room volume (m³)
 *   CADR clean-air delivery rate of a filter (m³/h)
 *
 * Emission rates and breathing rates are order-of-magnitude central values from
 * the indoor-air and exposure-factor literature. They are meant to compare
 * choices against each other, not to stand in for a sensor.
 *
 * Pure module, shared with the browser.
 */

import { round } from './math.js';

export const CEILING_HEIGHT_M = 2.7;
export const DEPOSITION_PER_H = 0.2;
/** Berkeley Earth: breathing 22 µg/m³ of PM2.5 for a day ≈ smoking one cigarette. */
export const CIGARETTE_EQUIVALENT_UG_M3 = 22;
/** Typical real-world protection of a well-fitted N95 (lab filtration is ~95 %). */
export const N95_REAL_WORLD_FACTOR = 0.4;
/** DIY box fan + four MERV-13 filters, measured CADR is roughly 600–1000 m³/h. */
export const DIY_FILTER_BOX_CADR = 600;
/** Share of waking hours at home spent in the filtered room. */
export const FILTERED_ROOM_AWAKE_SHARE = 0.5;

export const VENTILATION = Object.freeze({
  tight: { airExchangePerH: 0.3, penetration: 0.8, label: 'Well sealed' },
  average: { airExchangePerH: 0.6, penetration: 0.8, label: 'Average gaps' },
  leaky: { airExchangePerH: 1.2, penetration: 0.9, label: 'Draughty / leaky' },
  open: { airExchangePerH: 4, penetration: 1, label: 'Windows open' },
});

/** Breathing rates for an adult, m³/h. */
export const BREATHING_RATE = Object.freeze({
  sleep: 0.3,
  rest: 0.5,
  light: 0.9,
  moderate: 1.6,
  vigorous: 3.0,
});

/** Indoor PM2.5 sources: emission while active (µg/h) and default daily hours. */
export const INDOOR_SOURCES = Object.freeze({
  lpgCooking: { emission: 25_000, hours: 2, label: 'Cooking on LPG / PNG' },
  biomassCooking: { emission: 400_000, hours: 2, label: 'Cooking on wood, dung or coal' },
  incense: { emission: 60_000, hours: 1, label: 'Incense, dhoop or mosquito coil' },
  smoking: { emission: 40_000, hours: 2, label: 'Smoking indoors' },
  brazier: { emission: 150_000, hours: 4, label: 'Coal or wood heater (angithi)' },
});

/** Commute micro-environments: speed (km/h), concentration vs ambient, CO₂ per passenger-km. */
export const COMMUTE_MODES = Object.freeze({
  car: { speedKmh: 25, exposureFactor: 0.8, co2KgPerKm: 0.17, label: 'Car' },
  two_wheeler: { speedKmh: 25, exposureFactor: 1.3, co2KgPerKm: 0.06, label: 'Two-wheeler' },
  auto: { speedKmh: 20, exposureFactor: 1.3, co2KgPerKm: 0.08, label: 'Auto-rickshaw' },
  bus: { speedKmh: 15, exposureFactor: 1.0, co2KgPerKm: 0.05, label: 'Bus' },
  metro: { speedKmh: 30, exposureFactor: 0.6, co2KgPerKm: 0.03, label: 'Metro / train' },
  bicycle: { speedKmh: 12, exposureFactor: 1.2, co2KgPerKm: 0, label: 'Bicycle' },
  walk: { speedKmh: 5, exposureFactor: 1.2, co2KgPerKm: 0, label: 'Walking' },
  wfh: { speedKmh: 1, exposureFactor: 0, co2KgPerKm: 0, label: 'Work from home' },
});

/** Breathing rate while commuting by each mode. */
const COMMUTE_EFFORT = Object.freeze({ bicycle: 'moderate', walk: 'light' });

/**
 * Room volume in m³ assuming standard ceiling height.
 * @param {number} areaM2 floor area in m²
 * @returns {number}
 */
export const roomVolume = (areaM2) => areaM2 * CEILING_HEIGHT_M;

/**
 * Steady-state indoor PM2.5 with all given sources burning continuously.
 * @param {object} input
 * @param {number} input.outdoor outdoor PM2.5, µg/m³
 * @param {number} input.volumeM3 room volume
 * @param {keyof typeof VENTILATION} [input.ventilation]
 * @param {number} [input.cadr] filter CADR, m³/h
 * @param {number} [input.emission] total indoor emission, µg/h
 * @returns {number} µg/m³
 */
export function indoorConcentration({ outdoor, volumeM3, ventilation = 'average', cadr = 0, emission = 0 }) {
  const shell = VENTILATION[ventilation] ?? VENTILATION.average;
  const loss = shell.airExchangePerH + DEPOSITION_PER_H + cadr / volumeM3;
  return (shell.penetration * shell.airExchangePerH * outdoor + emission / volumeM3) / loss;
}

/**
 * Time-averaged indoor PM2.5 over 24 h. Sources run only for their active hours,
 * so each adds its steady-state contribution weighted by hours/24
 * (valid because the mass balance is linear).
 * @param {object} home
 * @param {number} home.outdoor
 * @param {number} home.volumeM3
 * @param {keyof typeof VENTILATION} home.ventilation
 * @param {number} home.cadr
 * @param {{ emission: number, hours: number }[]} home.sources
 */
export function dailyIndoorAverage({ outdoor, volumeM3, ventilation, cadr, sources }) {
  const background = indoorConcentration({ outdoor, volumeM3, ventilation, cadr });
  return sources.reduce((total, { emission, hours }) => {
    const added = indoorConcentration({ outdoor: 0, volumeM3, ventilation, cadr, emission });
    return total + added * (hours / HOURS_PER_DAY);
  }, background);
}

const TARGET_ACH_SMOKE = 5;
const M3_H_PER_CFM = 1.699;
const DAYS_PER_WEEK = 7;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const SLEEP_HOURS = 8;

/**
 * CADR that gives `targetAch` clean-air changes per hour.
 * Five per hour is the common recommendation for smoke events.
 * @param {number} volumeM3
 * @param {number} [targetAch]
 * @returns {{ m3PerHour: number, cfm: number }}
 */
export function recommendedCadr(volumeM3, targetAch = TARGET_ACH_SMOKE) {
  const m3PerHour = Math.ceil(volumeM3 * targetAch);
  return { m3PerHour, cfm: Math.ceil(m3PerHour / M3_H_PER_CFM) };
}

/**
 * Convert a 24 h mean PM2.5 level into daily cigarette equivalents.
 * @param {number} avgPm25 µg/m³
 * @returns {number}
 */
export const cigarettesEquivalent = (avgPm25) => round(Math.max(0, avgPm25) / CIGARETTE_EQUIVALENT_UG_M3, 1);

/**
 * Average one-way commute time per day, in hours, spread over the week.
 * @param {{ mode: keyof typeof COMMUTE_MODES, distanceKm: number, daysPerWeek: number }} commute
 * @returns {number}
 */
export function dailyCommuteHours({ mode, distanceKm, daysPerWeek }) {
  if (mode === 'wfh' || distanceKm <= 0 || daysPerWeek <= 0) return 0;
  return ((distanceKm * 2) / COMMUTE_MODES[mode].speedKmh) * (daysPerWeek / DAYS_PER_WEEK);
}

/**
 * Inhaled PM2.5 over one day for one adult, split by micro-environment.
 * @param {any} scenario see planner.baselineScenario
 * @param {{ outdoorMean: number, exerciseOutdoor: number }} air
 * @returns {{ totalUg: number, indoorPm25: number, segments: { id: string, label: string, hours: number, concentration: number, doseUg: number }[] }}
 */
export function dailyDose(scenario, air) {
  const home = {
    outdoor: air.outdoorMean,
    volumeM3: scenario.volumeM3,
    ventilation: scenario.ventilation,
    sources: scenario.sources,
  };
  // The filtered room is where people sleep. While awake they split their time
  // between it and the rest of the (unfiltered) home.
  const filteredPm25 = dailyIndoorAverage({ ...home, cadr: scenario.cadr });
  const unfilteredPm25 = dailyIndoorAverage({ ...home, cadr: 0 });
  const awakePm25 = FILTERED_ROOM_AWAKE_SHARE * filteredPm25 + (1 - FILTERED_ROOM_AWAKE_SHARE) * unfilteredPm25;

  const outerProtection = scenario.maskOutdoors ? N95_REAL_WORLD_FACTOR : 1;
  const commuteMode = COMMUTE_MODES[/** @type {keyof typeof COMMUTE_MODES} */ (scenario.commute.mode)];
  const commuteHours = dailyCommuteHours(scenario.commute);
  const commuteExposure = scenario.commute.mode === 'car' ? scenario.carCabinFactor : commuteMode.exposureFactor;
  const maskable = !['car', 'metro'].includes(scenario.commute.mode);

  const exerciseHours = scenario.exerciseMinutes / MINUTES_PER_HOUR;
  const exerciseConcentration = scenario.exerciseIndoors ? awakePm25 : air.exerciseOutdoor * outerProtection;
  const errandHours = scenario.errandHours;
  const sleepHours = SLEEP_HOURS;
  const awakeIndoorHours = Math.max(0, HOURS_PER_DAY - sleepHours - commuteHours - exerciseHours - errandHours);

  const segments = [
    ['sleep', 'Sleeping at home', sleepHours, filteredPm25, BREATHING_RATE.sleep],
    ['home', 'Awake at home', awakeIndoorHours, awakePm25, BREATHING_RATE.rest],
    [
      'commute',
      `Commuting (${commuteMode.label.toLowerCase()})`,
      commuteHours,
      air.outdoorMean * commuteExposure * (maskable ? outerProtection : 1),
      BREATHING_RATE[
        /** @type {keyof typeof BREATHING_RATE} */ (
          COMMUTE_EFFORT[/** @type {keyof typeof COMMUTE_EFFORT} */ (scenario.commute.mode)] ?? 'rest'
        )
      ],
    ],
    [
      'exercise',
      scenario.exerciseIndoors ? 'Exercise indoors' : 'Exercise outdoors',
      exerciseHours,
      exerciseConcentration,
      BREATHING_RATE.vigorous,
    ],
    ['errands', 'Errands and time outside', errandHours, air.outdoorMean * outerProtection, BREATHING_RATE.light],
  ]
    .filter(([, , hours]) => hours > 0)
    .map(([id, label, hours, concentration, rate]) => ({
      id,
      label,
      hours: round(hours, 2),
      concentration: round(concentration, 1),
      doseUg: round(concentration * rate * hours),
    }));

  return {
    totalUg: segments.reduce((sum, segment) => sum + segment.doseUg, 0),
    indoorPm25: round(awakePm25, 1),
    segments,
  };
}
