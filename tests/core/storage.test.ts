import { describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DISCLOSURE_KEY, DISCLOSURE_VERSION, isDisclosureAccepted } from '@/core/consent';
import { DEFAULT_SETTINGS } from '@/core/settings';
import {
  acceptDisclosure,
  loadDisclosureAccepted,
  loadSections,
  loadSettings,
  saveSection,
  saveSettings,
  watchStorage,
} from '@/core/storage';

describe('storage', () => {
  it('returns defaults on a fresh profile', async () => {
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await loadDisclosureAccepted()).toBe(false);
  });

  it('round-trips settings through storage.local and never touches storage.sync', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, aiMode: 'off', pageLinks: false });
    expect(await loadSettings()).toMatchObject({ aiMode: 'off', pageLinks: false });
    expect(await fakeBrowser.storage.sync.get(null)).toEqual({});
  });

  it('keeps the open sections in storage.session only, and drops what it does not know', async () => {
    expect(await loadSections()).toEqual({});
    await saveSection('glossary', true);
    await saveSection('summary', false);
    expect(await loadSections()).toEqual({ glossary: true, summary: false });
    expect(await fakeBrowser.storage.local.get(null)).toEqual({});
    expect(await fakeBrowser.storage.sync.get(null)).toEqual({});

    const [key] = Object.keys(await fakeBrowser.storage.session.get(null));
    await fakeBrowser.storage.session.set({ [key ?? '']: { glossary: 'yes', recitals: true, unknown: true } });
    expect(await loadSections()).toEqual({ recitals: true });
    await fakeBrowser.storage.session.set({ [key ?? '']: 'broken' });
    expect(await loadSections()).toEqual({});
  });

  it('records the disclosure with its version, and asks again when the version changes', async () => {
    await acceptDisclosure(new Date('2026-09-18T10:00:00Z'));
    expect(await loadDisclosureAccepted()).toBe(true);
    const stored = await fakeBrowser.storage.local.get(DISCLOSURE_KEY);
    expect(stored[DISCLOSURE_KEY]).toEqual({ version: DISCLOSURE_VERSION, acceptedAt: '2026-09-18T10:00:00.000Z' });
    expect(isDisclosureAccepted({ version: DISCLOSURE_VERSION - 1, acceptedAt: '2026-01-01T00:00:00.000Z' })).toBe(
      false,
    );
  });

  it('notifies watchers', async () => {
    const onChange = vi.fn();
    const stop = watchStorage(onChange);
    await saveSettings({ ...DEFAULT_SETTINGS, aiMode: 'off' });
    await acceptDisclosure();
    const changes = onChange.mock.calls.map(
      ([change]) => change as { settings?: { aiMode: string }; disclosureAccepted?: boolean },
    );
    expect(changes.some((change) => change.settings?.aiMode === 'off')).toBe(true);
    expect(changes.some((change) => change.disclosureAccepted === true)).toBe(true);
    stop();
  });
});
