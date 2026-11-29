import { planActivity } from '/shared/activity.js';
import { $, bindRangeOutputs, el, fmt, replaceChildren } from '../dom.js';
import { downloadCalendarEvent } from '../share.js';

/** @type {Record<string, string>} */
const VERDICT_CLASS = Object.freeze({ go: 'good', caution: 'warn', mask: 'warn', indoors: 'bad' });

/**
 * @param {string} label
 * @param {number} value
 * @param {number} max
 * @param {string} modifier
 */
function doseRow(label, value, max, modifier) {
  const fill = el('span', { class: `dose-row__fill dose-row__fill--${modifier}` });
  fill.style.setProperty('--fill', String(value / max));
  return el(
    'div',
    { class: 'dose-row' },
    el('span', {}, label),
    el('span', { class: 'dose-row__track' }, fill),
    el('span', { class: 'dose-row__value' }, `${fmt(value)} µg`),
  );
}

/**
 * @param {HTMLElement | null} result
 * @param {HTMLElement | null} strip
 * @param {any} plan
 */
function renderPlanResult(result, strip, plan) {
  const { dose, verdict, best, activity } = plan;
  const max = Math.max(dose.worstUg, 1);
  replaceChildren(
    result,
    el('p', { class: `verdict verdict--${VERDICT_CLASS[verdict.id]}` }, verdict.label),
    el(
      'p',
      { class: 'activity__when' },
      'Best start: ',
      el('strong', {}, best.start),
      el('span', { class: 'muted' }, ` until ${best.end} · ~${fmt(best.meanPm25)} µg/m³`),
    ),
    el('p', { class: 'muted' }, verdict.note),
    el(
      'div',
      { class: 'dose-rows', role: 'group', 'aria-label': `PM2.5 inhaled during ${activity.label.toLowerCase()}` },
      doseRow('Best time', dose.bestUg, max, 'best'),
      dose.bestWithMaskUg !== null ? doseRow('Best + N95', dose.bestWithMaskUg, max, 'mask') : null,
      doseRow('Right now', dose.nowUg, max, 'now'),
      doseRow('Worst time', dose.worstUg, max, 'worst'),
    ),
    plan.savingVsNowPct > 0
      ? el(
          'p',
          { class: 'activity__saving' },
          `Waiting for the best window cuts what you inhale by ${plan.savingVsNowPct}% compared with going now.`,
        )
      : el('p', { class: 'activity__saving' }, 'Now is already about as good as it gets today.'),
    el(
      'button',
      {
        type: 'button',
        class: 'btn btn--ghost',
        onclick: () =>
          downloadCalendarEvent({
            title: `${activity.label}: cleanest air`,
            description: `Best window for ${activity.label.toLowerCase()} (${best.start}–${best.end}). ${verdict.label}.`,
            startEpoch: best.startEpoch,
            endEpoch: best.endEpoch,
          }),
      },
      'Add to calendar',
    ),
  );

  renderActivityStrip(strip, plan.suitability);
  renderActivityTable(plan.suitability);
}

/**
 * @param {HTMLElement | null} strip
 * @param {any[]} suitability
 */
function renderActivityStrip(strip, suitability) {
  replaceChildren(
    strip,
    suitability.map((hour) =>
      el(
        'li',
        { class: `strip__cell lvl-bg-${hour.level}`, title: `${hour.time}: ${hour.pm25} µg/m³` },
        el('span', {}, hour.time.slice(0, 2)),
        el(
          'span',
          { class: 'visually-hidden' },
          `${hour.time}, ${hour.category ?? `level ${hour.level}`}, PM2.5 ${hour.pm25} µg/m³`,
        ),
      ),
    ),
  );
}

/** @param {any[]} suitability */
function renderActivityTable(suitability) {
  const host = $('#activity-table');
  if (!host) return;
  const rows = suitability.map((hour) =>
    el(
      'tr',
      {},
      el('td', {}, hour.time),
      el('td', {}, `${hour.pm25} µg/m³`),
      el('td', {}, hour.category ?? `Level ${hour.level}`),
    ),
  );
  replaceChildren(
    host,
    el(
      'table',
      {},
      el('caption', {}, '24-hour outdoor activity suitability'),
      el('thead', {}, el('tr', {}, el('th', {}, 'Hour'), el('th', {}, 'PM2.5'), el('th', {}, 'Air quality'))),
      el('tbody', {}, rows),
    ),
  );
}

/**
 * "Go outside?" planner: best start time, verdict and inhaled-dose comparison
 * for a chosen activity. Runs entirely in the browser on shared domain code.
 * @param {HTMLFormElement} form
 * @returns {{ update: (nextHourly: any[]) => void }}
 */
export function initActivityPlanner(form) {
  /** @type {any[]} */
  let hourly = [];
  bindRangeOutputs(form);

  function render() {
    const result = $('#activity-result');
    const strip = $('#activity-strip');
    if (!hourly.length) return;

    const activityField = /** @type {RadioNodeList} */ (form.elements.namedItem('activity'));
    const durationField = /** @type {HTMLInputElement} */ (form.elements.namedItem('duration'));
    const plan = planActivity({
      hourly,
      activity: /** @type {any} */ (activityField.value),
      durationMin: durationField.valueAsNumber,
      // The server already trimmed the forecast to start at the current hour.
      now: hourly[0].epoch,
    });
    if (!plan) {
      replaceChildren(result, el('p', { class: 'empty' }, 'Not enough forecast data for this place.'));
      return;
    }
    renderPlanResult(result, strip, plan);
  }

  form.addEventListener('input', render);
  form.addEventListener('submit', (event) => event.preventDefault());

  return {
    update(nextHourly) {
      hourly = nextHourly;
      render();
    },
  };
}
