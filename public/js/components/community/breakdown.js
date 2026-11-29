import { $, el, replaceChildren } from '../../dom.js';

const DAY_SLICE_START = 8;

/**
 * Render category breakdown bars and the 7-day trend chart.
 * @param {{ byCategory: Array<{ label: string, count: number }>, last7Days: Array<{ date: string, count: number }> }} stats
 * @returns {void}
 */
export function renderBreakdown(stats) {
  const max = Math.max(1, ...stats.byCategory.map((c) => c.count));
  replaceChildren(
    $('#category-bars'),
    stats.byCategory.length
      ? stats.byCategory.map((category) => {
          const fill = el('span', { class: 'bars__fill' });
          fill.style.setProperty('--fill', String(category.count / max));
          return el(
            'li',
            {},
            el('span', { class: 'bars__label' }, category.label),
            el('span', { class: 'bars__track' }, fill),
            el('span', { class: 'bars__value' }, category.count),
          );
        })
      : el('li', { class: 'muted small' }, 'No reports in this area yet. Be the first to flag a source.'),
  );

  const peak = Math.max(1, ...stats.last7Days.map((day) => day.count));
  replaceChildren(
    $('#trend'),
    stats.last7Days.map((day) => {
      const bar = el('span', { class: 'trend__bar' });
      bar.style.setProperty('--fill', String(day.count / peak));
      return el(
        'li',
        { title: `${day.date}: ${day.count}` },
        bar,
        el('span', { class: 'trend__day' }, day.date.slice(DAY_SLICE_START)),
        el('span', { class: 'visually-hidden' }, `${day.date}: ${day.count} reports`),
      );
    }),
  );
}
