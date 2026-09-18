import { browser, type Browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { getSidebarAction } from '@/core/browser-compat';
import { isSupportedUrl } from '@/core/urls';

/**
 * Service worker. Its only job: make the toolbar button and the side panel available on supported
 * pages and nowhere else.
 *
 * No `tabs` permission is needed: `tab.url` is only populated for hosts listed in `host_permissions`,
 * which is exactly the question being asked ("is this a supported site?").
 */
export default defineBackground(() => {
  const hasSidePanel = !import.meta.env.FIREFOX;

  async function applyToTab(tabId: number, url: string | undefined): Promise<void> {
    const supported = isSupportedUrl(url);
    try {
      await (supported ? browser.action.enable(tabId) : browser.action.disable(tabId));
      if (hasSidePanel) {
        await browser.sidePanel.setOptions(
          supported ? { tabId, path: 'sidepanel.html', enabled: true } : { tabId, enabled: false },
        );
      }
    } catch {
      // The tab was closed in the meantime.
    }
  }

  async function applyToAllTabs(): Promise<void> {
    await browser.action.disable();
    if (hasSidePanel) {
      // Off by default, switched on per tab: the panel never shows up on an unrelated site.
      await browser.sidePanel.setOptions({ enabled: false });
      await browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    }
    const tabs = await browser.tabs.query({});
    await Promise.all(tabs.flatMap((tab) => (tab.id === undefined ? [] : [applyToTab(tab.id, tab.url)])));
  }

  browser.runtime.onInstalled.addListener(() => void applyToAllTabs());
  browser.runtime.onStartup.addListener(() => void applyToAllTabs());

  browser.tabs.onUpdated.addListener((tabId: number, changeInfo: Browser.tabs.OnUpdatedInfo, tab: Browser.tabs.Tab) => {
    if (changeInfo.status === undefined && changeInfo.url === undefined) return;
    void applyToTab(tabId, tab.url);
  });

  if (import.meta.env.FIREFOX) {
    // Firefox has no sidePanel API. sidebarAction.toggle() must run inside the user gesture: no await before it.
    browser.action.onClicked.addListener(() => {
      void getSidebarAction()?.toggle();
    });
  }
});
