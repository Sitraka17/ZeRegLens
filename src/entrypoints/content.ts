import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { findAdapter } from '@/adapters';
import { HOST_MATCH_PATTERNS } from '@/adapters/hosts';
import { PageSession } from '@/content/session';
import { PANEL_PORT, isGetDocumentRequest, type PanelToContent } from '@/core/messages';
import { loadDisclosureAccepted, loadSettings } from '@/core/storage';

/**
 * Content script of the six supported sites.
 *
 * It stays idle until the side panel talks to it: no parsing at page load, nothing injected, and
 * nothing at all before the first-run disclosure is accepted. It makes no network request, ever.
 */
export default defineContentScript({
  matches: HOST_MATCH_PATTERNS,
  runAt: 'document_idle',
  main(ctx) {
    const session = new PageSession({
      adapter: findAdapter(location.href),
      dom: document,
      isDisclosureAccepted: loadDisclosureAccepted,
      arePageLinksEnabled: async () => (await loadSettings()).pageLinks,
    });

    browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
      if (!isGetDocumentRequest(message)) return false;
      void session.getDocument().then(sendResponse);
      return true; // the response is sent asynchronously
    });

    browser.runtime.onConnect.addListener((port) => {
      if (port.name !== PANEL_PORT) return;
      port.onMessage.addListener((message: unknown) => {
        session.handle(message as PanelToContent);
      });
      port.onDisconnect.addListener(() => {
        session.disconnect(port);
      });
      void session.connect(port);
    });

    // Extension updated, disabled or uninstalled: leave the page as we found it.
    ctx.onInvalidated(() => {
      session.teardown();
    });
  },
});
