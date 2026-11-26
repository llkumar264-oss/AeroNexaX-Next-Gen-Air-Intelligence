import { $$, el } from '../dom.js';

/** Render model text as paragraphs and bullet lists without ever using innerHTML. */
function formatAnswer(text) {
  const blocks = [];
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
 */
export function initChat({ form, input, log, suggestions, ask }) {
  let busy = false;

  const append = (role, ...content) => {
    const item = el(
      'div',
      { class: `msg msg--${role}` },
      el('span', { class: 'visually-hidden' }, role === 'user' ? 'You said:' : 'Assistant:'),
      ...content,
    );
    log.append(item);
    item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return item;
  };

  async function send(question) {
    const text = question.trim();
    if (!text || busy) return;
    busy = true;
    form.setAttribute('aria-busy', 'true');
    append('user', el('p', {}, text));
    input.value = '';
    const pending = append('assistant', el('p', { class: 'typing' }, 'Thinking'));
    try {
      const { answer } = await ask(text);
      pending.replaceChildren(el('span', { class: 'visually-hidden' }, 'Assistant:'), ...formatAnswer(answer));
    } catch (error) {
      pending.replaceChildren(el('p', { class: 'msg__error' }, error.message));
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
  for (const chip of $$('button', suggestions)) {
    chip.addEventListener('click', () => send(chip.textContent));
  }
}
