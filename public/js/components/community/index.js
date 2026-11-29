import { COMPLAINT_CATEGORIES } from '/shared/complaints.js';
import { api, formatApiError } from '../../api.js';
import { $, clearFieldError, el, replaceChildren, setFieldError } from '../../dom.js';
import { toast } from '../../share.js';
import { renderBreakdown } from './breakdown.js';
import { saveModeratorToken } from './moderation.js';
import { renderRadar } from './radar.js';
import { reportItem, triageCard } from './reportItem.js';

function populateCategories() {
  replaceChildren(
    $('#category-choices'),
    Object.entries(COMPLAINT_CATEGORIES).map(([id, { label }], index) =>
      el(
        'label',
        { class: 'choice' },
        el('input', { type: 'radio', name: 'category', value: id, checked: index === 0 }),
        el('span', {}, label),
      ),
    ),
  );
  for (const [id, { label }] of Object.entries(COMPLAINT_CATEGORIES)) {
    $('#category-filter')?.append(el('option', { value: id }, label));
  }
}

/**
 * @param {HTMLFormElement} form
 * @param {HTMLTextAreaElement} description
 * @param {{ getPlace: () => import('../../../../src/types.js').LocationPoint | null, getLanguage: () => string, onSubmitted: () => void }} options
 */
function bindReportForm(form, description, { getPlace, getLanguage, onSubmitted }) {
  const descError = $('#report-desc-error');
  description.addEventListener('input', () => {
    clearFieldError(description, descError);
    const count = $('#desc-count');
    if (count) count.textContent = `${description.value.length} / 600`;
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = /** @type {HTMLElement} */ ($('#report-message'));
    const place = getPlace();
    if (!place) {
      message.textContent = 'Choose a location first.';
      return;
    }
    if (!description.checkValidity()) {
      setFieldError(
        description,
        descError,
        description.validationMessage || 'Please describe what you see (10–600 characters).',
      );
      description.focus();
      return;
    }
    if (!form.reportValidity()) return;
    const button = /** @type {HTMLButtonElement} */ ($('#report-btn'));
    button.disabled = true;
    button.textContent = 'Triaging with AI…';
    message.textContent = '';
    try {
      const severity = /** @type {HTMLInputElement} */ (form.elements.namedItem('severity')).value;
      const category = /** @type {RadioNodeList} */ (form.elements.namedItem('category')).value;
      const result = await api.report({
        location: place,
        category,
        description: description.value.trim(),
        language: getLanguage(),
        ...(severity ? { severity: Number(severity) } : {}),
      });
      const triage = /** @type {HTMLElement} */ ($('#triage'));
      replaceChildren(triage, triageCard(result));
      triage.hidden = false;
      description.value = '';
      /** @type {HTMLElement} */ ($('#desc-count')).textContent = '0 / 600';
      onSubmitted();
    } catch (error) {
      message.textContent = formatApiError(error);
    } finally {
      button.disabled = false;
      button.textContent = 'Submit report';
    }
  });
}

/**
 * @param {any} stats
 * @param {string} placeName
 */
function updateCommunityStats(stats, placeName) {
  /** @type {HTMLElement} */ ($('#c-total')).textContent = String(stats.total);
  /** @type {HTMLElement} */ ($('#c-open')).textContent = String(stats.byStatus.open + stats.byStatus.in_review);
  /** @type {HTMLElement} */ ($('#c-resolved')).textContent = `${stats.byStatus.resolved} (${stats.resolvedShare}%)`;
  /** @type {HTMLElement} */ ($('#c-confirmations')).textContent = String(stats.confirmations);
  /** @type {HTMLElement} */ ($('#report-location')).textContent =
    `Reports are pinned to ${placeName}, to about 100 m.`;
}

/**
 * Community air-watch: report form with AI triage, dashboard (KPIs, radar,
 * breakdown, trend) and a moderated report list.
 * @param {{ getPlace: () => import('../../../../src/types.js').LocationPoint | null, getLanguage: () => string, onStats?: (stats: any, radiusKm: number) => void }} options
 * @returns {{ load: () => Promise<void>, enableModeration: () => void }}
 */
export function initCommunity({ getPlace, getLanguage, onStats }) {
  const form = /** @type {HTMLFormElement} */ ($('#report-form'));
  const description = /** @type {HTMLTextAreaElement} */ (form.elements.namedItem('description'));
  let moderation = false;
  populateCategories();

  async function load() {
    const place = getPlace();
    if (!place) return;
    const radiusKm = Number(/** @type {HTMLSelectElement} */ ($('#radius-select')).value);
    const status = /** @type {HTMLSelectElement} */ ($('#status-filter')).value;
    const category = /** @type {HTMLSelectElement} */ ($('#category-filter')).value;
    const reportsEl = /** @type {HTMLElement} */ ($('#reports'));
    reportsEl.setAttribute('aria-busy', 'true');
    try {
      const { items, stats } = await api.complaints({ lat: place.lat, lon: place.lon, radiusKm, status, category });
      updateCommunityStats(stats, place.name ?? 'Your location');
      renderRadar($('#radar'), items, place, radiusKm);
      renderBreakdown(stats);
      replaceChildren(
        reportsEl,
        items.length
          ? items.map((/** @type {any} */ item) => reportItem(item, { moderation, onReload: load }))
          : el('li', { class: 'empty' }, 'No reports match. Spotted burning or dust? File the first one.'),
      );
      onStats?.(stats, radiusKm);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Could not load community reports.');
    } finally {
      reportsEl.setAttribute('aria-busy', 'false');
    }
  }

  bindReportForm(form, description, { getPlace, getLanguage, onSubmitted: load });
  for (const id of ['#radius-select', '#status-filter', '#category-filter']) {
    $(id)?.addEventListener('change', load);
  }
  $('#moderator-form')?.addEventListener('submit', (/** @type {SubmitEvent} */ event) => {
    event.preventDefault();
    saveModeratorToken(/** @type {HTMLInputElement} */ ($('#moderator-token')).value);
    toast('Moderator controls unlocked for this session.');
    load();
  });

  return {
    load,
    enableModeration() {
      moderation = true;
      const mod = /** @type {HTMLElement | null} */ ($('#moderator'));
      if (mod) mod.hidden = false;
    },
  };
}
