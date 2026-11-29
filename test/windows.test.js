import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findAirWindows, upcomingHours } from '../src/domain/windows.js';
import { normalizeConditions } from '../src/services/airQuality.js';
import { FIXTURE_START_EPOCH, openMeteoPayload } from './helpers/fixtures.js';

const { hourly } = normalizeConditions(openMeteoPayload());
const nineAm = FIXTURE_START_EPOCH + 9 * 3_600_000;

describe('findAirWindows', () => {
  it('finds the afternoon dip and the night peak', () => {
    const windows = findAirWindows(hourly, { now: nineAm });
    assert.ok(windows);
    assert.equal(windows.best.start, '13:00');
    assert.equal(windows.best.end, '15:00');
    assert.equal(windows.worst.start, '01:00');
    assert.ok(windows.best.meanPm25 < windows.mean && windows.mean < windows.worst.meanPm25);
  });

  it('ignores hours that have already passed', () => {
    assert.equal(upcomingHours(hourly, { now: nineAm })[0].time, '2026-11-26T09:00');
  });

  it('returns null when there is not enough data', () => {
    assert.equal(findAirWindows(hourly.slice(0, 1), { now: FIXTURE_START_EPOCH }), null);
  });

  it('skips missing readings', () => {
    const gappy = hourly.map((/** @type {any} */ point, /** @type {number} */ index) =>
      index % 2 ? { ...point, pm25: null } : point,
    );
    assert.ok(upcomingHours(gappy, { now: FIXTURE_START_EPOCH }).every((point) => Number.isFinite(point.pm25)));
  });
});
