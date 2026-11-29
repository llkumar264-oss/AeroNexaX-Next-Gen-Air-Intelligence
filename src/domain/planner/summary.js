import { computeIndex, pm25Level, STANDARDS } from '../aqi.js';
import { CIGARETTE_EQUIVALENT_UG_M3 } from '../exposure.js';
import { round } from '../math.js';

/** An adult breathes roughly 12 m³ a day at mixed activity. Used to turn dose into cigarettes. */
const REFERENCE_DAILY_INHALATION_M3 = 12;
export const UG_PER_CIGARETTE = CIGARETTE_EQUIVALENT_UG_M3 * REFERENCE_DAILY_INHALATION_M3;
const DAYS_PER_WEEK = 7;

export const NO_DOSE_IMPACT = Object.freeze({
  exposureReductionPct: null,
  doseSavedUgPerDay: null,
  cigarettesAvoidedPerWeek: null,
});

/**
 * Whether any household member belongs to a smog-sensitive group.
 * @param {{ household: import('../../types.js').HouseholdProfile }} profile
 * @returns {boolean}
 */
export const isSensitiveHousehold = ({ household }) =>
  Boolean(household.children || household.elderly || household.pregnant || household.respiratory || household.heart);

/**
 * Summarise the air context the planner needs.
 * @param {{ pollutants: Record<string, number | null | undefined>, windows: any }} conditions
 * @returns {any}
 */
export function summarizeAir({ pollutants, windows }) {
  const naqi = computeIndex(pollutants, STANDARDS.NAQI);
  const us = computeIndex(pollutants, STANDARDS.US);
  const mean24h = windows?.mean ?? pollutants.pm25 ?? 0;
  return {
    pm25Now: pollutants.pm25,
    mean24h,
    naqi,
    us,
    // Decisions use the stricter, health-based US scale. Both indices are still shown.
    level: Math.max(us?.level ?? 0, pm25Level(mean24h, STANDARDS.US) ?? 0),
    windows,
  };
}

/**
 * Convert a daily dose reduction into percentage, µg, and cigarette equivalents.
 * @param {number} savedUg
 * @param {number} baselineUg
 * @returns {{ exposureReductionPct: number, doseSavedUgPerDay: number, cigarettesAvoidedPerWeek: number, co2KgPerWeek: null }}
 */
export function doseImpact(savedUg, baselineUg) {
  return {
    exposureReductionPct: baselineUg > 0 ? round((savedUg / baselineUg) * 100) : 0,
    doseSavedUgPerDay: round(savedUg),
    cigarettesAvoidedPerWeek: round((savedUg * DAYS_PER_WEEK) / UG_PER_CIGARETTE, 1),
    co2KgPerWeek: null,
  };
}
