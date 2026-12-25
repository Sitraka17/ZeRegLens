import { t, uiLanguage } from '@/i18n';
import { startTexts } from './start-texts';
import './start-list.css';

/**
 * Texts to open, on the start screen of the panel and on the welcome page. With `open`, a click calls it (the
 * panel shows the text in its own tab); without it, the links open a new tab.
 */
export function StartList({ open }: { open?: (url: string) => void }) {
  const language = uiLanguage();
  return (
    <ul class="start-list">
      {startTexts(language).map((text) => (
        <li key={text.url}>
          <a
            class="start-text"
            href={text.url}
            target="_blank"
            rel="noopener noreferrer"
            hreflang={text.language}
            onClick={(e: MouseEvent) => {
              // With a modifier, the browser opens the link where the reader asks for it.
              if (!open || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              open(text.url);
            }}
          >
            <span class="start-name">{text.name}</span>
            <span class="start-publisher">
              {text.language === language ? text.publisher : `${text.publisher} (${text.language.toUpperCase()})`}
            </span>
            <span class="start-about">{text.about}</span>
            {!open && <span class="sr-only">{t('opensNewTab')}</span>}
          </a>
        </li>
      ))}
    </ul>
  );
}
