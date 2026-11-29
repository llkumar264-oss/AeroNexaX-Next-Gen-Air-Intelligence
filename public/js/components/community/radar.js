import { COMPLAINT_CATEGORIES, bearingDeg } from '/shared/complaints.js';
import { fmt, replaceChildren, svg } from '../../dom.js';

const STATUS_LABELS = Object.freeze({ open: 'Open', in_review: 'In review', resolved: 'Resolved' });

/**
 * Render the SVG radar placing reports by bearing and distance from the selected place.
 * @param {Element | null} host
 * @param {any[]} items
 * @param {{ lat: number, lon: number }} center
 * @param {number} radiusKm
 * @returns {void}
 */
export function renderRadar(host, items, center, radiusKm) {
  const size = 320;
  const mid = size / 2;
  const outer = mid - 22;
  const rings = [1 / 3, 2 / 3, 1].map((share) =>
    svg(
      'g',
      {},
      svg('circle', { class: 'radar__ring', cx: mid, cy: mid, r: outer * share }),
      svg('text', { class: 'radar__label', x: mid + 4, y: mid - outer * share + 12 }, `${fmt(radiusKm * share)} km`),
    ),
  );
  const dots = items.map((item) => {
    const angle = ((bearingDeg(center, item) - 90) * Math.PI) / 180;
    const r = Math.min(item.distanceKm / radiusKm, 1) * outer;
    return svg(
      'circle',
      {
        class: `radar__dot lvl-${Math.min(item.severity, 5)} ${item.status === 'resolved' ? 'radar__dot--resolved' : ''}`,
        cx: mid + r * Math.cos(angle),
        cy: mid + r * Math.sin(angle),
        r: 5 + Math.min(item.confirmations, 6),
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
      svg('line', { class: 'radar__axis', x1: mid, y1: 14, x2: mid, y2: size - 14 }),
      svg('line', { class: 'radar__axis', x1: 14, y1: mid, x2: size - 14, y2: mid }),
      rings,
      svg('text', { class: 'radar__north', x: mid, y: 11 }, 'N'),
      svg('circle', { class: 'radar__sweep', cx: mid, cy: mid, r: outer }),
      dots,
      svg('circle', { class: 'radar__you', cx: mid, cy: mid, r: 6 }),
    ),
  );
}
