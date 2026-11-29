import { $, $$, bindRangeOutputs, clearFieldError, setFieldError } from '../dom.js';
import { storage } from '../storage.js';

const STORAGE_KEY = 'profile';

/** Read a nested value like "home.roomAreaM2". */
const getPath = (/** @type {any} */ object, /** @type {string} */ path) =>
  path.split('.').reduce((node, key) => node?.[key], object);

/**
 * @param {Record<string, any>} object
 * @param {string} path
 * @param {unknown} value
 */
function setPath(object, path, value) {
  const keys = path.split('.');
  const last = /** @type {string} */ (keys.pop());
  const target = keys.reduce((node, key) => (node[key] ??= {}), object);
  target[last] = value;
}

/** @param {HTMLInputElement | HTMLSelectElement} field */
function readField(field) {
  if (field instanceof HTMLInputElement) {
    if (field.type === 'checkbox') return field.checked;
    if (field.type === 'number' || field.type === 'range') return field.valueAsNumber;
  }
  return field.value;
}

/**
 * Two-way binding between the household form and a plain profile object.
 * Field names are dot paths into the object, so the form and the API schema
 * have exactly the same shape.
 * @param {HTMLFormElement} form
 * @param {{ onSubmit: (values: { profile: import('../../../src/types.js').Profile, language: string }) => void }} options
 * @returns {{ read: () => { profile: import('../../../src/types.js').Profile, language: string } }}
 */
export function initProfileForm(form, { onSubmit }) {
  const fields = /** @type {(HTMLInputElement | HTMLSelectElement)[]} */ ($$('input[name], select[name]', form));

  function read() {
    /** @type {Record<string, any>} */
    const data = {};
    for (const field of fields) setPath(data, field.name, readField(field));
    const { language, ...profile } = data;
    return {
      profile: /** @type {import('../../../src/types.js').Profile} */ (profile),
      language: String(language ?? 'en'),
    };
  }

  function write(/** @type {{ profile: any, language?: string }} */ saved) {
    for (const field of fields) {
      const value = field.name === 'language' ? saved.language : getPath(saved.profile, field.name);
      if (value === undefined) continue;
      if (field instanceof HTMLInputElement && field.type === 'checkbox') field.checked = Boolean(value);
      else field.value = String(value);
    }
  }

  const saved = storage.get(STORAGE_KEY);
  if (saved?.profile) write(saved);
  bindRangeOutputs(form);

  const sizeInput = /** @type {HTMLInputElement | null} */ (form.elements.namedItem('household.size'));
  const sizeError = $('#household-size-error');
  sizeInput?.addEventListener('input', () => clearFieldError(sizeInput, sizeError));

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (sizeInput && !sizeInput.checkValidity()) {
      setFieldError(sizeInput, sizeError, sizeInput.validationMessage || 'Enter a household size from 1 to 12.');
      sizeInput.focus();
      return;
    }
    if (!form.reportValidity()) return;
    const values = read();
    storage.set(STORAGE_KEY, values);
    onSubmit(values);
  });

  return { read };
}
