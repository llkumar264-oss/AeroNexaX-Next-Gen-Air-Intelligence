import { $, el, fmt, replaceChildren } from '../../dom.js';

export const SEGMENT_LABELS = Object.freeze({
  sleep: 'Sleep',
  home: 'Home',
  commute: 'Commute',
  exercise: 'Exercise',
  errands: 'Outside',
});

/**
 * Render impact pills for a single plan action.
 * @param {{ exposureReductionPct: number | null, cigarettesAvoidedPerWeek: number | null, co2KgPerWeek: number | null } | null} impact
 * @returns {HTMLElement[]}
 */
export function impactPills(impact) {
  if (!impact) return [el('span', { class: 'pill pill--soft' }, 'Good habit')];
  const { exposureReductionPct: pct, cigarettesAvoidedPerWeek: cigs, co2KgPerWeek: co2 } = impact;
  const specs = [
    [pct !== null && pct > 0, 'pill pill--good', `−${fmt(pct)}% exposure`],
    [cigs !== null && cigs > 0, 'pill', `${fmt(cigs)} fewer cigarettes / week`],
    [co2 !== null && co2 > 0, 'pill pill--earth', `−${fmt(co2)} kg CO₂ / week`],
  ];
  const pills = specs.filter(([show]) => show).map(([, cls, label]) => el('span', { class: cls }, label));
  if (pct !== null && pct <= 0 && co2 !== null && co2 > 0) {
    pills.push(
      el(
        'span',
        { class: 'pill pill--warn', title: 'Helps the city’s air, but not your own exposure' },
        'Trade-off: no exposure gain for you',
      ),
    );
  }
  return pills.length ? pills : [el('span', { class: 'pill pill--soft' }, 'Small effect today')];
}

/**
 * Render stacked daily dose comparison bars (baseline vs. with plan).
 * @param {Element | null} host
 * @param {any} baseline
 * @param {any} improved
 * @returns {void}
 */
export function renderDoseBars(host, baseline, improved) {
  const scale = baseline.totalUg || 1;
  const bar = (/** @type {string} */ label, /** @type {any} */ dose) =>
    el(
      'div',
      { class: 'dose' },
      el('span', { class: 'dose__label' }, label),
      el(
        'span',
        { class: 'dose__track', role: 'img', 'aria-label': `${label}: ${fmt(dose.totalUg)} micrograms per day` },
        dose.segments.map((/** @type {any} */ segment) => {
          const part = el('span', {
            class: `dose__seg dose__seg--${segment.id}`,
            title: `${segment.label}: ${fmt(segment.doseUg)} µg`,
          });
          part.style.setProperty('--share', String(segment.doseUg / scale));
          return part;
        }),
      ),
      el('span', { class: 'dose__value' }, `${fmt(dose.totalUg)} µg`),
    );
  const legend = el(
    'ul',
    { class: 'dose__legend', 'aria-hidden': 'true' },
    Object.entries(SEGMENT_LABELS).map(([id, label]) => el('li', {}, el('i', { class: `dose__seg--${id}` }), label)),
  );
  replaceChildren(host, bar('Today', baseline), bar('With plan', improved), legend);
  renderDoseTable(baseline, improved);
}

/**
 * @param {any} baseline
 * @param {any} improved
 */
function renderDoseTable(baseline, improved) {
  const host = $('#dose-table');
  if (!host) return;
  const afterMap = new Map(improved.segments.map((/** @type {any} */ s) => [s.id, s.doseUg]));
  const rows = baseline.segments.map((/** @type {any} */ s) =>
    el(
      'tr',
      {},
      el('td', {}, s.label),
      el('td', {}, `${fmt(s.doseUg)} µg`),
      el('td', {}, `${fmt(afterMap.get(s.id) ?? 0)} µg`),
    ),
  );
  replaceChildren(
    host,
    el(
      'table',
      {},
      el('caption', {}, 'Daily PM2.5 dose breakdown'),
      el('thead', {}, el('tr', {}, el('th', {}, 'Activity'), el('th', {}, 'Today'), el('th', {}, 'With plan'))),
      el('tbody', {}, rows),
    ),
  );
}

/**
 * Render the day's time-anchored clean-air timeline.
 * @param {Element | null} list
 * @param {Array<{ time: string, kind: string, title: string, detail: string }>} schedule
 * @returns {void}
 */
export function renderTimeline(list, schedule) {
  replaceChildren(
    list,
    schedule.map((item) =>
      el(
        'li',
        { class: `timeline__item timeline__item--${item.kind}` },
        el('time', {}, item.time),
        el('div', {}, el('strong', {}, item.title), el('p', {}, item.detail)),
      ),
    ),
  );
}

/**
 * Update the Gemini / Calculated source badge.
 * @param {HTMLElement | null} badge
 * @param {string} source
 * @returns {void}
 */
export function setSourceBadge(badge, source) {
  if (!badge) return;
  badge.textContent = source === 'gemini' ? 'Explained by Gemini' : 'Calculated';
  badge.dataset.source = source;
}

const TOP_BRIEF_ACTIONS = 3;

/**
 * Compact version of the plan for the overview dashboard.
 * @param {any} plan
 * @returns {void}
 */
export function renderBrief(plan) {
  const { narrative, totals, improved, baseline } = plan;
  setSourceBadge(/** @type {HTMLElement | null} */ ($('#brief-source')), narrative.source);
  const top = plan.actions
    .filter((/** @type {any} */ action) => (action.impact?.exposureReductionPct ?? 0) > 0)
    .slice(0, TOP_BRIEF_ACTIONS);
  replaceChildren(
    $('#brief'),
    el('p', { class: 'brief__headline' }, narrative.headline),
    el('p', { class: 'brief__summary' }, narrative.summary),
    el(
      'div',
      { class: 'brief__impact' },
      el(
        'span',
        {},
        el('strong', {}, fmt(baseline.cigarettesPerDay)),
        ' → ',
        el('strong', { class: 'good' }, fmt(improved.cigarettesPerDay)),
        ' cigarettes / day',
      ),
      el('span', { class: 'pill pill--good' }, `−${fmt(totals.exposureReductionPct)}% exposure`),
    ),
    top.length
      ? el(
          'ol',
          { class: 'brief__actions' },
          top.map((/** @type {any} */ action) =>
            el(
              'li',
              {},
              el('span', {}, action.title),
              el('span', { class: 'pill' }, `−${fmt(action.impact.exposureReductionPct)}%`),
            ),
          ),
        )
      : null,
    narrative.caution ? el('p', { class: 'callout callout--small' }, narrative.caution) : null,
  );
}
