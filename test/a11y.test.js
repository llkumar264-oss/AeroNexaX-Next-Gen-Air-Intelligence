import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import axe from 'axe-core';
import { JSDOM } from 'jsdom';

const htmlPath = path.resolve('public/index.html');

test('public/index.html passes axe-core WCAG 2.2 AA and best-practice checks', async () => {
  const html = await fs.readFile(htmlPath, 'utf8');
  const dom = new JSDOM(html, { url: 'http://localhost:8080/' });
  const { document } = dom.window;

  // Color-contrast requires computed canvas/CSS layout not present in jsdom;
  // contrast tokens are verified in tokens.css and live browser checks.
  const results = await axe.run(/** @type {any} */ (document.documentElement), {
    runOnly: {
      type: 'tag',
      values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'],
    },
    rules: {
      'color-contrast': { enabled: false },
    },
  });

  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  assert.deepEqual(summary, []);
});
