import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { STANDARDS, categorize, computeIndex, healthAdvice, pm25Level, subIndex } from '../src/domain/aqi.js';

describe('subIndex', () => {
  const table = [
    [0, 30, 0, 50],
    [30, 60, 51, 100],
  ];

  it('interpolates linearly inside a breakpoint band', () => {
    assert.equal(subIndex(15, table), 25);
    assert.equal(subIndex(45, table), 76);
  });

  it('caps values above the top breakpoint', () => {
    assert.equal(subIndex(1000, table), 100);
  });

  it('returns null for missing or negative readings', () => {
    assert.equal(subIndex(null, table), null);
    assert.equal(subIndex(Number.NaN, table), null);
    assert.equal(subIndex(-3, table), null);
  });
});

describe('computeIndex', () => {
  it('reports the worst pollutant as dominant (NAQI)', () => {
    const index = computeIndex({ pm25: 95, pm10: 120, no2: 30 }, STANDARDS.NAQI);
    assert.ok(index);
    assert.equal(index.dominant, 'pm25');
    assert.equal(index.label, 'Poor');
    assert.equal(index.level, 3);
  });

  it('matches EPA 2024 PM2.5 breakpoints', () => {
    assert.equal(computeIndex({ pm25: 9 }, STANDARDS.US)?.value, 50);
    assert.equal(computeIndex({ pm25: 35.4 }, STANDARDS.US)?.value, 100);
    assert.equal(computeIndex({ pm25: 250 }, STANDARDS.US)?.label, 'Hazardous');
  });

  it('returns null when no pollutant is available', () => {
    assert.equal(computeIndex({ pm25: null }, STANDARDS.US), null);
  });

  it('rejects unknown standards', () => {
    assert.throws(() => computeIndex({ pm25: 10 }, 'eu'), RangeError);
    assert.throws(() => categorize(10, 'eu'), RangeError);
  });
});

describe('pm25Level and healthAdvice', () => {
  it('maps PM2.5 to a category level', () => {
    assert.equal(pm25Level(5, STANDARDS.US), 0);
    assert.equal(pm25Level(400, STANDARDS.NAQI), 5);
    assert.equal(pm25Level(null, STANDARDS.US), null);
  });

  it('adds sensitive-group advice only when asked and clamps the level', () => {
    assert.equal(healthAdvice(2).sensitive, null);
    assert.match(healthAdvice(9, { sensitive: true }).sensitive ?? '', /filtered room/);
  });
});
