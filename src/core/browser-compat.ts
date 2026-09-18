import { browser } from 'wxt/browser';

/**
 * Firefox-only API. `wxt/browser` types are generated from @types/chrome, so
 * `browser.sidebarAction` does not exist on them: this is the one typed escape hatch.
 */
export interface SidebarAction {
  toggle(): Promise<void>;
  open(): Promise<void>;
  close(): Promise<void>;
}

export function getSidebarAction(): SidebarAction | undefined {
  return (browser as typeof browser & { sidebarAction?: SidebarAction }).sidebarAction;
}
