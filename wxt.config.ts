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
    build: {
      // Every supported browser has native modulepreload. Vite's polyfill would only add dead code with
      // a fetch() call outside the two files that may make one, src/ai/remote.ts and
      // src/pdf/download.ts (tests/build/smoke.test.ts checks every bundle for that).
      modulePreload: { polyfill: false },
    },
  }),
  zip: {
    name: 'zereglens',
    // The sources archive lets a Mozilla reviewer rebuild the extension (npm ci, then npm run build:firefox).
    // An allowlist, because WXT globs the file system, not git: an untracked file at the root would ship too.
    // WXT also leaves out dotfiles, test files, node_modules and .output/.
    includeSources: [
      'src/**',
      'public/**',
      'data/**',
      'scripts/**',
      // make-icons.mjs renders the PNG icons from it.
      'assets/icon.svg',
      'docs/**',
      'package.json',
      'package-lock.json',
      'tsconfig.json',
      'wxt.config.ts',
      'eslint.config.js',
      'vitest.config.ts',
      'README.md',
      'LICENSE',
      'CHANGELOG.md',
    ],
    // Never in the archive, even if the allowlist grows: internal notes, store mock-ups, test fixtures
    // (third-party pages, 15 MB) and coverage reports.
    excludeSources: [
      'research_notes/**',
      'reports/**',
      'store-screenshots/**',
      'assets/promo-small.html',
      'tests/fixtures/**',
      'coverage/**',
    ],
  },
  hooks: {
    // WXT derives the Firefox sidebar title from the <title> of the HTML entrypoint. Localise it, with the
    // short name: the long Chrome name does not fit the Firefox sidebar header.
    'build:manifestGenerated': (_wxt, manifest) => {
      const sidebar = (manifest as { sidebar_action?: { default_title?: string } }).sidebar_action;
      if (sidebar) sidebar.default_title = '__MSG_extNameShort__';
    },
  },
  manifest: ({ browser }) => {
    const isFirefox = browser === 'firefox';
    return {
      // AMO and Edge Add-ons accept at most 45 characters: the long name is for Chrome only.
      name: browser === 'chrome' ? '__MSG_extName__' : '__MSG_extNameShort__',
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
                  // By default, everything is processed locally. The optional remote AI provider sends the
                  // text of the summarized article to the endpoint the user typed: the activation click
                  // requests websiteContent at runtime, and the provider refuses to send without it.
                  required: ['none'],
                  optional: ['websiteContent'],
                },
              },
            },
          }
        : {
            // Two floors: sidePanel.open() needs 116, and storage.local.setAccessLevel (TRUSTED_CONTEXTS)
            // needs 140, the first version that accepts it on storage.local; the privacy docs rely on
            // that restriction. The built-in AI APIs (138+) are feature-detected at runtime.
            minimum_chrome_version: '140',
          }),
    };
  },
});
