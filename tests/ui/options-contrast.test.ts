/**
 * WCAG AA contrast of the settings page tokens (src/entrypoints/options/options.css), in both themes:
 * 4.5:1 for text on the page and on the remote endpoint panel, 3:1 for the outline of form fields and
 * for the focus ring (#33 #75).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const CSS = readFileSync(resolve(__dirname, '../../src/entrypoints/options/options.css'), 'utf8');

function tokens(block: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const match of block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    const [, name, value] = match;
    if (name && value) found[name] = value.toLowerCase();
  }
  return found;
}

function themes(): Record<'light' | 'dark', Record<string, string>> {
  const light = /^:root\s*\{([^}]*)\}/m.exec(CSS)?.[1] ?? '';
  const dark = /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(CSS)?.[1] ?? '';
  return { light: tokens(light), dark: { ...tokens(light), ...tokens(dark) } };
}

function luminance(hex: string): number {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

describe('settings page contrast', () => {
  const all = themes();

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
