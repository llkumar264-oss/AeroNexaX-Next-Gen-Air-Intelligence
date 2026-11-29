import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { baselineScenario, buildPlan, isSensitiveHousehold } from '../src/domain/planner.js';
import { findAirWindows } from '../src/domain/windows.js';
import { normalizeConditions } from '../src/services/airQuality.js';
import { FIXTURE_START_EPOCH, openMeteoPayload, sampleProfile } from './helpers/fixtures.js';

const normalized = normalizeConditions(openMeteoPayload());
const conditions = {
  ...normalized,
  windows: findAirWindows(normalized.hourly, { now: FIXTURE_START_EPOCH + 9 * 3_600_000 }),
};
const byId = (/** @type {any} */ plan, /** @type {string} */ id) =>
  plan.actions.find((/** @type {{ id: string }} */ action) => action.id === id);

describe('baselineScenario', () => {
  it('turns home habits into indoor emission sources', () => {
    const ids = baselineScenario(sampleProfile({ home: { heating: 'brazier' } })).sources.map(
      (/** @type {{ id: string }} */ s) => s.id,
    );
    assert.deepEqual(ids, ['lpgCooking', 'incense', 'brazier']);
  });

  it('reduces cooking emissions when an exhaust is fitted', () => {
    const vented = baselineScenario(sampleProfile({ home: { kitchenExhaust: true } })).sources[0].emission;
    const unvented = baselineScenario(sampleProfile()).sources[0].emission;
    assert.ok(vented < unvented);
  });
});

describe('buildPlan', () => {
  const plan = buildPlan(sampleProfile(), conditions);

  it('always lowers the household dose', () => {
    assert.ok(plan.improved.totalUg < plan.baseline.totalUg);
    assert.ok(plan.totals.exposureReductionPct > 0);
  });

  it('credits each kept action with a marginal share that adds up to the total', () => {
    const kept = plan.actions.filter((/** @type {any} */ a) => (a.impact?.doseSavedUgPerDay ?? 0) > 0);
    const sum = kept.reduce(
      (/** @type {number} */ total, /** @type {any} */ a) => total + a.impact.doseSavedUgPerDay,
      0,
    );
    assert.ok(Math.abs(sum - plan.totals.doseSavedUgPerDay) <= kept.length);
  });

  it('removes indoor smoke before sealing gaps, so sealing helps', () => {
    assert.ok(byId(plan, 'seal-gaps').impact.exposureReductionPct > 0);
  });

  it('suggests a DIY filter only to homes without a purifier', () => {
    assert.ok(byId(plan, 'filter-box'));
    const equipped = buildPlan(sampleProfile({ home: { purifierCadr: 400 } }), conditions);
    assert.equal(byId(equipped, 'filter-box'), undefined);
  });

  it('reports CO₂ savings for commute changes', () => {
    const carPlan = buildPlan(sampleProfile({ commute: { mode: 'car' } }), conditions);
    assert.ok(byId(carPlan, 'switch-to-transit').impact.co2KgPerWeek > 0);
    assert.equal(byId(carPlan, 'carpool').impact.exposureReductionPct, null);
  });

  it('moves exercise indoors on hazardous days', () => {
    assert.ok(plan.schedule.some((/** @type {{ title: string }} */ item) => item.title === 'Indoor workout'));
  });

  it('adds medicine advice and sensitive advisories when relevant', () => {
    const profile = sampleProfile({ household: { respiratory: true } });
    const sensitivePlan = buildPlan(profile, conditions);
    assert.ok(isSensitiveHousehold(profile));
    assert.ok(byId(sensitivePlan, 'medicines-ready'));
    assert.ok(sensitivePlan.advisory.sensitive);
  });

  it('works without a forecast', () => {
    const noForecast = buildPlan(sampleProfile(), { ...conditions, windows: null });
    assert.equal(noForecast.air.mean24h, conditions.pollutants.pm25);
    assert.equal(byId(noForecast, 'ventilate-smart'), undefined);
  });
});
