/**
 * Firefox data collection permission "websiteContent", declared as optional in wxt.config.ts
 * (browser_specific_settings.gecko.data_collection_permissions).
 *
 * The remote provider sends the text of an article to the endpoint the user typed: for Firefox, that
 * is website content leaving the extension. Optional data collection permissions are not granted at
 * install: the user grants them from a click (permissions.request) or in about:addons, and can take
 * them back there at any time. So on Firefox builds the remote provider checks this permission before
 * every send, on top of the in-extension activation.
 *
 * Neither @wxt-dev/browser nor @types/chrome declare `data_collection` yet: hence the casts.
 * The source stays ASCII.
 */
import { browser } from 'wxt/browser';

const WEBSITE_CONTENT = { data_collection: ['websiteContent'] };

/**
 * True on the Firefox build, the only browser with data collection permissions.
 * `import.meta.env.FIREFOX` is a boolean in the build but the string "true" or "false" under Vitest,
 * where "false" would be truthy: compare explicitly.
 */
export const DATA_COLLECTION_BUILD: boolean = isFirefoxBuild();

function isFirefoxBuild(): boolean {
  const flag: unknown = import.meta.env.FIREFOX;
  return flag === true || flag === 'true';
}

/**
 * Asks Firefox for the websiteContent permission. Call it as the FIRST statement of the click
 * handler of the activation button, with nothing awaited before it: Firefox only shows its prompt
 * during the user activation of the click. Resolves to true when the permission is granted.
 */
export function requestWebsiteContentPermission(): Promise<boolean> {
  let request: Promise<boolean>;
  try {
    request = browser.permissions.request(WEBSITE_CONTENT as never);
  } catch (error) {
    request = Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }
  return request.catch(async () => !(await knowsDataCollection()));
}

/** True when the websiteContent permission is granted, or when this browser has no data collection permissions. */
export async function hasWebsiteContentPermission(): Promise<boolean> {
  try {
    return await browser.permissions.contains(WEBSITE_CONTENT as never);
  } catch {
    // A browser without data collection permissions rejects the unknown key: there, the
    // in-extension activation is the only gate (the fallback Mozilla documents).
    return !(await knowsDataCollection());
  }
}

/** Whether the permissions API of this browser knows `data_collection`. When it cannot tell: yes, so nothing is sent. */
async function knowsDataCollection(): Promise<boolean> {
  try {
    const all = (await browser.permissions.getAll()) as object;
    return 'data_collection' in all;
  } catch {
    return true;
  }
}
