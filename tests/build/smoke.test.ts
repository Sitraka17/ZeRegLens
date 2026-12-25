/**
 * Build output smoke test: validates the three MV3 extensions produced by `npm run build:all`
 * (or `npm run zip`). Run it with `npm run test:build`; `npm test` leaves it out because it needs
 * a build first.
 *
 * Does not launch a browser (extension loading requires non-headless mode and a display).
 * Instead it checks that each build has a valid manifest for its store, that the build is not stale
 * (manifest version equals package.json), every file it references exists, the locales match, and
 * network primitives appear only where they are expected: the chunk of the optional remote AI provider,
 * the chunk of the PDF downloader, and the unused network code of pdf.js, counted one by one.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../..');
const OUTPUT_DIR = resolve(ROOT, '.output');
const LOCALES_SRC = resolve(ROOT, 'public/_locales');
const SRC_DIR = resolve(ROOT, 'src');
const PACKAGE = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as {
  version: string;
  dependencies: Record<string, string>;
};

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
 * The only two source files allowed to touch the network. Each holds a string literal that no other file
 * contains (checked below): it marks the one chunk that bundles it.
 */
const NETWORK_MODULES = [
  { module: 'src/ai/remote.ts', marker: 'anthropic-dangerous-direct-browser-access' },
  { module: 'src/pdf/download.ts', marker: 'PDF download refused: not an https address of a supported site.' },
] as const;

/**
 * pdf.js can load a file from an address. ZeRegLens never asks it to (checked below: it gets bytes), but the
 * code is in the library. The counts are those of the pinned version: a new one, or anything else added to
 * that chunk, fails the test and has to be looked at.
 */
const PDFJS_MARKER = 'No "GlobalWorkerOptions.workerSrc" specified.';
const PDFJS_PRIMITIVES = { 'fetch(': 4, XMLHttpRequest: 3 };
const PDFJS_WORKER = resolve(ROOT, 'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs');

const NETWORK_PRIMITIVES: readonly [string, RegExp][] = [
  ['fetch(', /\bfetch\s*\(/g],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/g],
  ['WebSocket', /\bWebSocket\b/g],
  ['EventSource', /\bEventSource\b/g],
  ['sendBeacon', /\bsendBeacon\b/g],
];

/** How many times each network primitive appears in a script; the absent ones are left out. */
function networkPrimitives(code: string): Record<string, number> {
  const counts = NETWORK_PRIMITIVES.map(([name, pattern]) => [name, (code.match(pattern) ?? []).length] as const);
  return Object.fromEntries(counts.filter(([, count]) => count > 0));
}

/** Source without its comments, for the checks on what the code does. */
function readCode(file: string): string {
  return readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
}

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

describe('network code in the sources', () => {
  const sources = listFiles(SRC_DIR).filter((file) => /\.tsx?$/.test(file));
  const name = (file: string) => relative(ROOT, file);

  it('is in the two network modules and nowhere else', () => {
    const callers = sources.filter((file) => 'fetch(' in networkPrimitives(readCode(file))).map(name);
    expect(callers.sort()).toEqual(NETWORK_MODULES.map(({ module }) => module));
    expect(networkPrimitives(readCode(resolve(ROOT, 'src/pdf/download.ts')))).toEqual({ 'fetch(': 1 });
  });

  it.each(NETWORK_MODULES)('has a marker that only $module holds', ({ module, marker }) => {
    expect(sources.filter((file) => readFileSync(file, 'utf8').includes(marker)).map(name)).toEqual([module]);
  });

  it('downloads a PDF from one place: src/pdf/open.ts, called by the panel client on a click', () => {
    const users = (pattern: RegExp) => sources.filter((file) => pattern.test(readCode(file))).map(name);
    expect(users(/\bdownloadPdf\(/)).toEqual(['src/pdf/download.ts', 'src/pdf/open.ts']);
    expect(users(/import\([^)]*pdf\/open['"]\)/)).toEqual(['src/ui/panel-client.ts']);
  });

  it('gives pdf.js the bytes of the file, never an address', () => {
    const users = (pattern: RegExp) => sources.filter((file) => pattern.test(readCode(file))).map(name);
    expect(users(/(?<!typeof )import\('pdfjs-dist|^import (?!type ).*'pdfjs-dist/m)).toEqual(['src/pdf/pdfjs.ts']);
    expect(users(/\bpdfjs\.getDocument\(/)).toEqual(['src/pdf/extract.ts']);
    const call = /getDocument\(\{([\s\S]*?)\}\)/.exec(readCode(resolve(ROOT, 'src/pdf/extract.ts')))?.[1] ?? '';
    expect(call).toMatch(/\bdata: bytes\.slice\(\)/);
    expect(call).toMatch(/\buseWorkerFetch: false\b/);
    expect(call).not.toMatch(/\b(url|range|cMapUrl|standardFontDataUrl|wasmUrl|iccUrl)\b/);
  });
});

describe('third-party notices', () => {
  it('name the pinned versions and carry the full license of pdf.js', () => {
    const notices = readFileSync(resolve(ROOT, 'public/THIRD-PARTY-NOTICES.txt'), 'utf8');
    for (const [name, version] of Object.entries(PACKAGE.dependencies)) {
      expect(notices.toLowerCase()).toContain(`${name} ${version}`);
    }
    const license = readFileSync(resolve(ROOT, 'node_modules/pdfjs-dist/LICENSE'), 'utf8');
    expect(notices).toContain(license.trim());
  });

  it('name every component bundled in the pdf.js worker, so that an update that adds one fails here', () => {
    const notices = readFileSync(resolve(ROOT, 'public/THIRD-PARTY-NOTICES.txt'), 'utf8');
    const folder = resolve(ROOT, 'node_modules/pdfjs-dist');
    const worker = readFileSync(resolve(folder, 'legacy/build/pdf.worker.mjs'), 'utf8');
    const components = [...worker.matchAll(/\.\/external\/([\w.-]+)\//g)].map((match) => match[1] ?? '');
    expect([...new Set(components)].sort()).toEqual(['brotli', 'jbig2', 'openjpeg', 'qcms']);
    for (const name of components) expect(notices.toLowerCase()).toContain(name);
    expect(notices).toContain('Copyright (c) 2009, 2010, 2013-2016 by the Brotli Authors');
    for (const file of ['LICENSE_QCMS', 'LICENSE_PDFJS_OPENJPEG']) {
      expect(notices).toContain(readFileSync(resolve(folder, 'wasm', file), 'utf8').trim());
    }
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
    for (const page of ['sidepanel.html', 'options.html', 'welcome.html']) {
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

  it('has the welcome page that the background opens after an installation, made of packaged files only', () => {
    const html = readFileSync(resolve(buildDir(target), 'welcome.html'), 'utf8');
    expect(html).not.toMatch(/https?:/);
    const styles = [...html.matchAll(/href="(\/[^"]+\.css)"/g)].map((match) => match[1] ?? '');
    expect(styles.length).toBeGreaterThan(0);
    for (const path of styles) {
      expect(readFileSync(resolve(buildDir(target), `.${path}`), 'utf8'), path).not.toMatch(/https?:|url\(|@import/);
    }
    const m = readManifest(target);
    const [background] = isFirefox ? (m.background.scripts ?? []) : [m.background.service_worker];
    expect(readFileSync(resolve(buildDir(target), background ?? ''), 'utf8')).toContain('/welcome.html');
    // Not a page that a site could open or frame.
    expect(readFileSync(resolve(buildDir(target), 'manifest.json'), 'utf8')).not.toContain('web_accessible_resources');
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

  it('network primitives appear only in the two network chunks and in pdf.js', () => {
    const scripts = listFiles(buildDir(target)).filter((file) => /\.[cm]?js$/.test(file));
    expect(scripts.length).toBeGreaterThan(0);
    const codeOf = new Map(scripts.map((file) => [file, readFileSync(file, 'utf8')]));
    const holding = (marker: string) => scripts.filter((file) => codeOf.get(file)?.includes(marker));

    const [remote, download] = NETWORK_MODULES.map(({ module, marker }) => {
      const chunks = holding(marker);
      expect(chunks, `exactly one chunk bundles ${module}`).toHaveLength(1);
      return chunks[0];
    });
    expect(networkPrimitives(codeOf.get(remote ?? '') ?? '')).toEqual({ 'fetch(': 1 });
    expect(networkPrimitives(codeOf.get(download ?? '') ?? '')).toEqual({ 'fetch(': 1 });
    expect(download).not.toBe(remote);

    const workers = scripts.filter((file) => file.endsWith('.mjs'));
    expect(workers).toHaveLength(1);
    const [worker] = workers;
    expect(codeOf.get(worker ?? '') === readFileSync(PDFJS_WORKER, 'utf8'), 'the worker is the npm file').toBe(true);

    const [library, ...others] = holding(PDFJS_MARKER).filter((file) => file !== worker);
    expect(others).toEqual([]);
    expect(networkPrimitives(codeOf.get(library ?? '') ?? '')).toEqual(PDFJS_PRIMITIVES);

    for (const file of scripts) {
      if ([remote, download, worker, library].includes(file)) continue;
      expect(networkPrimitives(codeOf.get(file) ?? ''), relative(OUTPUT_DIR, file)).toEqual({});
    }
  });

  it('loads the PDF code on demand: no page or script refers to it at startup', () => {
    const html = readFileSync(resolve(buildDir(target), 'sidepanel.html'), 'utf8');
    expect(html).not.toMatch(/pdf|open-/);
  });

  it('carries the third-party notices', () => {
    expect(buildExists(target, 'THIRD-PARTY-NOTICES.txt')).toBe(true);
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
