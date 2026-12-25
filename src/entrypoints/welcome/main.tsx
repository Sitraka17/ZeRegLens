/**
 * Page opened once, after a first installation (src/entrypoints/background.ts): how to open the panel, how to
 * keep its button in view, and texts to start with. Everything on it is packaged with the extension; it reads
 * and stores nothing.
 */
import { render } from 'preact';
import { isFirefoxBuild } from '@/core/browser-compat';
import { t, uiLanguage } from '@/i18n';
import { StartList } from '@/ui/start-list';
// The look of the settings page: same colors, same width.
import '../options/options.css';
import './welcome.css';

export function WelcomePage() {
  const firefox = isFirefoxBuild();
  return (
    <main>
      <h1>{t('welcomeTitle')}</h1>
      <p>{t('welcomeIntro')}</p>
      <ol class="welcome-steps">
        <li>{t(firefox ? 'welcomeOpenSidebar' : 'welcomeOpenPanel')}</li>
        <li>{t(firefox ? 'welcomePinFirefox' : 'welcomePin')}</li>
      </ol>
      <h2>{t('welcomeTexts')}</h2>
      <StartList />
      <p class="welcome-note">{t('panelFooterDisclaimer')}</p>
    </main>
  );
}

const root = document.getElementById('app');
if (root) {
  document.documentElement.lang = uiLanguage();
  document.title = t('welcomeTitle');
  render(<WelcomePage />, root);
}
