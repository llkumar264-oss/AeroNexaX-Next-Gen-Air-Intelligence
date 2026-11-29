import { COMPLAINT_CATEGORIES } from '/shared/complaints.js';
import { api } from '../../api.js';
import { el, fmt } from '../../dom.js';
import { copyText, shareText, toast } from '../../share.js';
import { moderatorForm, moderatorToken, STATUS_LABELS } from './moderation.js';

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const TWO_DAYS_HOURS = 48;
const MAX_SEVERITY_PIPS = 5;

function timeAgo(/** @type {string} */ iso) {
  const minutes = Math.round((Date.parse(iso) - Date.now()) / MS_PER_MINUTE);
  if (Math.abs(minutes) < MINUTES_PER_HOUR) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / MINUTES_PER_HOUR);
  return Math.abs(hours) < TWO_DAYS_HOURS
    ? relative.format(hours, 'hour')
    : relative.format(Math.round(hours / HOURS_PER_DAY), 'day');
}

/**
 * Build the triage confirmation card after filing or confirming a report.
 * @param {{ outcome: 'created' | 'confirmed' | 'already-confirmed', item: any }} result
 * @returns {HTMLElement[]}
 */
export function triageCard({ outcome, item }) {
  const heading = {
    created: 'Report filed. Here is where it should go.',
    confirmed: 'Someone nearby already reported this. Your confirmation was added.',
    'already-confirmed': 'You have already confirmed this report.',
  }[outcome];
  const category = COMPLAINT_CATEGORIES[/** @type {keyof typeof COMPLAINT_CATEGORIES} */ (item.category)].label;
  return [
    el('p', { class: 'triage__title' }, heading),
    el(
      'dl',
      { class: 'triage__facts' },
      el('div', {}, el('dt', {}, 'Type'), el('dd', {}, category)),
      el('div', {}, el('dt', {}, 'Severity'), el('dd', {}, `${item.severity} / 5`)),
      el('div', {}, el('dt', {}, 'Send to'), el('dd', {}, item.authority)),
      el('div', {}, el('dt', {}, 'Neighbours confirming'), el('dd', {}, item.confirmations)),
    ),
    el('p', { class: 'muted small' }, item.triageSource === 'gemini' ? 'Triaged by Gemini' : 'Triaged by rules'),
    el(
      'label',
      { class: 'field' },
      el('span', {}, 'Ready-to-send complaint letter'),
      el('textarea', { class: 'triage__letter', rows: '8', readonly: true }, item.letter),
    ),
    el(
      'div',
      { class: 'triage__actions' },
      el(
        'button',
        {
          type: 'button',
          class: 'btn',
          onclick: () => copyText(item.letter, 'Letter copied. Paste it into an email or the authority’s portal.'),
        },
        'Copy letter',
      ),
      el(
        'button',
        {
          type: 'button',
          class: 'btn btn--ghost',
          onclick: () =>
            shareText(
              'Air pollution report',
              `${item.summary}\nNear ${item.placeName}. Please confirm on Urban Air if you see it too.`,
            ),
        },
        'Ask neighbours to confirm',
      ),
    ),
  ];
}

/**
 * Render a single community report list item.
 * @param {any} item
 * @param {{ moderation: boolean, onReload: () => void }} options
 * @returns {HTMLElement}
 */
export function reportItem(item, { moderation, onReload }) {
  const confirm = el(
    'button',
    {
      type: 'button',
      class: 'btn btn--small',
      'aria-label': `I see this too. ${item.confirmations} confirmations so far.`,
      onclick: async () => {
        try {
          const result = await api.confirmReport(item.id);
          toast(result.added ? 'Thanks. Your confirmation was added.' : 'You have already confirmed this one.');
          onReload();
        } catch (error) {
          toast(error instanceof Error ? error.message : 'Confirmation failed.');
        }
      },
    },
    `I see this too · ${item.confirmations}`,
  );

  const moderatorControls = moderation && moderatorToken() ? moderatorForm(item, onReload) : null;
  const category = COMPLAINT_CATEGORIES[/** @type {keyof typeof COMPLAINT_CATEGORIES} */ (item.category)].label;
  const statusLabel = STATUS_LABELS[/** @type {keyof typeof STATUS_LABELS} */ (item.status)];

  return el(
    'li',
    { class: `report report--${item.status}` },
    el(
      'div',
      { class: 'report__head' },
      el('span', { class: 'tag' }, category),
      el('span', { class: `status status--${item.status}` }, statusLabel),
      el(
        'span',
        { class: 'severity', role: 'img', 'aria-label': `Severity ${item.severity} of 5` },
        Array.from({ length: MAX_SEVERITY_PIPS }, (_, i) =>
          el('i', { class: i < item.severity ? `on lvl-bg-${item.severity}` : '' }),
        ),
      ),
    ),
    el('p', { class: 'report__summary' }, item.summary),
    el(
      'p',
      { class: 'report__meta muted small' },
      `${fmt(item.distanceKm)} km away · ${timeAgo(item.createdAt)} · ${item.authority}`,
    ),
    item.statusNote ? el('p', { class: 'report__note' }, `Update: ${item.statusNote}`) : null,
    el(
      'div',
      { class: 'report__actions' },
      item.status === 'resolved' ? null : confirm,
      el(
        'details',
        { class: 'report__letter' },
        el('summary', {}, 'Complaint letter'),
        el('pre', {}, item.letter),
        el('button', { type: 'button', class: 'btn btn--small', onclick: () => copyText(item.letter) }, 'Copy'),
      ),
    ),
    moderatorControls,
  );
}
