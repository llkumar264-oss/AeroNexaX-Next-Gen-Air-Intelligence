import { COMPLAINT_CATEGORIES, bearingDeg } from '/shared/complaints.js';
import { $, el, fmt, replaceChildren, svg } from '../../dom.js';

const STATUS_LABELS = Object.freeze({ open: 'Open', in_review: 'In review', resolved: 'Resolved' });
const RADAR = Object.freeze({
  size: 320,
  margin: 22,
  ringCount: 3,
  ringLabelDx: 4,
  ringLabelDy: 12,
  northOffsetDeg: 90,
  halfCircleDeg: 180,
  maxSeverity: 5,
  baseDotRadius: 5,
  maxConfirmationsRadius: 6,
  axisInset: 14,
  northY: 11,
  youRadius: 6,
});

/**
 * Render the SVG radar placing reports by bearing and distance from the selected place.
 * @param {Element | null} host
 * @param {any[]} items
 * @param {{ lat: number, lon: number }} center
 * @param {number} radiusKm
 * @returns {void}
 */
export function renderRadar(host, items, center, radiusKm) {
  const { size, margin, ringCount } = RADAR;
  const mid = size / 2;
  const outer = mid - margin;
  const rings = Array.from({ length: ringCount }, (_, i) => (i + 1) / ringCount).map((share) =>
    svg(
      'g',
      {},
      svg('circle', { class: 'radar__ring', cx: mid, cy: mid, r: outer * share }),
      svg(
        'text',
        { class: 'radar__label', x: mid + RADAR.ringLabelDx, y: mid - outer * share + RADAR.ringLabelDy },
        `${fmt(radiusKm * share)} km`,
      ),
    ),
  );
  const dots = items.map((item) => {
    const angle = ((bearingDeg(center, item) - RADAR.northOffsetDeg) * Math.PI) / RADAR.halfCircleDeg;
    const r = Math.min(item.distanceKm / radiusKm, 1) * outer;
    return svg(
      'circle',
      {
        class: `radar__dot lvl-${Math.min(item.severity, RADAR.maxSeverity)} ${item.status === 'resolved' ? 'radar__dot--resolved' : ''}`,
        cx: mid + r * Math.cos(angle),
        cy: mid + r * Math.sin(angle),
        r: RADAR.baseDotRadius + Math.min(item.confirmations, RADAR.maxConfirmationsRadius),
      },
      svg(
        'title',
        {},
        `${COMPLAINT_CATEGORIES[/** @type {keyof typeof COMPLAINT_CATEGORIES} */ (item.category)].label}, ${fmt(item.distanceKm)} km, ${STATUS_LABELS[/** @type {keyof typeof STATUS_LABELS} */ (item.status)]}`,
      ),
    );
  });
  replaceChildren(
    host,
    svg(
      'svg',
      {
        viewBox: `0 0 ${size} ${size}`,
        role: 'img',
        'aria-label': `${items.length} reports within ${radiusKm} km. Details are listed below.`,
      },
      svg('line', { class: 'radar__axis', x1: mid, y1: RADAR.axisInset, x2: mid, y2: size - RADAR.axisInset }),
      svg('line', { class: 'radar__axis', x1: RADAR.axisInset, y1: mid, x2: size - RADAR.axisInset, y2: mid }),
      rings,
      svg('text', { class: 'radar__north', x: mid, y: RADAR.northY }, 'N'),
      svg('circle', { class: 'radar__sweep', cx: mid, cy: mid, r: outer }),
      dots,
      svg('circle', { class: 'radar__you', cx: mid, cy: mid, r: RADAR.youRadius }),
    ),
  );
  renderRadarTable(items);
}

/** @param {any[]} items */
function renderRadarTable(items) {
  const host = $('#radar-table');
  if (!host) return;
  if (!items.length) {
    replaceChildren(host, el('p', {}, 'No nearby community reports in this radius.'));
    return;
  }
  const rows = items.map((item) => {
    const cat = COMPLAINT_CATEGORIES[/** @type {keyof typeof COMPLAINT_CATEGORIES} */ (item.category)].label;
    const status = STATUS_LABELS[/** @type {keyof typeof STATUS_LABELS} */ (item.status)];
    return el(
      'tr',
      {},
      el('td', {}, cat),
      el('td', {}, `${fmt(item.distanceKm)} km`),
      el('td', {}, status),
      el('td', {}, String(item.severity)),
    );
  });
  replaceChildren(
    host,
    el(
      'table',
      {},
      el('caption', {}, 'Nearby community reports'),
      el(
        'thead',
        {},
        el(
          'tr',
          {},
          el('th', {}, 'Category'),
          el('th', {}, 'Distance'),
          el('th', {}, 'Status'),
          el('th', {}, 'Severity'),
        ),
      ),
      el('tbody', {}, rows),
    ),
  );
}
