import { STATUSES } from '/shared/complaints.js';
import { api } from '../../api.js';
import { el } from '../../dom.js';
import { toast } from '../../share.js';

export const STATUS_LABELS = Object.freeze({ open: 'Open', in_review: 'In review', resolved: 'Resolved' });
export const MODERATOR_KEY = 'uaqa:moderator';

/**
 * Read the moderator token stored for the current browser session.
 * @returns {string}
 */
export function moderatorToken() {
  try {
    return sessionStorage.getItem(MODERATOR_KEY) ?? '';
  } catch {
    return '';
  }
}

/**
 * Save the moderator token into session storage.
 * @param {string} token
 * @returns {void}
 */
export function saveModeratorToken(token) {
  try {
    sessionStorage.setItem(MODERATOR_KEY, token);
  } catch {
    // Session storage is unavailable, so moderator controls stay locked.
  }
}

/**
 * Render the inline moderator status-update form for a report.
 * @param {any} item
 * @param {() => void} onUpdate
 * @returns {HTMLElement}
 */
export function moderatorForm(item, onUpdate) {
  const select = /** @type {HTMLSelectElement} */ (
    el(
      'select',
      { class: 'select-sm', 'aria-label': 'New status' },
      STATUSES.map((status) =>
        el(
          'option',
          { value: status, selected: status === item.status },
          STATUS_LABELS[/** @type {keyof typeof STATUS_LABELS} */ (status)],
        ),
      ),
    )
  );
  const note = /** @type {HTMLInputElement} */ (
    el('input', {
      type: 'text',
      maxlength: '300',
      placeholder: 'Public update note',
      'aria-label': 'Update note',
      value: item.statusNote ?? '',
    })
  );
  return el(
    'form',
    {
      class: 'report__moderate',
      onsubmit: async (/** @type {SubmitEvent} */ event) => {
        event.preventDefault();
        try {
          await api.moderate(item.id, { status: select.value, note: note.value }, moderatorToken());
          toast('Status updated.');
          onUpdate();
        } catch (error) {
          toast(error instanceof Error ? error.message : 'Update failed.');
        }
      },
    },
    select,
    note,
    el('button', { type: 'submit', class: 'btn btn--small' }, 'Save'),
  );
}
