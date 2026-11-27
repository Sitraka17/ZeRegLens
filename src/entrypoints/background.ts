import { browser, type Browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { HOST_MATCH_PATTERNS } from '@/adapters/hosts';
import { getSidebarAction } from '@/core/browser-compat';
import { restrictStorageToTrustedContexts } from '@/core/storage';
import { isSupportedUrl } from '@/core/urls';

/**
 * Service worker. Two jobs:
 *
 * 1. Keep extension storage out of reach of the content scripts. storage.local holds the settings,
 *    the optional remote API key included, and by default every context of the extension can read it,
 *    content scripts running inside third-party pages too. On Chrome and Edge (140 or later, the
 *    manifest minimum) it is restricted to trusted contexts (the side panel, the settings page and this
 *    worker) on install, on startup and each time the worker starts. The content script does not need storage: the panel sends it what it needs.
 *
 * 2. Make the toolbar button and the side panel available on supported pages and nowhere else.
 *    No `tabs` permission is needed: `tab.url` is only populated for hosts listed in `host_permissions`,
 *    which is exactly the question being asked ("is this a supported site?").
 *    Firefox lets users withhold those host permissions. Every URL is then hidden, so the button is
 *    enabled everywhere: it opens the sidebar, which shows the screen that asks for site access.
 */
export default defineBackground(() => {
  const firefox = isFirefoxBuild();
  const hasSidePanel = !firefox;

  async function applyToTab(tabId: number, url: string | undefined, hostAccess?: boolean): Promise<void> {
    const available = isSupportedUrl(url) || (firefox && !(hostAccess ?? (await hasHostAccess())));
    try {
      await (available ? browser.action.enable(tabId) : browser.action.disable(tabId));
      if (hasSidePanel) {
        await browser.sidePanel.setOptions(
          available ? { tabId, path: 'sidepanel.html', enabled: true } : { tabId, enabled: false },
        );
      }
    } catch {
      // The tab was closed in the meantime.
    }
  }

  async function applyToAllTabs(): Promise<void> {
    // On Firefox without site access, no URL can be checked: the button stays usable everywhere.
    const hostAccess = firefox ? await hasHostAccess() : true;
    try {
      await (hostAccess ? browser.action.disable() : browser.action.enable());
    } catch {
      // The per-tab calls below still apply.
    }
    if (hasSidePanel) {
      try {
        // Off by default, switched on per tab: the panel never shows up on an unrelated site.
        await browser.sidePanel.setOptions({ enabled: false });
        await browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
      } catch {
        // The per-tab calls below still apply.
      }
    }
    const tabs = await browser.tabs.query({}).catch((): Browser.tabs.Tab[] => []);
    await Promise.all(tabs.flatMap((tab) => (tab.id === undefined ? [] : [applyToTab(tab.id, tab.url, hostAccess)])));
  }

  void restrictStorageToTrustedContexts();

  browser.runtime.onInstalled.addListener(() => {
    void restrictStorageToTrustedContexts();
    void applyToAllTabs();
  });
  browser.runtime.onStartup.addListener(() => {
    void restrictStorageToTrustedContexts();
    void applyToAllTabs();
  });

  browser.tabs.onUpdated.addListener((tabId: number, changeInfo: Browser.tabs.OnUpdatedInfo, tab: Browser.tabs.Tab) => {
    if (changeInfo.status === undefined && changeInfo.url === undefined) return;
    void applyToTab(tabId, tab.url);
  });

  // Site access granted or withdrawn (Firefox's about:addons, Chrome's extensions menu): the button
  // follows at once, without waiting for the next navigation.
  for (const event of [browser.permissions.onAdded, browser.permissions.onRemoved]) {
    try {
      event.addListener(() => void applyToAllTabs());
    } catch {
      // No permissions events here: install, startup and navigation still apply the state.
    }
  }

  if (firefox) {
    // Firefox has no sidePanel API. sidebarAction.toggle() must run inside the user gesture: no await before it.
    browser.action.onClicked.addListener(() => {
      void getSidebarAction()?.toggle();
    });
  }
});

/** True when every supported host is granted. Unknown counts as granted: the per-URL check then applies. */
async function hasHostAccess(): Promise<boolean> {
  try {
    return await browser.permissions.contains({ origins: HOST_MATCH_PATTERNS });
  } catch {
    return true;
  }
}

/**
 * True on the Firefox build. `import.meta.env.FIREFOX` is a boolean in the build but the string "true"
 * or "false" under Vitest, where "false" would be truthy: compare explicitly.
 */
function isFirefoxBuild(): boolean {
  const flag: unknown = import.meta.env.FIREFOX;
  return flag === true || flag === 'true';
}
