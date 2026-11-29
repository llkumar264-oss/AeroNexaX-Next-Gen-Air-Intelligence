import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { planActivity } from '../src/domain/activity.js';
import { dailyOutlook } from '../src/domain/windows.js';
import { normalizeConditions } from '../src/services/airQuality.js';
import { FIXTURE_START_EPOCH, openMeteoPayload } from './helpers/fixtures.js';

const { hourly } = normalizeConditions(openMeteoPayload());
const nineAm = FIXTURE_START_EPOCH + 9 * 3_600_000;

describe('planActivity', () => {
  it('finds the best start time and quantifies the saving', () => {
    const plan = planActivity({ hourly, activity: 'run', durationMin: 45, now: nineAm });
    assert.ok(plan);
    assert.equal(plan.best.start, '14:00');
    assert.ok(plan.dose.bestUg < plan.dose.nowUg && plan.dose.nowUg < plan.dose.worstUg);
    assert.ok(plan.savingVsNowPct > 0);
    assert.equal(plan.dose.bestWithMaskUg, null);
    assert.equal(plan.suitability.length, 24);
  });

  it('widens the window for longer activities and offers mask maths for light ones', () => {
    const plan = planActivity({ hourly, activity: 'walk', durationMin: 150, now: nineAm });
    assert.ok(plan);
    assert.equal(plan.best.end, '16:00');
    assert.ok(plan.dose.bestWithMaskUg !== null && plan.dose.bestWithMaskUg < plan.dose.bestUg);
  });

  it('tells people to move indoors when even the best hours are bad', () => {
    const smoggy = hourly.map((point) => ({ ...point, pm25: (point.pm25 ?? 0) + 200 }));
    const plan = planActivity({ hourly: smoggy, activity: 'kids_play', durationMin: 60, now: nineAm });
    assert.ok(plan);
    assert.equal(plan.verdict.id, 'indoors');
  });

  it('rejects unknown activities and returns null without data', () => {
    assert.throws(
      () => planActivity({ hourly, activity: /** @type {any} */ ('skydive'), durationMin: 30 }),
      RangeError,
    );
    assert.equal(planActivity({ hourly: [], activity: 'walk', durationMin: 30 }), null);
  });
});

describe('dailyOutlook', () => {
  it('summarises each full day and flags the best one', () => {
    const days = dailyOutlook(hourly);
    assert.equal(days.length, 4);
    assert.equal(days.filter((day) => day.isBest).length, 1);
    assert.equal(days[0].cleanestHour, '14:00');
  });

  it('skips partial days', () => {
    assert.equal(dailyOutlook(hourly.slice(0, 30)).length, 1);
  });

  it('handles missing pm25 readings and cycle/walk activities', () => {
    assert.deepEqual(dailyOutlook([]), []);
    const gappy = hourly.slice(0, 24).map((h, i) => (i === 0 ? { ...h, pm25: null } : h));
    const days = dailyOutlook(gappy);
    assert.equal(days.length, 1);
    const walk = planActivity({ hourly: gappy, activity: 'walk', durationMin: 30, now: FIXTURE_START_EPOCH });
    assert.ok(walk);
    const cycle = planActivity({ hourly: gappy, activity: 'cycle', durationMin: 60, now: FIXTURE_START_EPOCH });
    assert.ok(cycle);
    const zeroNowHourly = hourly.slice(0, 24).map((h, i) => (i === 0 ? { ...h, pm25: 0 } : h));
    const zeroNow = planActivity({
      hourly: zeroNowHourly,
      activity: 'walk',
      durationMin: 30,
      now: FIXTURE_START_EPOCH,
    });
    assert.equal(zeroNow?.savingVsNowPct, 0);
    const allNull = hourly.slice(0, 24).map((h) => ({ ...h, pm25: null }));
    assert.equal(dailyOutlook(allNull).length, 0);
  });
});
