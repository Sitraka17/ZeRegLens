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

/**
 * True on the Firefox build. `import.meta.env.FIREFOX` is a boolean in the build but the string "true"
 * or "false" under Vitest, where "false" would be truthy: compare explicitly.
 */
export function isFirefoxBuild(): boolean {
  const flag: unknown = import.meta.env.FIREFOX;
  return flag === true || flag === 'true';
}

export function getSidebarAction(): SidebarAction | undefined {
  return (browser as typeof browser & { sidebarAction?: SidebarAction }).sidebarAction;
}
