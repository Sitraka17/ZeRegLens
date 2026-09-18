/**
 * Heading-driven parser for pages that are not structured legal text: publication landing pages,
 * guidelines summaries, news articles. Every heading of the main content starts a unit; the text
 * before the first heading becomes an introduction unit.
 *
 * Site adapters call this with their own container and exclusions, then enrich the result.
 */
import type { Article } from '../core/model';
import { cleanText } from './dom-utils';
import type { ElementSink } from './types';

export interface HeadingSectionsOptions {
  /** Elements that start a unit. */
  headingSelector?: string;
  /** Elements to skip entirely (navigation, share buttons, related content...). */
  exclude?: string;
  /** Title given to the text found before the first heading. No introduction unit when omitted. */
  introTitle?: string;
  /** Units whose text is shorter than this are dropped (decorative headings). */
  minTextLength?: number;
  sink?: ElementSink;
}

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME', 'BUTTON', 'SELECT', 'FORM']);
const INLINE_TAGS = new Set([
  'A',
  'ABBR',
  'B',
  'CITE',
  'CODE',
  'EM',
  'I',
  'MARK',
  'Q',
  'S',
  'SMALL',
  'SPAN',
  'STRONG',
  'SUB',
  'SUP',
  'TIME',
  'U',
]);

/** "3.2 Title", "3.2. Title", "Article 5 Title", "Principle 3: Title", "Annex II - Title". */
const NUMBERED_HEADING =
  /^(?:(article|principle|principe|section|chapter|chapitre|annex|annexe|part|partie|guideline|orientation)\s+)?((?:\d+(?:\.\d+)*[a-z]?)|[IVXLC]+)(?:[.:)]|\s+[-\u2013]|\s)\s*(.*)$/i;

interface Draft {
  heading: Element | null;
  headingText: string;
  lines: string[];
  current: string;
}

export function parseHeadingSections(root: Element, options: HeadingSectionsOptions = {}): Article[] {
  const headingSelector = options.headingSelector ?? 'h2, h3, h4';
  const minTextLength = options.minTextLength ?? 1;
  const drafts: Draft[] = [];
  let draft: Draft = { heading: null, headingText: options.introTitle ?? '', lines: [], current: '' };

  const flushLine = (): void => {
    const line = cleanText(draft.current);
    if (line) draft.lines.push(line);
    draft.current = '';
  };

  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      draft.current += node.nodeValue ?? '';
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const tag = element.tagName.toUpperCase();
    if (SKIPPED_TAGS.has(tag)) return;
    if (options.exclude && element.matches(options.exclude)) return;
    if (element.matches(headingSelector)) {
      flushLine();
      drafts.push(draft);
      draft = { heading: element, headingText: cleanText(element.textContent), lines: [], current: '' };
      return;
    }
    const inline = INLINE_TAGS.has(tag);
    if (!inline) flushLine();
    for (const child of Array.from(element.childNodes)) walk(child);
    if (!inline) flushLine();
  };
  walk(root);
  flushLine();
  drafts.push(draft);

  const articles: Article[] = [];
  let sequence = 0;
  for (const item of drafts) {
    const text = item.lines.join('\n');
    if (item.heading === null && (options.introTitle === undefined || text.length < minTextLength)) continue;
    if (item.heading !== null && item.headingText === '') continue;
    if (item.heading !== null && text.length < minTextLength) continue;

    let id: string;
    let number: string;
    let label: string;
    let title: string | undefined = item.headingText || undefined;
    if (item.heading === null) {
      id = 'sec-intro';
      number = '0';
      label = '\u00a7';
    } else {
      sequence += 1;
      const numbered = NUMBERED_HEADING.exec(item.headingText);
      const printed = numbered?.[2];
      if (numbered && printed && (numbered[1] !== undefined || /\d/.test(printed))) {
        number = printed;
        label = numbered[1] ? `${numbered[1]} ${printed}` : printed;
        title = cleanText(numbered[3]) || undefined;
      } else {
        number = String(sequence);
        label = `\u00a7 ${sequence}`;
      }
      id = `sec-${sequence}`;
    }

    const anchor = item.heading?.getAttribute('id') ?? undefined;
    articles.push({
      id,
      kind: 'section',
      number,
      label,
      ...(title ? { title } : {}),
      path: [],
      paragraphs: item.lines.map((line) => ({ text: line })),
      text,
      ...(anchor ? { anchor } : {}),
    });
    if (item.heading && options.sink) options.sink.set(id, item.heading);
  }
  return articles;
}
