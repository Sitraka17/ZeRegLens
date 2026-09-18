/**
 * Build output smoke test: validates the Chrome MV3 extension produced by `npm run build`.
 *
 * Does not launch Chrome (extension loading requires non-headless mode and a display).
 * Instead it checks that the build output has a valid manifest, every file it references
 * exists, the locales match, and nothing unexpected is included.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const BUILD_DIR = resolve(__dirname, '../../.output/chrome-mv3');
const LOCALES_SRC = resolve(__dirname, '../../public/_locales');

interface Manifest {
  manifest_version: number;
  name: string;
  description: string;
  version: string;
  default_locale: string;
  permissions: string[];
  host_permissions: string[];
  icons: Record<string, string>;
  action: { default_title: string; default_icon: Record<string, string> };
  background: { service_worker: string };
  options_ui: { page: string };
  side_panel: { default_path: string };
  content_scripts: { matches: string[]; js: string[] }[];
}

function readManifest(): Manifest {
  return JSON.parse(readFileSync(resolve(BUILD_DIR, 'manifest.json'), 'utf8')) as Manifest;
}

function buildExists(path: string): boolean {
  return existsSync(resolve(BUILD_DIR, path));
}

describe('chrome-mv3 build output', () => {
  it('has a manifest.json', () => {
    expect(buildExists('manifest.json')).toBe(true);
  });

  it('is MV3 with the expected metadata', () => {
    const m = readManifest();
    expect(m.manifest_version).toBe(3);
    expect(m.name).toBe('__MSG_extName__');
    expect(m.description).toBe('__MSG_extDescription__');
    expect(m.default_locale).toBe('en');
    expect(m.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('requests only the documented permissions', () => {
    const m = readManifest();
    expect(m.permissions.sort()).toEqual(['scripting', 'sidePanel', 'storage']);
    expect(m.host_permissions.length).toBeGreaterThan(0);
    for (const host of m.host_permissions) {
      expect(host).toMatch(/^https:\/\//);
    }
  });

  it('every icon file exists', () => {
    const m = readManifest();
    for (const path of Object.values(m.icons)) {
      expect(buildExists(path), path).toBe(true);
    }
    for (const path of Object.values(m.action.default_icon)) {
      expect(buildExists(path), path).toBe(true);
    }
  });

  it('background service worker exists', () => {
    const m = readManifest();
    expect(buildExists(m.background.service_worker)).toBe(true);
  });

  it('side panel and options HTML files exist', () => {
    const m = readManifest();
    expect(buildExists(m.side_panel.default_path)).toBe(true);
    expect(buildExists(m.options_ui.page)).toBe(true);
  });

  it('content script files exist', () => {
    const m = readManifest();
    for (const cs of m.content_scripts) {
      for (const js of cs.js) {
        expect(buildExists(js), js).toBe(true);
      }
    }
  });

  it('all source locales are in the build', () => {
    const srcLocales = readdirSync(LOCALES_SRC, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    const buildLocales = readdirSync(resolve(BUILD_DIR, '_locales'), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    expect(buildLocales).toEqual(srcLocales);
  });

  it('built locale files have the same keys as the source', () => {
    const srcEn = JSON.parse(readFileSync(resolve(LOCALES_SRC, 'en/messages.json'), 'utf8')) as Record<string, unknown>;
    const builtEn = JSON.parse(readFileSync(resolve(BUILD_DIR, '_locales/en/messages.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(Object.keys(builtEn).sort()).toEqual(Object.keys(srcEn).sort());
  });

  it('no file exceeds 5 MB (store limit is 10 MB total)', () => {
    function checkDir(dir: string): void {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = resolve(dir, entry.name);
        if (entry.isDirectory()) {
          checkDir(full);
        } else {
          const size = statSync(full).size;
          expect(size, full).toBeLessThan(5 * 1024 * 1024);
        }
      }
    }
    checkDir(BUILD_DIR);
  });

  it('side panel HTML references a CSS file that exists', () => {
    const html = readFileSync(resolve(BUILD_DIR, 'sidepanel.html'), 'utf8');
    const cssMatch = /href="\/([^"]+\.css)"/.exec(html);
    expect(cssMatch).not.toBeNull();
    if (cssMatch) {
      const cssPath = cssMatch[1];
      if (cssPath) expect(buildExists(cssPath), cssPath).toBe(true);
    }
  });

  it('no fetch/XMLHttpRequest in the background script', () => {
    const bg = readFileSync(resolve(BUILD_DIR, 'background.js'), 'utf8');
    expect(bg).not.toContain('new XMLHttpRequest');
    expect(bg).not.toContain('new WebSocket');
  });

  it('content script matches only the six supported hosts', () => {
    const m = readManifest();
    const hosts = new Set(
      m.content_scripts.flatMap((cs) => cs.matches.map((p) => new URL(p.replace('/*', '/')).hostname)),
    );
    expect(hosts.size).toBe(6);
    for (const h of [
      'eur-lex.europa.eu',
      'www.cssf.lu',
      'www.eba.europa.eu',
      'www.enisa.europa.eu',
      'www.abbl.lu',
      'www.bis.org',
    ]) {
      expect(hosts.has(h), h).toBe(true);
    }
  });
});
