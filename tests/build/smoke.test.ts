/**
 * Build output smoke test: validates the three MV3 extensions produced by `npm run build:all`
 * (or `npm run zip`). Run it with `npm run test:build`; `npm test` leaves it out because it needs
 * a build first.
 *
 * Does not launch a browser (extension loading requires non-headless mode and a display).
 * Instead it checks that each build has a valid manifest for its store, that the build is not stale
 * (manifest version equals package.json), every file it references exists, the locales match, and
 * network primitives appear only in the chunk that bundles the optional remote AI provider.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const OUTPUT_DIR = resolve(ROOT, '.output');
const LOCALES_SRC = resolve(ROOT, 'public/_locales');
const SRC_DIR = resolve(ROOT, 'src');
const PACKAGE = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as { version: string };

const TARGETS = ['chrome-mv3', 'edge-mv3', 'firefox-mv3'] as const;
type Target = (typeof TARGETS)[number];

const SUPPORTED_HOSTS = [
  'eur-lex.europa.eu',
  'www.cssf.lu',
  'www.eba.europa.eu',
  'www.enisa.europa.eu',
  'www.abbl.lu',
  'www.bis.org',
];

/**
 * A string literal that only src/ai/remote.ts contains (checked below). It marks the one chunk that
 * bundles the remote provider, the only code allowed to touch the network.
 */
const REMOTE_MARKER = 'anthropic-dangerous-direct-browser-access';
const REMOTE_MODULE = resolve(SRC_DIR, 'ai/remote.ts');

const NETWORK_PRIMITIVES: readonly [string, RegExp][] = [
  ['fetch(', /\bfetch\s*\(/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['EventSource', /\bEventSource\b/],
  ['sendBeacon', /\bsendBeacon\b/],
];

interface Manifest {
  manifest_version: number;
  name: string;
  short_name?: string;
  description: string;
  version: string;
  default_locale: string;
  permissions: string[];
  host_permissions: string[];
  icons: Record<string, string>;
  action: { default_title: string; default_icon: Record<string, string> };
  background: { service_worker?: string; scripts?: string[] };
  options_ui: { page: string };
  side_panel?: { default_path: string };
  sidebar_action?: { default_panel: string; default_title?: string };
  content_scripts: { matches: string[]; js: string[] }[];
  minimum_chrome_version?: string;
  browser_specific_settings?: {
    gecko?: {
      id?: string;
      strict_min_version?: string;
      data_collection_permissions?: { required?: string[]; optional?: string[] };
    };
  };
}

type Messages = Record<string, { message: string } | undefined>;

function buildDir(target: Target): string {
  return resolve(OUTPUT_DIR, target);
}

function readManifest(target: Target): Manifest {
  return JSON.parse(readFileSync(resolve(buildDir(target), 'manifest.json'), 'utf8')) as Manifest;
}

function buildExists(target: Target, path: string): boolean {
  return existsSync(resolve(buildDir(target), path.replace(/^\//, '')));
}

/** Every file under `dir`, as absolute paths. */
function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = resolve(dir, entry.name);
    return entry.isDirectory() ? listFiles(full) : [full];
  });
}

function localeNames(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function readMessages(dir: string, locale: string): Messages {
  return JSON.parse(readFileSync(resolve(dir, locale, 'messages.json'), 'utf8')) as Messages;
}

/** Panel page of the target: side_panel on Chromium, sidebar_action on Firefox. */
function panelPage(manifest: Manifest): string | undefined {
  return manifest.side_panel?.default_path ?? manifest.sidebar_action?.default_panel;
}

describe('remote module marker', () => {
  it('appears in src/ai/remote.ts and in no other source file', () => {
    const holders = listFiles(SRC_DIR).filter((file) => readFileSync(file, 'utf8').includes(REMOTE_MARKER));
    expect(holders.map((file) => relative(ROOT, file))).toEqual([relative(ROOT, REMOTE_MODULE)]);
  });
});

describe.each(TARGETS)('%s build output', (target) => {
  const isFirefox = target === 'firefox-mv3';

  it('has a manifest.json', () => {
    expect(buildExists(target, 'manifest.json'), `${target}: run npm run build:all first`).toBe(true);
  });

  it('is MV3 with the expected metadata and the package.json version (not a stale build)', () => {
    const m = readManifest(target);
    expect(m.manifest_version).toBe(3);
    // AMO and Edge Add-ons cap the name at 45 characters: only Chrome gets the long name.
    expect(m.name).toBe(target === 'chrome-mv3' ? '__MSG_extName__' : '__MSG_extNameShort__');
    expect(m.short_name).toBe('ZeRegLens');
    expect(m.description).toBe('__MSG_extDescription__');
    expect(m.default_locale).toBe('en');
    expect(m.version).toBe(PACKAGE.version);
  });

  it('requests only the documented permissions', () => {
    const m = readManifest(target);
    // `sidePanel` only exists on Chromium: Firefox has sidebar_action instead.
    expect([...m.permissions].sort()).toEqual(
      isFirefox ? ['scripting', 'storage'] : ['scripting', 'sidePanel', 'storage'],
    );
    expect(m.host_permissions.length).toBeGreaterThan(0);
    for (const host of m.host_permissions) {
      expect(host).toMatch(/^https:\/\//);
    }
  });

  it('every __MSG_*__ reference in the manifest exists in every built locale', () => {
    const raw = readFileSync(resolve(buildDir(target), 'manifest.json'), 'utf8');
    const keys = [...new Set([...raw.matchAll(/__MSG_(\w+)__/g)].map((match) => match[1] ?? ''))];
    expect(keys).toContain('extDescription');
    const locales = resolve(buildDir(target), '_locales');
    for (const locale of localeNames(locales)) {
      const messages = readMessages(locales, locale);
      for (const key of keys) expect(messages[key]?.message, `${locale}/${key}`).toBeTruthy();
    }
  });

  it('every icon file exists', () => {
    const m = readManifest(target);
    for (const path of [...Object.values(m.icons), ...Object.values(m.action.default_icon)]) {
      expect(buildExists(target, path), path).toBe(true);
    }
  });

  it('background script exists', () => {
    const m = readManifest(target);
    // Chromium runs a service worker; Firefox MV3 runs background scripts.
    const scripts = isFirefox ? (m.background.scripts ?? []) : [m.background.service_worker ?? ''];
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) expect(buildExists(target, script), script).toBe(true);
  });

  it('panel and options HTML files exist', () => {
    const m = readManifest(target);
    const panel = panelPage(m);
    expect(panel).toBe('sidepanel.html');
    expect(buildExists(target, panel ?? '')).toBe(true);
    expect(buildExists(target, m.options_ui.page)).toBe(true);
  });

  it('every script and stylesheet referenced by the HTML pages exists', () => {
    for (const page of ['sidepanel.html', 'options.html']) {
      const html = readFileSync(resolve(buildDir(target), page), 'utf8');
      const references = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((match) => match[1] ?? '');
      expect(
        references.some((path) => path.endsWith('.js')),
        page,
      ).toBe(true);
      for (const path of references) expect(buildExists(target, path), `${page}: ${path}`).toBe(true);
    }
    expect(readFileSync(resolve(buildDir(target), 'sidepanel.html'), 'utf8')).toMatch(/href="\/[^"]+\.css"/);
  });

  it('content script files exist', () => {
    const m = readManifest(target);
    for (const cs of m.content_scripts) {
      for (const js of cs.js) {
        expect(buildExists(target, js), js).toBe(true);
      }
    }
  });

  it('all source locales are in the build, with the same keys', () => {
    const builtLocales = resolve(buildDir(target), '_locales');
    expect(localeNames(builtLocales)).toEqual(localeNames(LOCALES_SRC));
    for (const locale of localeNames(LOCALES_SRC)) {
      const source = Object.keys(readMessages(LOCALES_SRC, locale)).sort();
      expect(Object.keys(readMessages(builtLocales, locale)).sort(), locale).toEqual(source);
    }
  });

  it('no file exceeds 5 MB (store limit is 10 MB total)', () => {
    for (const file of listFiles(buildDir(target))) {
      expect(statSync(file).size, file).toBeLessThan(5 * 1024 * 1024);
    }
  });

  it('network primitives appear only in the chunk that bundles src/ai/remote.ts', () => {
    const scripts = listFiles(buildDir(target)).filter((file) => file.endsWith('.js'));
    expect(scripts.length).toBeGreaterThan(0);
    const remoteChunks = scripts.filter((file) => readFileSync(file, 'utf8').includes(REMOTE_MARKER));
    expect(remoteChunks, 'exactly one chunk bundles src/ai/remote.ts').toHaveLength(1);
    for (const file of scripts) {
      if (remoteChunks.includes(file)) continue;
      const code = readFileSync(file, 'utf8');
      const found = NETWORK_PRIMITIVES.filter(([, pattern]) => pattern.test(code)).map(([name]) => name);
      expect(found, relative(OUTPUT_DIR, file)).toEqual([]);
    }
  });

  it('content script matches only the six supported hosts', () => {
    const m = readManifest(target);
    const hosts = new Set(
      m.content_scripts.flatMap((cs) => cs.matches.map((p) => new URL(p.replace('/*', '/')).hostname)),
    );
    expect([...hosts].sort()).toEqual([...SUPPORTED_HOSTS].sort());
  });

  if (isFirefox) {
    it('has the Gecko settings: add-on id, minimum version, data collection permissions', () => {
      const m = readManifest(target);
      expect(m.browser_specific_settings?.gecko).toEqual({
        id: 'zereglens@sitraka.lu',
        strict_min_version: '142.0',
        // Nothing by default; the optional remote AI provider asks for websiteContent at activation.
        data_collection_permissions: { required: ['none'], optional: ['websiteContent'] },
      });
      expect(m.minimum_chrome_version).toBeUndefined();
    });

    it('opens a sidebar titled with the short name, and has no Chromium side panel', () => {
      const m = readManifest(target);
      expect(m.sidebar_action?.default_title).toBe('__MSG_extNameShort__');
      expect(m.side_panel).toBeUndefined();
      expect(m.background.service_worker).toBeUndefined();
    });
  } else {
    it('targets Chromium 140+ with a side panel and no Gecko settings', () => {
      const m = readManifest(target);
      expect(m.minimum_chrome_version).toBe('140');
      expect(m.side_panel?.default_path).toBe('sidepanel.html');
      expect(m.sidebar_action).toBeUndefined();
      expect(m.browser_specific_settings).toBeUndefined();
    });
  }
});
