import { COMPLAINT_CATEGORIES, STATUSES, bearingDeg } from '/shared/complaints.js';
import { api } from '../api.js';
import { $, el, fmt, replaceChildren, svg } from '../dom.js';
import { copyText, shareText, toast } from '../share.js';

const STATUS_LABELS = Object.freeze({ open: 'Open', in_review: 'In review', resolved: 'Resolved' });
const MODERATOR_KEY = 'uaqa:moderator';
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

function timeAgo(iso) {
  const minutes = Math.round((Date.parse(iso) - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  return Math.abs(hours) < 48 ? relative.format(hours, 'hour') : relative.format(Math.round(hours / 24), 'day');
}

const moderatorToken = () => {
  try {
    return sessionStorage.getItem(MODERATOR_KEY) ?? '';
  } catch {
    return '';
  }
};

/** SVG "radar": reports placed by real bearing and distance from the selected place. */
function renderRadar(host, items, center, radiusKm) {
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
        `${COMPLAINT_CATEGORIES[item.category].label}, ${fmt(item.distanceKm)} km, ${STATUS_LABELS[item.status]}`,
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

function renderBreakdown(stats) {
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
        el('span', { class: 'trend__day' }, day.date.slice(8)),
        el('span', { class: 'visually-hidden' }, `${day.date}: ${day.count} reports`),
      );
    }),
  );
}

function triageCard({ outcome, item }) {
  const heading = {
    created: 'Report filed. Here is where it should go.',
    confirmed: 'Someone nearby already reported this. Your confirmation was added.',
    'already-confirmed': 'You have already confirmed this report.',
  }[outcome];
  return [
    el('p', { class: 'triage__title' }, heading),
    el(
      'dl',
      { class: 'triage__facts' },
      el('div', {}, el('dt', {}, 'Type'), el('dd', {}, COMPLAINT_CATEGORIES[item.category].label)),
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
 * Community air-watch: report form with AI triage, dashboard (KPIs, radar,
 * breakdown, trend) and a moderated report list.
 */
export function initCommunity({ getPlace, getLanguage, onStats }) {
  const form = $('#report-form');
  const description = form.elements.description;
  let moderation = false;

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
    $('#category-filter').append(el('option', { value: id }, label));
  }
  description.addEventListener('input', () => {
    $('#desc-count').textContent = `${description.value.length} / 600`;
  });

  function reportItem(item) {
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
            load();
          } catch (error) {
            toast(error.message);
          }
        },
      },
      `I see this too · ${item.confirmations}`,
    );

    const moderatorControls = moderation && moderatorToken() ? moderatorForm(item) : null;

    return el(
      'li',
      { class: `report report--${item.status}` },
      el(
        'div',
        { class: 'report__head' },
        el('span', { class: 'tag' }, COMPLAINT_CATEGORIES[item.category].label),
        el('span', { class: `status status--${item.status}` }, STATUS_LABELS[item.status]),
        el(
          'span',
          { class: 'severity', role: 'img', 'aria-label': `Severity ${item.severity} of 5` },
          Array.from({ length: 5 }, (_, i) =>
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

  function moderatorForm(item) {
    const select = el(
      'select',
      { class: 'select-sm', 'aria-label': 'New status' },
      STATUSES.map((status) =>
        el('option', { value: status, selected: status === item.status }, STATUS_LABELS[status]),
      ),
    );
    const note = el('input', {
      type: 'text',
      maxlength: '300',
      placeholder: 'Public update note',
      'aria-label': 'Update note',
      value: item.statusNote ?? '',
    });
    return el(
      'form',
      {
        class: 'report__moderate',
        onsubmit: async (event) => {
          event.preventDefault();
          try {
            await api.moderate(item.id, { status: select.value, note: note.value }, moderatorToken());
            toast('Status updated.');
            load();
          } catch (error) {
            toast(error.message);
          }
        },
      },
      select,
      note,
      el('button', { type: 'submit', class: 'btn btn--small' }, 'Save'),
    );
  }

  async function load() {
    const place = getPlace();
    if (!place) return;
    const radiusKm = Number($('#radius-select').value);
    try {
      const { items, stats } = await api.complaints({
        lat: place.lat,
        lon: place.lon,
        radiusKm,
        status: $('#status-filter').value,
        category: $('#category-filter').value,
      });
      $('#c-total').textContent = stats.total;
      $('#c-open').textContent = stats.byStatus.open + stats.byStatus.in_review;
      $('#c-resolved').textContent = `${stats.byStatus.resolved} (${stats.resolvedShare}%)`;
      $('#c-confirmations').textContent = stats.confirmations;
      $('#report-location').textContent = `Reports are pinned to ${place.name}, to about 100 m.`;
      renderRadar($('#radar'), items, place, radiusKm);
      renderBreakdown(stats);
      replaceChildren(
        $('#reports'),
        items.length
          ? items.map(reportItem)
          : el('li', { class: 'empty' }, 'No reports match. Spotted burning or dust? File the first one.'),
      );
      onStats?.(stats, radiusKm);
    } catch (error) {
      toast(error.message);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const message = $('#report-message');
    const place = getPlace();
    if (!place) {
      message.textContent = 'Choose a location first.';
      return;
    }
    if (!form.reportValidity()) return;
    const button = $('#report-btn');
    button.disabled = true;
    button.textContent = 'Triaging with AI…';
    message.textContent = '';
    try {
      const severity = form.elements.severity.value;
      const result = await api.report({
        location: place,
        category: form.elements.category.value,
        description: description.value.trim(),
        language: getLanguage(),
        ...(severity ? { severity: Number(severity) } : {}),
      });
      const triage = $('#triage');
      replaceChildren(triage, triageCard(result));
      triage.hidden = false;
      form.elements.description.value = '';
      $('#desc-count').textContent = '0 / 600';
      load();
    } catch (error) {
      const details = error.details?.map((d) => d.message).join(' ');
      message.textContent = details ? `${error.message} ${details}` : error.message;
    } finally {
      button.disabled = false;
      button.textContent = 'Submit report';
    }
  });

  for (const id of ['#radius-select', '#status-filter', '#category-filter']) $(id).addEventListener('change', load);

  $('#moderator-form').addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      sessionStorage.setItem(MODERATOR_KEY, $('#moderator-token').value);
    } catch {
      // Session storage is unavailable, so moderator controls stay locked.
    }
    toast('Moderator controls unlocked for this session.');
    load();
  });

  return {
    load,
    enableModeration() {
      moderation = true;
      $('#moderator').hidden = false;
    },
  };
}
