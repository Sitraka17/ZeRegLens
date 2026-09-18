import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { getSidebarAction } from '@/core/browser-compat';

export default defineBackground(() => {
  if (import.meta.env.FIREFOX) {
    // Firefox has no sidePanel API. sidebarAction.toggle() must run inside the user gesture.
    browser.action.onClicked.addListener(() => {
      void getSidebarAction()?.toggle();
    });
  } else {
    browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error: unknown) => {
      console.error('[ZeRegLens] setPanelBehavior failed', error);
    });
  }
});
