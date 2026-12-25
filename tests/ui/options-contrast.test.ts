/**
 * WCAG AA contrast of the settings page tokens (src/entrypoints/options/options.css), in both themes:
 * 4.5:1 for text on the page and on the remote endpoint panel, 3:1 for the outline of form fields and
 * for the focus ring (#33 #75).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast, themesOf } from '../helpers/contrast';

const CSS = readFileSync(resolve(__dirname, '../../src/entrypoints/options/options.css'), 'utf8');

describe('settings page contrast', () => {
  const all = themesOf(CSS);

  it('defines the tokens in both themes', () => {
    for (const theme of [all.light, all.dark]) {
      for (const name of ['--bg', '--bg-secondary', '--text-muted', '--success', '--error', '--border-control']) {
        expect(theme[name], name).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it.each(['light', 'dark'] as const)('%s: text tokens reach 4.5:1 on the page and on the remote panel', (name) => {
    const theme = all[name];
    for (const text of ['--text', '--text-secondary', '--text-muted', '--success', '--error', '--accent']) {
      for (const background of ['--bg', '--bg-secondary']) {
        const ratio = contrast(theme[text] ?? '', theme[background] ?? '');
        expect(ratio, `${name} ${text} on ${background}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    const warning = contrast(theme['--warning-text'] ?? '', theme['--warning-bg'] ?? '');
    expect(warning, 'warning box').toBeGreaterThanOrEqual(4.5);
  });

  it.each(['light', 'dark'] as const)('%s: field outlines and the focus ring reach 3:1', (name) => {
    const theme = all[name];
    for (const token of ['--border-control', '--focus-ring']) {
      for (const background of ['--bg', '--bg-secondary']) {
        const ratio = contrast(theme[token] ?? '', theme[background] ?? '');
        expect(ratio, `${name} ${token} on ${background}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('uses the audited values for muted and success text', () => {
    expect(all.light['--text-muted']).toBe('#6b7080');
    expect(all.dark['--text-muted']).toBe('#8890a0');
    expect(all.light['--success']).toBe('#15803d');
  });
});
