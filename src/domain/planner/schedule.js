import { pm25Level, STANDARDS } from '../aqi.js';
import { UNHEALTHY_LEVEL } from './actions.js';

/**
 * @param {any} windows
 * @param {number} exerciseMinutes
 * @param {number} level
 */
function windowItems(windows, exerciseMinutes, level) {
  const bestLevel = pm25Level(windows.best.meanPm25, STANDARDS.US) ?? 0;
  const items = [
    bestLevel < UNHEALTHY_LEVEL
      ? {
          time: windows.best.start,
          kind: 'ventilate',
          title: 'Air out the house',
          detail: `Cleanest hours (${windows.best.start}–${windows.best.end}, ~${windows.best.meanPm25} µg/m³). Open windows wide for 10–15 minutes.`,
        }
      : {
          time: windows.best.start,
          kind: 'ventilate',
          title: 'Keep windows shut today',
          detail: 'Even the cleanest hour is unhealthy. Rely on filtration and keep air exchange to a minimum.',
        },
    {
      time: windows.worst.start,
      kind: 'protect',
      title: 'Smog peak: seal up',
      detail: `Worst stretch (${windows.worst.start}–${windows.worst.end}, ~${windows.worst.meanPm25} µg/m³). Windows shut, filter on high, no frying or incense.`,
    },
  ];
  if (exerciseMinutes > 0) {
    items.push(
      level >= UNHEALTHY_LEVEL
        ? {
            time: windows.best.start,
            kind: 'activity',
            title: 'Indoor workout',
            detail: 'Yoga, a home circuit or stairs indoors. Hard breathing outside today would multiply your dose.',
          }
        : {
            time: windows.best.start,
            kind: 'activity',
            title: 'Outdoor exercise',
            detail: `Go during the clean window, away from main roads. About ${exerciseMinutes} minutes.`,
          },
    );
  }
  return items;
}

/**
 * Build the day's time-anchored clean-air schedule.
 * @param {{ air: any, profile: import('../../types.js').Profile, improved: any }} params
 * @returns {Array<{ time: string, kind: string, title: string, detail: string }>}
 */
export function buildSchedule({ air, profile, improved }) {
  const { windows, level } = air;
  const items = windows ? windowItems(windows, profile.lifestyle.exerciseMinutes, level) : [];
  if (improved.maskOutdoors && /** @type {string} */ (profile.commute.mode) !== 'wfh') {
    items.push({
      time: '08:30',
      kind: 'commute',
      title: 'Commute with an N95',
      detail: 'Put it on before you step out, and check that it seals.',
    });
  }
  if (improved.cadr > 0) {
    items.push({
      time: '22:00',
      kind: 'sleep',
      title: 'Filtered bedroom',
      detail: 'Close the bedroom door and run the filter on high overnight. Sleep is where you spend the most hours.',
    });
  }
  return items.sort((a, b) => a.time.localeCompare(b.time));
}
