import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cigarettesEquivalent,
  dailyCommuteHours,
  dailyDose,
  dailyIndoorAverage,
  indoorConcentration,
  recommendedCadr,
  roomVolume,
} from '../src/domain/exposure.js';

const volumeM3 = roomVolume(15);

describe('indoorConcentration', () => {
  it('gives a realistic indoor/outdoor ratio for a closed home', () => {
    const ratio = indoorConcentration({ outdoor: 200, volumeM3, ventilation: 'average' }) / 200;
    assert.ok(ratio > 0.4 && ratio < 0.8, `ratio was ${ratio}`);
  });

  it('drops sharply with a correctly sized purifier', () => {
    const cadr = recommendedCadr(volumeM3).m3PerHour;
    const filtered = indoorConcentration({ outdoor: 200, volumeM3, cadr });
    assert.ok(filtered < 30, `filtered was ${filtered}`);
  });

  it('approaches outdoor levels with windows open', () => {
    const open = indoorConcentration({ outdoor: 200, volumeM3, ventilation: 'open' });
    assert.ok(open > 180);
  });

  it('adds indoor sources on top of infiltration', () => {
    const base = indoorConcentration({ outdoor: 100, volumeM3 });
    const withIncense = indoorConcentration({ outdoor: 100, volumeM3, emission: 60_000 });
    assert.ok(withIncense > base * 2);
  });
});

describe('dailyIndoorAverage', () => {
  it('weights sources by their active hours', () => {
    const home = { outdoor: 0, volumeM3, ventilation: /** @type {const} */ ('average'), cadr: 0 };
    const allDay = dailyIndoorAverage({ ...home, sources: [{ emission: 24_000, hours: 24 }] });
    const oneHour = dailyIndoorAverage({ ...home, sources: [{ emission: 24_000, hours: 1 }] });
    assert.ok(Math.abs(allDay / oneHour - 24) < 1e-9);
  });
});

describe('helpers', () => {
  it('sizes purifiers for five air changes an hour', () => {
    assert.deepEqual(recommendedCadr(40), { m3PerHour: 200, cfm: 118 });
  });

  it('converts PM2.5 to cigarette equivalents', () => {
    assert.equal(cigarettesEquivalent(220), 10);
    assert.equal(cigarettesEquivalent(-5), 0);
  });

  it('spreads commute time over the week', () => {
    assert.equal(dailyCommuteHours({ mode: 'bus', distanceKm: 15, daysPerWeek: 7 }), 2);
    assert.equal(dailyCommuteHours({ mode: 'wfh', distanceKm: 15, daysPerWeek: 5 }), 0);
  });
});

describe('dailyDose', () => {
  const scenario = {
    volumeM3,
    ventilation: 'average',
    cadr: 0,
    sources: [],
    commute: { mode: 'walk', distanceKm: 2, daysPerWeek: 5 },
    carCabinFactor: 0.8,
    exerciseMinutes: 30,
    exerciseIndoors: false,
    exerciseAtCleanWindow: false,
    maskOutdoors: false,
    errandHours: 1,
  };
  const air = { outdoorMean: 150, exerciseOutdoor: 150 };

  it('accounts for all 24 hours', () => {
    const { segments } = dailyDose(scenario, air);
    const hours = segments.reduce((sum, segment) => sum + segment.hours, 0);
    assert.ok(Math.abs(hours - 24) < 0.05, `hours summed to ${hours}`);
  });

  it('is lowered by an N95 outdoors', () => {
    const masked = dailyDose({ ...scenario, maskOutdoors: true }, air).totalUg;
    assert.ok(masked < dailyDose(scenario, air).totalUg);
  });
});
