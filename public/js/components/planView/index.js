import { CATEGORY_LABELS } from '/shared/planner.js';
import { $, el, fmt, replaceChildren } from '../../dom.js';
import { storage } from '../../storage.js';
import { impactPills, renderBrief, renderDoseBars, renderTimeline, setSourceBadge } from './renderers.js';

const COMMITMENTS_KEY = 'commitments';

export { renderBrief };

/**
 * Renders the plan and its commitment tracker.
 * @returns {{ render: (plan: any) => void }}
 */
export function createPlanView() {
  /** @type {Set<string>} */
  const committed = new Set(storage.get(COMMITMENTS_KEY, []));
  /** @type {any} */
  let currentPlan = null;
  let activeFilter = 'all';

  function updateCommittedTotal() {
    const total = (currentPlan?.actions ?? [])
      .filter((/** @type {any} */ action) => committed.has(action.id))
      .reduce(
        (/** @type {number} */ sum, /** @type {any} */ action) =>
          sum + Math.max(0, action.impact?.cigarettesAvoidedPerWeek ?? 0),
        0,
      );
    const output = /** @type {HTMLElement} */ ($('#impact-committed'));
    output.textContent = committed.size ? `${fmt(total)} / wk` : 'Tick “I’ll do this” below';
    output.classList.toggle('is-empty', committed.size === 0);
  }

  function toggleCommitment(/** @type {string} */ id, /** @type {boolean} */ checked) {
    if (checked) committed.add(id);
    else committed.delete(id);
    storage.set(COMMITMENTS_KEY, [...committed]);
    updateCommittedTotal();
  }

  function renderActions() {
    const tips = new Map((currentPlan.narrative.tips ?? []).map((/** @type {any} */ tip) => [tip.actionId, tip.why]));
    const visible = currentPlan.actions.filter(
      (/** @type {any} */ action) => activeFilter === 'all' || action.category === activeFilter,
    );

    replaceChildren(
      $('#actions'),
      visible.map((/** @type {any} */ action) => {
        const checkboxId = `commit-${action.id}`;
        const category = CATEGORY_LABELS[/** @type {keyof typeof CATEGORY_LABELS} */ (action.category)];
        return el(
          'li',
          { class: 'action card' },
          el(
            'div',
            { class: 'action__head' },
            el('span', { class: `tag tag--${action.category}` }, category),
            tips.has(action.id) ? el('span', { class: 'tag tag--ai' }, 'Picked for you') : null,
          ),
          el('h4', { class: 'action__title' }, action.title),
          el('div', { class: 'action__pills' }, impactPills(action.impact)),
          tips.has(action.id) ? el('p', { class: 'action__why' }, tips.get(action.id)) : null,
          el('p', { class: 'action__how' }, action.how),
          el(
            'label',
            { class: 'action__commit', for: checkboxId },
            el('input', {
              id: checkboxId,
              type: 'checkbox',
              checked: committed.has(action.id),
              onchange: (/** @type {Event} */ event) =>
                toggleCommitment(action.id, /** @type {HTMLInputElement} */ (event.target).checked),
            }),
            'I’ll do this',
          ),
        );
      }),
    );
  }

  function renderFilters() {
    const categories = [...new Set(currentPlan.actions.map((/** @type {any} */ action) => action.category))];
    const button = (/** @type {string} */ value, /** @type {string} */ label) =>
      el(
        'button',
        {
          type: 'button',
          class: 'chip chip--small',
          'aria-pressed': String(activeFilter === value),
          onclick: () => {
            activeFilter = value;
            renderFilters();
            renderActions();
          },
        },
        label,
      );
    replaceChildren(
      $('#action-filters'),
      button('all', 'All'),
      categories.map((c) =>
        button(/** @type {string} */ (c), CATEGORY_LABELS[/** @type {keyof typeof CATEGORY_LABELS} */ (c)]),
      ),
    );
  }

  return {
    render(plan) {
      currentPlan = plan;
      /** @type {HTMLElement} */ ($('#plan-empty')).hidden = true;
      /** @type {HTMLElement} */ ($('#plan-body')).hidden = false;
      activeFilter = 'all';
      const { narrative, totals, baseline, improved } = plan;

      /** @type {HTMLElement} */ ($('#plan-title')).textContent = narrative.headline;
      /** @type {HTMLElement} */ ($('#plan-summary')).textContent = narrative.summary;
      setSourceBadge(/** @type {HTMLElement | null} */ ($('#plan-source')), narrative.source);
      const caution = /** @type {HTMLElement} */ ($('#plan-caution'));
      caution.textContent = narrative.caution;
      caution.hidden = !narrative.caution;

      /** @type {HTMLElement} */ ($('#impact-before')).textContent = fmt(baseline.cigarettesPerDay);
      /** @type {HTMLElement} */ ($('#impact-after')).textContent = fmt(improved.cigarettesPerDay);
      /** @type {HTMLElement} */ ($('#impact-pct')).textContent = `${fmt(totals.exposureReductionPct)}%`;
      /** @type {HTMLElement} */ ($('#impact-cigs')).textContent = fmt(totals.cigarettesAvoidedPerWeek);
      /** @type {HTMLElement} */ ($('#impact-co2')).textContent =
        totals.co2KgPerWeek > 0 ? `${fmt(totals.co2KgPerWeek)} kg` : '—';

      renderDoseBars($('#dose-bars'), baseline, improved);
      renderTimeline($('#timeline'), plan.schedule);
      renderFilters();
      renderActions();
      updateCommittedTotal();
    },
  };
}
