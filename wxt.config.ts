import { resolve } from 'node:path';
import preact from '@preact/preset-vite';
import { defineConfig } from 'wxt';
import { HOST_MATCH_PATTERNS } from './src/adapters/hosts';

const ICONS = {
  16: 'icon/16.png',
  32: 'icon/32.png',
  48: 'icon/48.png',
  96: 'icon/96.png',
  128: 'icon/128.png',
};

// See docs/PERMISSIONS.md: every entry is justified there, nothing else may be added without it.
const PERMISSIONS = ['storage', 'scripting'];

export default defineConfig({
  srcDir: 'src',
  // Explicit imports only: easier to read, easier to audit.
  imports: false,
  // Manifest V3 on every target. WXT would default Firefox to MV2.
  manifestVersion: 3,
  targetBrowsers: ['chrome', 'edge', 'firefox'],
  alias: {
    '@data': resolve('data'),
  },
  vite: () => ({
    plugins: [preact()],
  }),
  zip: {
    name: 'zereglens',
    // The sources archive lets a Mozilla reviewer rebuild the extension. Fixtures are third-party pages
    // that are only needed by the tests, and they weigh 15 MB.
    excludeSources: ['tests/fixtures/**', 'coverage/**', 'docs/img/**'],
  },
  hooks: {
    // WXT derives the Firefox sidebar title from the <title> of the HTML entrypoint. Localise it.
    'build:manifestGenerated': (_wxt, manifest) => {
      const sidebar = (manifest as { sidebar_action?: { default_title?: string } }).sidebar_action;
      if (sidebar) sidebar.default_title = '__MSG_extName__';
    },
  },
  manifest: ({ browser }) => {
    const isFirefox = browser === 'firefox';
    return {
      name: '__MSG_extName__',
      short_name: 'ZeRegLens',
      description: '__MSG_extDescription__',
      default_locale: 'en',
      // `sidePanel` only exists on Chromium. Firefox gets a `sidebar_action` instead.
      permissions: isFirefox ? PERMISSIONS : ['sidePanel', ...PERMISSIONS],
      host_permissions: HOST_MATCH_PATTERNS,
      // No popup: the toolbar button opens the side panel. WXT emits no `action` key unless asked.
      action: {
        default_title: '__MSG_actionTitle__',
        default_icon: ICONS,
      },
      ...(isFirefox
        ? {
            browser_specific_settings: {
              gecko: {
                id: 'zereglens@sitraka.lu',
                // data_collection_permissions needs Firefox 140 on desktop and 142 on Android.
                strict_min_version: '142.0',
                data_collection_permissions: {
                  // Nothing is ever transmitted by default. The optional remote AI provider sends page
                  // excerpts to the endpoint typed by the user: Firefox asks for that consent at runtime.
                  required: ['none'],
                  optional: ['websiteContent'],
                },
              },
            },
          }
        : {
            // sidePanel.open() needs 116. The built-in AI APIs (138+) are feature-detected at runtime,
            // so an older Chrome still gets every non-AI feature.
            minimum_chrome_version: '116',
          }),
    };
  },
});
