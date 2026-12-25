/** The page opened once after the installation (src/entrypoints/welcome), rendered into happy-dom. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { WelcomePage } from '@/entrypoints/welcome/main';
import { startTexts } from '@/ui/start-texts';
import { fakeGetMessage } from '../setup';

let container: HTMLElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('en-GB');
});

afterEach(() => {
  render(null, container);
  container.remove();
  vi.unstubAllEnvs();
});

function show(): void {
  void act(() => {
    render(<WelcomePage />, container);
  });
}

const steps = () => [...container.querySelectorAll('.welcome-steps li')].map((step) => step.textContent);

describe('welcome page', () => {
  it('says how to open the panel and pin the button on Chrome and Edge', () => {
    show();
    expect(container.querySelector('h1')?.textContent).toBe(fakeGetMessage('welcomeTitle'));
    expect(steps()).toEqual([fakeGetMessage('welcomeOpenPanel'), fakeGetMessage('welcomePin')]);
  });

  it('says how to open the sidebar on Firefox', () => {
    vi.stubEnv('FIREFOX', 'true');
    show();
    expect(steps()).toEqual([fakeGetMessage('welcomeOpenSidebar'), fakeGetMessage('welcomePinFirefox')]);
  });

  it('lists the texts of the start screen as links that open a new tab', () => {
    show();
    const links = [...container.querySelectorAll<HTMLAnchorElement>('a')];
    expect(links.map((link) => link.href)).toEqual(startTexts('en').map((text) => text.url));
    for (const link of links) {
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
      expect(link.querySelector('.sr-only')?.textContent).toBe(fakeGetMessage('opensNewTab'));
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      let prevented = true;
      container.addEventListener(
        'click',
        (e) => {
          prevented = e.defaultPrevented;
          e.preventDefault();
        },
        { once: true },
      );
      link.dispatchEvent(event);
      expect(prevented).toBe(false);
    }
  });

  it('uses no remote file', () => {
    show();
    expect(container.querySelector('img, iframe, script, link, video')).toBeNull();
    const folder = resolve(__dirname, '../../src/entrypoints/welcome');
    for (const file of ['index.html', 'welcome.css', '../options/options.css', '../../ui/start-list.css']) {
      expect(readFileSync(resolve(folder, file), 'utf8'), file).not.toMatch(/https?:|url\(|@import/);
    }
  });
});
