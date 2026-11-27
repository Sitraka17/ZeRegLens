import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { findAdapter } from '@/adapters';
import { HOST_MATCH_PATTERNS } from '@/adapters/hosts';
import { PageSession } from '@/content/session';
import { PANEL_PORT, isGetDocumentRequest, isPanelToContent } from '@/core/messages';

/**
 * Content script of the six supported sites.
 *
 * It stays idle until the side panel talks to it: no parsing at page load, nothing injected, and
 * nothing at all before the panel says the first-run disclosure was accepted. It makes no network
 * request, and it never reads extension storage: the background restricts storage.local to trusted
 * contexts, and the panel sends the two things this script needs (the disclosure state with each
 * document request, the page links preference over the port).
 */
export default defineContentScript({
  matches: HOST_MATCH_PATTERNS,
  runAt: 'document_idle',
  main(ctx) {
    const session = new PageSession({
      adapter: findAdapter(location.href),
      dom: document,
    });

    browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
      if (!isGetDocumentRequest(message)) return false;
      sendResponse(session.getDocument(message));
      return false; // answered synchronously
    });

    browser.runtime.onConnect.addListener((port) => {
      if (port.name !== PANEL_PORT) return;
      port.onMessage.addListener((message: unknown) => {
        if (isPanelToContent(message)) session.handle(message);
      });
      port.onDisconnect.addListener(() => {
        session.disconnect(port);
      });
      session.connect(port);
    });

    // Extension updated, disabled or uninstalled: leave the page as we found it.
    ctx.onInvalidated(() => {
      session.teardown();
    });
  },
});
