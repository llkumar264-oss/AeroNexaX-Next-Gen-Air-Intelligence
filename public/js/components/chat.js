import { $$, el } from '../dom.js';

/**
 * Render model text as paragraphs and bullet lists without ever using innerHTML.
 * @param {string} text
 * @returns {HTMLElement[]}
 */
export function formatAnswer(text) {
  /** @type {HTMLElement[]} */
  const blocks = [];
  /** @type {HTMLElement | null} */
  let list = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim().replace(/\*\*(.+?)\*\*/g, '$1');
    if (!line) {
      list = null;
      continue;
    }
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    if (bullet) {
      if (!list) blocks.push((list = el('ul')));
      list.append(el('li', {}, bullet[1]));
    } else {
      list = null;
      blocks.push(el('p', {}, line));
    }
  }
  return blocks;
}

/**
 * Chat with the assistant. `ask(question)` must resolve to `{ answer, source }`.
 * @param {{
 *   form: HTMLFormElement,
 *   input: HTMLInputElement,
 *   log: HTMLElement,
 *   suggestions: HTMLElement,
 *   ask: (question: string) => Promise<{ answer: string, source?: string }>,
 *   getLanguage?: () => string,
 * }} options
 * @returns {void}
 */
export function initChat({ form, input, log, suggestions, ask, getLanguage = () => 'en' }) {
  let busy = false;
  const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const append = (/** @type {string} */ role, /** @type {import('../dom.js').DomChild[]} */ ...content) => {
    const item = el(
      'div',
      { class: `msg msg--${role}` },
      el('span', { class: 'visually-hidden' }, role === 'user' ? 'You said:' : 'Assistant:'),
      ...content,
    );
    log.append(item);
    item.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    return item;
  };

  async function send(/** @type {string} */ question) {
    const text = question.trim();
    if (!text || busy) return;
    busy = true;
    form.setAttribute('aria-busy', 'true');
    const lang = getLanguage() || 'en';
    append('user', el('p', {}, text));
    input.value = '';
    const pending = append(
      'assistant',
      el(
        'p',
        { class: 'typing', role: 'status' },
        el('span', { class: 'visually-hidden' }, 'Loading reply: '),
        'Thinking',
      ),
    );
    pending.lang = lang;
    pending.dir = lang === 'ur' ? 'rtl' : 'ltr';
    try {
      const { answer } = await ask(text);
      pending.replaceChildren(el('span', { class: 'visually-hidden' }, 'Assistant:'), ...formatAnswer(answer));
    } catch (error) {
      pending.replaceChildren(
        el('p', { class: 'msg__error' }, error instanceof Error ? error.message : 'Unable to reach assistant.'),
      );
    } finally {
      busy = false;
      form.removeAttribute('aria-busy');
      input.focus();
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    send(input.value);
  });
  for (const chip of /** @type {HTMLButtonElement[]} */ ($$('button', suggestions))) {
    chip.addEventListener('click', () => send(chip.textContent ?? ''));
  }
}
