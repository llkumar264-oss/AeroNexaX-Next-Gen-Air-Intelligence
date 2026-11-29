/**
 * Outdoor-activity planner: when should we go out, and is it worth it?
 * Combines the forecast with breathing rates, because a 30-minute run at
 * 150 µg/m³ delivers more particles than an hour's stroll at 100.
 */

import { pm25Level, STANDARDS } from './aqi.js';
import { BREATHING_RATE, N95_REAL_WORLD_FACTOR } from './exposure.js';
import { round } from './math.js';
import { findAirWindows, upcomingHours } from './windows.js';

export const ACTIVITIES = Object.freeze({
  walk: { label: 'Walk', effort: 'light', maskFriendly: true },
  run: { label: 'Run or workout', effort: 'vigorous', maskFriendly: false },
  cycle: { label: 'Cycling', effort: 'moderate', maskFriendly: false },
  kids_play: { label: 'Children’s outdoor play', effort: 'moderate', maskFriendly: false },
  school_run: { label: 'School drop-off / errands', effort: 'light', maskFriendly: true },
  outdoor_event: { label: 'Outdoor event or gathering', effort: 'light', maskFriendly: true },
});

/** Verdicts, on the health-based US scale of the window's mean PM2.5. */
const VERDICTS = Object.freeze([
  { id: 'go', label: 'Go ahead', note: 'Air is acceptable during this window.' },
  { id: 'go', label: 'Go ahead', note: 'Fine for most people. Unusually sensitive people should keep it short.' },
  { id: 'caution', label: 'Go, with care', note: 'Keep it shorter and easier. Sensitive members should stay in.' },
  {
    id: 'mask',
    label: 'Only with an N95',
    note: 'Unhealthy air. Keep it brief and wear a sealed N95, or move it indoors.',
  },
  { id: 'indoors', label: 'Move it indoors', note: 'Very unhealthy even at the best time. Do this indoors today.' },
  { id: 'indoors', label: 'Move it indoors', note: 'Hazardous air. Avoid outdoor exertion entirely.' },
]);

const MINUTES_PER_HOUR = 60;
const CLOCK_SLICE_START = 11;
const CLOCK_SLICE_END = 16;

/**
 * @param {object} input
 * @param {{ time: string, epoch: number, pm25: number | null }[]} input.hourly
 * @param {keyof typeof ACTIVITIES} input.activity
 * @param {number} input.durationMin
 * @param {number} [input.now]
 */
export function planActivity({ hourly, activity, durationMin, now = Date.now() }) {
  const spec = ACTIVITIES[activity];
  if (!spec) throw new RangeError(`Unknown activity: ${String(activity)}`);

  const windowHours = Math.max(1, Math.ceil(durationMin / MINUTES_PER_HOUR));
  const windows = findAirWindows(hourly, { now, windowHours });
  if (!windows) return null;

  const [current] = upcomingHours(hourly, { now });
  const rate = BREATHING_RATE[/** @type {keyof typeof BREATHING_RATE} */ (spec.effort)];
  const hours = durationMin / MINUTES_PER_HOUR;
  const doseAt = (/** @type {number} */ pm25) => round(pm25 * rate * hours);

  const level = pm25Level(windows.best.meanPm25, STANDARDS.US) ?? 0;
  const verdict = VERDICTS[level];

  const suitability = upcomingHours(hourly, { now }).map((point) => ({
    time: point.time.slice(CLOCK_SLICE_START, CLOCK_SLICE_END),
    pm25: round(/** @type {number} */ (point.pm25)),
    level: pm25Level(/** @type {number} */ (point.pm25), STANDARDS.US),
  }));

  const currentPm25 = /** @type {number} */ (current.pm25);

  return {
    activity: { id: activity, ...spec },
    durationMin,
    best: windows.best,
    worst: windows.worst,
    verdict: { ...verdict, level },
    dose: {
      bestUg: doseAt(windows.best.meanPm25),
      nowUg: doseAt(currentPm25),
      worstUg: doseAt(windows.worst.meanPm25),
      bestWithMaskUg: spec.maskFriendly ? doseAt(windows.best.meanPm25 * N95_REAL_WORLD_FACTOR) : null,
    },
    savingVsNowPct: currentPm25 > 0 ? round((1 - windows.best.meanPm25 / currentPm25) * 100) : 0,
    suitability,
  };
}
