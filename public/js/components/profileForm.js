import { $$, bindRangeOutputs } from '../dom.js';
import { storage } from '../storage.js';

const STORAGE_KEY = 'profile';

/** Read a nested value like "home.roomAreaM2". */
const getPath = (object, path) => path.split('.').reduce((node, key) => node?.[key], object);

function setPath(object, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((node, key) => (node[key] ??= {}), object);
  target[last] = value;
}

function readField(field) {
  if (field.type === 'checkbox') return field.checked;
  if (field.type === 'number' || field.type === 'range') return field.valueAsNumber;
  return field.value;
}

/**
 * Two-way binding between the household form and a plain profile object.
 * Field names are dot paths into the object, so the form and the API schema
 * have exactly the same shape.
 */
export function initProfileForm(form, { onSubmit }) {
  const fields = $$('input[name], select[name]', form);

  function read() {
    const data = {};
    for (const field of fields) setPath(data, field.name, readField(field));
    const { language, ...profile } = data;
    return { profile, language };
  }

  function write(saved) {
    for (const field of fields) {
      const value = field.name === 'language' ? saved.language : getPath(saved.profile, field.name);
      if (value === undefined) continue;
      if (field.type === 'checkbox') field.checked = Boolean(value);
      else field.value = String(value);
    }
  }

  const saved = storage.get(STORAGE_KEY);
  if (saved?.profile) write(saved);
  bindRangeOutputs(form);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const values = read();
    storage.set(STORAGE_KEY, values);
    onSubmit(values);
  });

  return { read };
}
