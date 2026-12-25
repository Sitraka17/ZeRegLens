import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { HOST_MATCH_PATTERNS } from '@/adapters/hosts';
import { restrictStorageToTrustedContexts } from '@/core/storage';
import background from '@/entrypoints/background';

/**
 * The service worker: storage restricted to trusted contexts (D8, #90), the toolbar button and the side
 * panel on supported pages only, and on Firefox a button that stays usable while site access is
 * withheld, so the panel can ask for it (#40).
 */

const SUPPORTED = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554';

type Listener = (...args: unknown[]) => unknown;

/** Loose handle on a not-implemented fakeBrowser function. */
function spyOn(target: object, name: string) {
  return vi.spyOn(target as Record<string, (...args: unknown[]) => unknown>, name);
}

/** A tab as the tabs API reports it; only the fields the worker reads matter. */
function tab(id: number, url?: string): Browser.tabs.Tab {
  return { id, ...(url === undefined ? {} : { url }) } as Browser.tabs.Tab;
}

let enable: ReturnType<typeof spyOn>;
let disable: ReturnType<typeof spyOn>;
let setOptions: ReturnType<typeof spyOn>;
let setPanelBehavior: ReturnType<typeof spyOn>;
let contains: ReturnType<typeof spyOn>;
let setAccessLevel: ReturnType<typeof spyOn>;
let permissionListeners: { added: Listener[]; removed: Listener[] };

function useTabs(tabs: { id?: number; url?: string }[]): void {
  spyOn(fakeBrowser.tabs, 'query').mockResolvedValue(tabs);
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

function startWorker(): void {
  background.main();
}

beforeEach(() => {
  enable = spyOn(fakeBrowser.action, 'enable').mockResolvedValue(undefined);
  disable = spyOn(fakeBrowser.action, 'disable').mockResolvedValue(undefined);
  setOptions = spyOn(fakeBrowser.sidePanel, 'setOptions').mockResolvedValue(undefined);
  setPanelBehavior = spyOn(fakeBrowser.sidePanel, 'setPanelBehavior').mockResolvedValue(undefined);
  contains = spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(true);
  setAccessLevel = spyOn(fakeBrowser.storage.local, 'setAccessLevel').mockResolvedValue(undefined);
  permissionListeners = { added: [], removed: [] };
  spyOn(fakeBrowser.permissions.onAdded, 'addListener').mockImplementation((listener) => {
    permissionListeners.added.push(listener as Listener);
  });
  spyOn(fakeBrowser.permissions.onRemoved, 'addListener').mockImplementation((listener) => {
    permissionListeners.removed.push(listener as Listener);
  });
  useTabs([
    { id: 1, url: SUPPORTED },
    { id: 2 }, // another site: the URL is hidden without host permission
    { url: SUPPORTED }, // no id (devtools, prerender): skipped
  ]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('background, storage access level', () => {
  it('restricts storage.local to trusted contexts when the worker starts, on install and on startup', async () => {
    startWorker();
    expect(setAccessLevel).toHaveBeenCalledTimes(1);
    expect(setAccessLevel).toHaveBeenCalledWith({ accessLevel: 'TRUSTED_CONTEXTS' });

    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
    expect(setAccessLevel).toHaveBeenCalledTimes(2);
    await fakeBrowser.runtime.onStartup.trigger();
    expect(setAccessLevel).toHaveBeenCalledTimes(3);
    for (const [options] of setAccessLevel.mock.calls) expect(options).toEqual({ accessLevel: 'TRUSTED_CONTEXTS' });
    await flush();
  });

  it('reports whether the restriction was applied', async () => {
    expect(await restrictStorageToTrustedContexts()).toBe(true);
    setAccessLevel.mockRejectedValueOnce(new Error('not supported on local'));
    expect(await restrictStorageToTrustedContexts()).toBe(false);
    setAccessLevel.mockImplementationOnce(() => {
      throw new Error('synchronous failure');
    });
    expect(await restrictStorageToTrustedContexts()).toBe(false);
  });

  it('is skipped where the browser has no setAccessLevel on storage.local', async () => {
    const local = fakeBrowser.storage.local as unknown as Record<string, unknown>;
    const original = local.setAccessLevel;
    local.setAccessLevel = undefined;
    try {
      expect(await restrictStorageToTrustedContexts()).toBe(false);
      expect(() => {
        startWorker();
      }).not.toThrow();
    } finally {
      local.setAccessLevel = original;
    }
  });
});

describe('background on Chrome and Edge', () => {
  it('disables everything by default and enables supported tabs only, on install', async () => {
    startWorker();
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
    await flush();

    expect(disable).toHaveBeenCalledWith();
    expect(setOptions).toHaveBeenCalledWith({ enabled: false });
    expect(setPanelBehavior).toHaveBeenCalledWith({ openPanelOnActionClick: true });
    expect(enable).toHaveBeenCalledWith(1);
    expect(setOptions).toHaveBeenCalledWith({ tabId: 1, path: 'sidepanel.html', enabled: true });
    expect(disable).toHaveBeenCalledWith(2);
    expect(setOptions).toHaveBeenCalledWith({ tabId: 2, enabled: false });
    expect(enable).not.toHaveBeenCalledWith();
    expect(enable).toHaveBeenCalledTimes(1);
    // Host access is a Firefox question: not asked here.
    expect(contains).not.toHaveBeenCalled();
  });

  it('follows navigations, and ignores updates that are neither a load nor a URL change', async () => {
    startWorker();
    await fakeBrowser.tabs.onUpdated.trigger(5, { status: 'complete' }, tab(5, SUPPORTED));
    await flush();
    expect(enable).toHaveBeenCalledWith(5);

    await fakeBrowser.tabs.onUpdated.trigger(6, { title: 'x' }, tab(6, SUPPORTED));
    await fakeBrowser.tabs.onUpdated.trigger(5, { url: 'https://example.org/' }, tab(5));
    await flush();
    expect(enable).not.toHaveBeenCalledWith(6);
    expect(disable).toHaveBeenCalledWith(5);
  });

  it('applies the state again when site access is granted or withdrawn', async () => {
    startWorker();
    expect(permissionListeners.added).toHaveLength(1);
    expect(permissionListeners.removed).toHaveLength(1);

    await permissionListeners.added[0]!({ origins: HOST_MATCH_PATTERNS });
    await flush();
    expect(enable).toHaveBeenCalledWith(1);
    enable.mockClear();
    await permissionListeners.removed[0]!({ origins: HOST_MATCH_PATTERNS });
    await flush();
    expect(enable).toHaveBeenCalledWith(1);
  });

  it('starts even where the permissions events are missing', async () => {
    spyOn(fakeBrowser.permissions.onAdded, 'addListener').mockImplementation(() => {
      throw new Error('not available');
    });
    expect(() => {
      startWorker();
    }).not.toThrow();
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
    await flush();
    expect(enable).toHaveBeenCalledWith(1);
  });

  it('does not take the Firefox branch, although Vitest gives FIREFOX as the string "false"', async () => {
    const toggle = vi.fn(() => Promise.resolve());
    (fakeBrowser as unknown as { sidebarAction?: unknown }).sidebarAction = { toggle };
    try {
      startWorker();
      await fakeBrowser.action.onClicked.trigger(tab(1));
      expect(toggle).not.toHaveBeenCalled();
    } finally {
      delete (fakeBrowser as unknown as { sidebarAction?: unknown }).sidebarAction;
    }
  });
});

describe('background on Firefox', () => {
  beforeEach(() => {
    vi.stubEnv('FIREFOX', 'true');
  });

  it('keeps the button usable everywhere while site access is withheld (#40)', async () => {
    contains.mockResolvedValue(false);
    startWorker();
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
    await flush();

    expect(contains).toHaveBeenCalledWith({ origins: HOST_MATCH_PATTERNS });
    expect(enable).toHaveBeenCalledWith();
    expect(disable).not.toHaveBeenCalled();
    // Every URL is hidden: each tab keeps the button, the sidebar shows the Grant screen.
    expect(enable).toHaveBeenCalledWith(2);
    // No sidePanel API on Firefox.
    expect(setOptions).not.toHaveBeenCalled();
    expect(setPanelBehavior).not.toHaveBeenCalled();

    await fakeBrowser.tabs.onUpdated.trigger(9, { status: 'complete' }, tab(9));
    await flush();
    expect(enable).toHaveBeenCalledWith(9);
  });

  it('limits the button to supported tabs once site access is granted', async () => {
    contains.mockResolvedValue(false);
    startWorker();
    await fakeBrowser.runtime.onStartup.trigger();
    await flush();
    enable.mockClear();
    disable.mockClear();

    contains.mockResolvedValue(true);
    await permissionListeners.added[0]!({ origins: HOST_MATCH_PATTERNS });
    await flush();
    expect(disable).toHaveBeenCalledWith();
    expect(enable).toHaveBeenCalledWith(1);
    expect(disable).toHaveBeenCalledWith(2);
    expect(enable).not.toHaveBeenCalledWith();
  });

  it('enables the button everywhere again when site access is withdrawn', async () => {
    startWorker();
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
    await flush();
    expect(disable).toHaveBeenCalledWith(2);
    enable.mockClear();

    contains.mockResolvedValue(false);
    await permissionListeners.removed[0]!({ origins: HOST_MATCH_PATTERNS });
    await flush();
    expect(enable).toHaveBeenCalledWith();
    expect(enable).toHaveBeenCalledWith(2);
  });

  it('treats an unreadable permission state as granted: the per-URL check then applies', async () => {
    contains.mockRejectedValue(new Error('no permissions API'));
    startWorker();
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
    await flush();
    expect(disable).toHaveBeenCalledWith();
    expect(disable).toHaveBeenCalledWith(2);
  });

  it('toggles the sidebar inside the click, with nothing awaited before it', () => {
    const toggle = vi.fn(() => Promise.resolve());
    (fakeBrowser as unknown as { sidebarAction?: unknown }).sidebarAction = { toggle };
    try {
      startWorker();
      void fakeBrowser.action.onClicked.trigger(tab(1));
      expect(toggle).toHaveBeenCalledTimes(1);
    } finally {
      delete (fakeBrowser as unknown as { sidebarAction?: unknown }).sidebarAction;
    }
  });
});

describe('welcome page', () => {
  const welcome = 'chrome-extension://test-extension-id/welcome.html';

  it.each([['Chrome'], ['Firefox']])('opens once after a first installation on %s, in a new tab', async (name) => {
    vi.stubEnv('FIREFOX', String(name === 'Firefox'));
    const create = spyOn(fakeBrowser.tabs, 'create').mockResolvedValue(tab(9));
    startWorker();
    expect(create).not.toHaveBeenCalled();
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
    await flush();
    expect(create.mock.calls).toEqual([[{ url: welcome }]]);
    // A packaged page: the button and the panel stay off on it.
    await fakeBrowser.runtime.onStartup.trigger();
    await flush();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('never opens a second time, even when the browser reports the installation again', async () => {
    const create = spyOn(fakeBrowser.tabs, 'create').mockImplementation(async () => {
      // Marked before it opens: a worker stopped at this moment does not open it twice either.
      expect(await fakeBrowser.storage.local.get('welcomeShown')).toEqual({ welcomeShown: true });
      return tab(9);
    });
    startWorker();
    for (let time = 0; time < 2; time++) {
      await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
      await flush();
    }
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('opens when the storage cannot be read', async () => {
    vi.spyOn(fakeBrowser.storage.local, 'get').mockRejectedValue(new Error('storage'));
    const create = spyOn(fakeBrowser.tabs, 'create').mockResolvedValue(tab(9));
    startWorker();
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
    await flush();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('never opens after an update of the extension or of the browser', async () => {
    const create = spyOn(fakeBrowser.tabs, 'create').mockResolvedValue(tab(9));
    startWorker();
    for (const reason of ['update', 'chrome_update', 'shared_module_update'] as const) {
      await fakeBrowser.runtime.onInstalled.trigger({ reason });
    }
    await flush();
    expect(create).not.toHaveBeenCalled();
    // The rest of the work is done all the same.
    expect(enable).toHaveBeenCalledWith(1);
  });

  it('does not matter when no window can show it', async () => {
    spyOn(fakeBrowser.tabs, 'create').mockRejectedValue(new Error('No current window'));
    startWorker();
    await fakeBrowser.runtime.onInstalled.trigger({ reason: 'install' });
    await flush();
    expect(enable).toHaveBeenCalledWith(1);
  });
});
