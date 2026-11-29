/**
 * Deterministic clean-air planner.
 *
 * Every recommendation is scored by re-running the exposure model with that
 * one change applied, so each "impact" figure is computed, never guessed.
 * The AI layer only explains and personalises these results. It never makes
 * up the numbers.
 */

import { healthAdvice } from '../aqi.js';
import { recommendedCadr } from '../exposure.js';
import { round } from '../math.js';
import { ACTION_IDS, ACTIONS, CATEGORIES, CATEGORY_LABELS } from './actions.js';
import { baselineScenario, doseOf } from './scenario.js';
import { buildSchedule } from './schedule.js';
import { doseImpact, isSensitiveHousehold, NO_DOSE_IMPACT, summarizeAir, UG_PER_CIGARETTE } from './summary.js';

export { ACTION_IDS, CATEGORIES, CATEGORY_LABELS, baselineScenario, isSensitiveHousehold, summarizeAir };

const SENSITIVE_PRIORITY_MULTIPLIER = 1.5;
const CO2_PRIORITY_WEIGHT = 0.5;

/**
 * Build a quantified, household-specific clean-air plan.
 * @param {import('../../types.js').Profile} profile validated household profile
 * @param {{ pollutants: Record<string, number | null | undefined>, windows: any }} conditions
 * @returns {any}
 */
export function buildPlan(profile, conditions) {
  const air = summarizeAir(conditions);
  const context = { profile, air, level: air.level, scenario: baselineScenario(profile) };
  const baseline = doseOf(context.scenario, air);

  const relevant = ACTIONS.filter((action) => action.when(context));

  // Apply exposure changes as a chain. Each one is credited with its marginal
  // effect and kept only if it lowers the dose. Trade-offs stay visible: moving
  // a car commuter (already on recirculation) to the metro cuts CO₂ but can
  // slightly raise their own exposure, and the plan shows both numbers.
  let improved = context.scenario;
  let improvedDose = baseline.totalUg;

  const actions = relevant.map((action) => {
    /** @type {any} */
    let impact = null;
    if (action.apply) {
      const candidate = action.apply(improved, context);
      const candidateDose = doseOf(candidate, air).totalUg;
      impact = doseImpact(improvedDose - candidateDose, baseline.totalUg);
      if (candidateDose < improvedDose) {
        improved = candidate;
        improvedDose = candidateDose;
      }
    }
    if (action.co2) {
      impact = { ...(impact ?? NO_DOSE_IMPACT), co2KgPerWeek: round(action.co2(profile), 1) };
    }
    return { id: action.id, category: action.category, title: action.title, how: action.how, impact };
  });

  const sensitive = isSensitiveHousehold(profile);
  const priority = (/** @type {{ impact: any }} */ { impact }) =>
    impact
      ? Math.max(0, impact.exposureReductionPct ?? 0) * (sensitive ? SENSITIVE_PRIORITY_MULTIPLIER : 1) +
        (impact.co2KgPerWeek ?? 0) * CO2_PRIORITY_WEIGHT
      : -1;
  actions.sort((a, b) => priority(b) - priority(a));

  const improvedDoseDetail = doseOf(improved, air);

  // Carpooling is an alternative to switching mode, so it is not added on top.
  const co2KgPerWeek = actions
    .filter((action) => action.id !== 'carpool')
    .reduce((sum, action) => sum + (action.impact?.co2KgPerWeek ?? 0), 0);
  const totals = {
    ...doseImpact(baseline.totalUg - improvedDose, baseline.totalUg),
    co2KgPerWeek: round(co2KgPerWeek, 1),
  };

  return {
    air,
    sensitive,
    advisory: healthAdvice(air.level, { sensitive }),
    baseline: { ...baseline, cigarettesPerDay: round(baseline.totalUg / UG_PER_CIGARETTE, 1) },
    improved: { ...improvedDoseDetail, cigarettesPerDay: round(improvedDoseDetail.totalUg / UG_PER_CIGARETTE, 1) },
    totals,
    actions,
    schedule: buildSchedule({ air, profile, improved }),
    purifier: recommendedCadr(context.scenario.volumeM3),
  };
}
