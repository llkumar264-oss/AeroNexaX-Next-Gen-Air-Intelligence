/**
 * Finds the cleanest and dirtiest stretches in an hourly PM2.5 forecast.
 * Winter smog follows a strong daily cycle: it builds after sunset under the
 * inversion layer and thins out in the early afternoon. Timing alone can cut
 * exposure a lot.
 */

import { HOURS_PER_DAY } from './constants.js';
import { round } from './math.js';

const HOUR_MS = 3_600_000;
const CLOCK_SLICE_START = 11;
const CLOCK_SLICE_END = 16;
const DATE_SLICE_END = 10;
const MIN_FULL_DAY_HOURS = 12;

/**
 * @typedef {{ time: string, epoch: number, pm25: number|null }} HourlyPoint
 *   `time` is the local wall-clock ISO string ("2026-11-26T14:00"),
 *   `epoch` the matching UTC timestamp in ms.
 * @typedef {{ start: string, end: string, startEpoch: number, endEpoch: number, meanPm25: number }} Window
 */

/**
 * Upcoming hours with usable data, starting from the current hour.
 * @param {HourlyPoint[]} hourly
 * @param {{ now?: number, horizonHours?: number }} [options]
 * @returns {HourlyPoint[]}
 */
export function upcomingHours(hourly, { now = Date.now(), horizonHours = HOURS_PER_DAY } = {}) {
  const from = now - HOUR_MS;
  return hourly.filter((point) => point.epoch > from && Number.isFinite(point.pm25)).slice(0, horizonHours);
}

const localClock = (/** @type {string} */ isoLocal) => isoLocal.slice(CLOCK_SLICE_START, CLOCK_SLICE_END);

/** @param {HourlyPoint[]} points */
function toWindow(points) {
  const mean = points.reduce((sum, point) => sum + /** @type {number} */ (point.pm25), 0) / points.length;
  const last = /** @type {HourlyPoint} */ (points.at(-1));
  const endEpoch = last.epoch + HOUR_MS;
  const endHour = new Date(Date.parse(`${last.time}:00Z`) + HOUR_MS)
    .toISOString()
    .slice(CLOCK_SLICE_START, CLOCK_SLICE_END);
  return {
    start: localClock(points[0].time),
    end: endHour,
    startEpoch: points[0].epoch,
    endEpoch,
    meanPm25: round(mean, 1),
  };
}

/**
 * Slide a fixed-width window across the forecast and keep the best and worst.
 * O(n) with a running sum.
 * @param {HourlyPoint[]} hourly
 * @param {{ now?: number, horizonHours?: number, windowHours?: number }} [options]
 * @returns {{ best: Window, worst: Window, mean: number } | null}
 */
export function findAirWindows(hourly, { now, horizonHours = HOURS_PER_DAY, windowHours = 2 } = {}) {
  const points = upcomingHours(hourly, { now, horizonHours });
  if (points.length < windowHours) return null;

  let runningSum = 0;
  let best = { sum: Infinity, index: 0 };
  let worst = { sum: -Infinity, index: 0 };

  points.forEach((point, index) => {
    runningSum += /** @type {number} */ (point.pm25);
    if (index >= windowHours) runningSum -= /** @type {number} */ (points[index - windowHours].pm25);
    if (index < windowHours - 1) return;

    const startIndex = index - windowHours + 1;
    if (runningSum < best.sum) best = { sum: runningSum, index: startIndex };
    if (runningSum > worst.sum) worst = { sum: runningSum, index: startIndex };
  });

  const total = points.reduce((sum, point) => sum + /** @type {number} */ (point.pm25), 0);
  return {
    best: toWindow(points.slice(best.index, best.index + windowHours)),
    worst: toWindow(points.slice(worst.index, worst.index + windowHours)),
    mean: round(total / points.length, 1),
  };
}

/**
 * Per-day summary of the forecast (by local calendar date), so families can
 * pick the best day for outdoor plans.
 * @param {HourlyPoint[]} hourly
 * @returns {{ date: string, meanPm25: number, maxPm25: number, cleanestHour: string, isBest: boolean }[]}
 */
export function dailyOutlook(hourly) {
  /** @type {Map<string, HourlyPoint[]>} */
  const days = new Map();
  for (const point of hourly) {
    if (!Number.isFinite(point.pm25)) continue;
    const date = point.time.slice(0, DATE_SLICE_END);
    if (!days.has(date)) days.set(date, []);
    /** @type {HourlyPoint[]} */ (days.get(date)).push(point);
  }

  const summaries = [...days.entries()]
    .filter(([, points]) => points.length >= MIN_FULL_DAY_HOURS)
    .map(([date, points]) => {
      const cleanest = points.reduce((a, b) =>
        /** @type {number} */ (b.pm25) < /** @type {number} */ (a.pm25) ? b : a,
      );
      const mean = points.reduce((sum, p) => sum + /** @type {number} */ (p.pm25), 0) / points.length;
      return {
        date,
        meanPm25: round(mean, 1),
        maxPm25: round(Math.max(...points.map((p) => /** @type {number} */ (p.pm25)))),
        cleanestHour: localClock(cleanest.time),
        isBest: false,
      };
    });

  if (summaries.length) {
    const best = summaries.reduce((a, b) => (b.meanPm25 < a.meanPm25 ? b : a));
    best.isBest = true;
  }
  return summaries;
}
