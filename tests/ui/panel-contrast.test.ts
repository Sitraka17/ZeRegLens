/**
 * WCAG AA contrast of the parts of the panel added with the search and the start screen
 * (src/entrypoints/sidepanel/panel.css, src/ui/start-list.css), in both themes: 4.5:1 for text on every
 * background it is shown on, 3:1 for the outline of the search field and for the focus.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast, themesOf } from '../helpers/contrast';

const read = (path: string) => readFileSync(resolve(__dirname, '../../src', path), 'utf8');
const PANEL = read('entrypoints/sidepanel/panel.css');
const START = read('ui/start-list.css');

/** The color a rule sets, as the name of its token. */
function token(css: string, selector: string, property: string): string {
  const start = css.search(new RegExp(`(^|\\n|,\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(,[^{]*)? \\{`));
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const block = css.slice(css.indexOf('{', start), css.indexOf('}', start));
  return new RegExp(`\\s${property}:[^;]*var\\((--[\\w-]+)\\)`).exec(block)?.[1] ?? `${selector} has no ${property}`;
}

/** Text of each new element, and the backgrounds it is read on. */
const TEXTS: readonly [css: string, selector: string, backgrounds: string[]][] = [
  [PANEL, '.search-input', ['--bg']],
  [PANEL, '.search-input::placeholder', ['--bg']],
  [PANEL, '.search-key', ['--bg']],
  [PANEL, '.search-count', ['--bg']],
  [PANEL, '.search-hint', ['--bg']],
  [PANEL, '.search-kind', ['--bg']],
  [PANEL, '.text-button', ['--bg']],
  [PANEL, '.text-button:hover', ['--bg']],
  [PANEL, '.result-head .label', ['--bg', '--bg-secondary', '--bg-hover']],
  [PANEL, '.result-excerpt', ['--bg', '--bg-secondary', '--bg-hover']],
  [PANEL, '.page', ['--bg', '--bg-secondary']],
  [PANEL, '.search-result:hover .page', ['--bg-hover']],
  [PANEL, '.search-result mark', ['--mark']],
  [PANEL, '.ref-link', ['--bg']],
  [PANEL, '.ref-act-arrow', ['--bg']],
  [PANEL, '.start-screen > p', ['--bg']],
  [START, '.start-name', ['--bg']],
  [START, '.start-text:hover .start-name', ['--bg-hover']],
  [START, '.start-publisher', ['--bg', '--bg-hover']],
  [START, '.start-about', ['--bg', '--bg-hover']],
];

describe.each(['light', 'dark'] as const)('panel contrast (%s)', (name) => {
  const theme = themesOf(PANEL)[name];
  const ratio = (a: string, b: string) => contrast(theme[a] ?? '', theme[b] ?? '');

  it.each(TEXTS)('text of $1 reaches 4.5:1', (css, selector, backgrounds) => {
    const color = token(css, selector, 'color');
    for (const background of backgrounds) {
      const value = ratio(color, background);
      expect(value, `${selector}: ${color} on ${background}: ${value.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the outline of the field and the focus reach 3:1', () => {
    expect(token(PANEL, '.search-input', 'border')).toBe('--border-control');
    expect(ratio('--border-control', '--bg')).toBeGreaterThanOrEqual(3);
    for (const [css, selector] of [
      [PANEL, '.search-input:focus-visible'],
      [PANEL, '.search-result:focus-visible'],
      [START, '.start-text:focus-visible'],
    ] as const) {
      const color = token(css, selector, 'outline');
      for (const background of ['--bg', '--bg-secondary', '--bg-hover']) {
        expect(ratio(color, background), `${selector} on ${background}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('a mark is told from the text around it by more than its color', () => {
    // A background, on the page and on the current entry: the words stay readable when colors are forced.
    expect(theme['--mark']).toMatch(/^#[0-9a-f]{6}$/);
    expect(token(PANEL, '.search-result mark', 'background')).toBe('--mark');
  });
});
