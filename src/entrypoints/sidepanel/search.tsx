/**
 * Search in the open document: the field above the outline and the results that replace the list while there is
 * a query. The matching is in src/core/search.ts; nothing of the query is kept or sent anywhere.
 */
import type { ComponentChildren, Ref } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { OutlineNode, RegDocument } from '@/core/model';
import {
  buildSearchIndex,
  search,
  type SearchIndex,
  type SearchKind,
  type SearchResult,
  type SearchResults,
  type TextRange,
} from '@/core/search';
import { t, uiLanguage, type MessageKey } from '@/i18n';

/** Quiet time after the last key before the number of results is read out. */
export const COUNT_DELAY_MS = 700;

/** Heading of each group of results. A new kind without a heading is a compile error. */
export const KIND_KEYS: Record<SearchKind, MessageKey> = {
  article: 'articlesTitle',
  section: 'searchSections',
  principle: 'searchPrinciples',
  paragraph: 'searchPoints',
  recital: 'outlineRecitals',
  annex: 'outlineAnnexes',
  division: 'searchDivisions',
};

/** False while there is too little to search for (one letter, a lone quote): the list stays. As in core/search.ts. */
export function isSearchable(query: string): boolean {
  const typed = query.replace(/[^\p{L}\p{N}]/gu, '');
  return typed.length >= 2 || /^\p{Nd}$/u.test(typed);
}

/** True for the key that goes to the search field, wherever the focus is, unless a text is being typed. */
export function isSearchKey(event: KeyboardEvent): boolean {
  // No test of Shift: "/" needs it on French and German keyboards.
  if (event.key !== '/' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return false;
  const { target } = event;
  if (!(target instanceof HTMLElement)) return true;
  if (target.isContentEditable || target.closest('[contenteditable]:not([contenteditable="false"])')) return false;
  return !target.closest('textarea, select, input:not([type="checkbox"], [type="radio"], [type="button"])');
}

const INDEXES = new WeakMap<RegDocument, SearchIndex>();

/** The index of a document, built on the first query and kept as long as the document. */
export function searchIndexOf(document: RegDocument): SearchIndex {
  let index = INDEXES.get(document);
  if (!index) INDEXES.set(document, (index = buildSearchIndex(document)));
  return index;
}

/** The results of a query, or null while there is nothing to search for. */
export function useSearch(document: RegDocument, query: string): SearchResults | null {
  return useMemo(() => (isSearchable(query) ? search(searchIndexOf(document), query) : null), [document, query]);
}

/** Results by kind: the kind of the best result first, and the order of the search inside each group. */
export function resultGroups(results: readonly SearchResult[]): { kind: SearchKind; results: SearchResult[] }[] {
  const groups = new Map<SearchKind, SearchResult[]>();
  for (const result of results) {
    const group = groups.get(result.kind);
    if (group) group.push(result);
    else groups.set(result.kind, [result]);
  }
  return [...groups].map(([kind, found]) => ({ kind, results: found }));
}

/** Where a click on a division goes: its heading in a PDF, its first unit in a page, at any depth. */
export function divisionTarget(document: RegDocument, node: OutlineNode): string | undefined {
  if (document.pdf?.positions[node.id]) return node.id;
  const [first] = node.articleIds;
  if (first !== undefined) return first;
  for (const child of node.children) {
    const target = divisionTarget(document, child);
    if (target !== undefined) return target;
  }
  return undefined;
}

export function resultCount({ results, total }: SearchResults): string {
  if (total === 0) return t('searchNothing');
  if (total === 1) return t('searchCountOne');
  if (total > results.length) return t('searchCountLimited', [String(results.length), String(total)]);
  return t('searchCount', String(total));
}

export function SearchField({
  query,
  setQuery,
  onKeyDown,
  controls,
  inputRef,
}: {
  query: string;
  setQuery: (query: string) => void;
  onKeyDown: (event: KeyboardEvent) => void;
  /** Id of the element that shows the results. */
  controls: string;
  inputRef: Ref<HTMLInputElement>;
}) {
  return (
    <div class="search-row" role="search">
      <input
        ref={inputRef}
        type="search"
        class="search-input"
        value={query}
        placeholder={t('searchLabel')}
        aria-label={t('searchLabel')}
        aria-controls={controls}
        aria-keyshortcuts="/"
        autocomplete="off"
        spellcheck={false}
        onInput={(e) => {
          setQuery(e.currentTarget.value);
        }}
        onKeyDown={onKeyDown}
      />
      {query === '' && (
        // The key that goes to the field; screen readers get it from aria-keyshortcuts.
        <kbd class="search-key" aria-hidden="true">
          {'/'}
        </kbd>
      )}
    </div>
  );
}

/** Takes the place of the tabs while there is a query. */
export function SearchHead({ found, onClear }: { found: SearchResults; onClear: () => void }) {
  return (
    <div class="search-head">
      <span class="search-count">{resultCount(found)}</span>
      <button type="button" class="text-button" onClick={onClear}>
        {t('searchClear')}
      </button>
    </div>
  );
}

/** The text with its matching parts marked: elements, never HTML made from the text of the page. */
function Marked({ text, ranges }: { text: string; ranges: readonly TextRange[] }) {
  const parts: ComponentChildren[] = [];
  let at = 0;
  for (const { start, end } of ranges) {
    if (start > at) parts.push(text.slice(at, start));
    parts.push(<mark key={start}>{text.slice(start, end)}</mark>);
    at = end;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}

/** Class of a result row, which the arrow keys look for (see moveInResults). */
const ROW_CLASS = 'search-result';

/**
 * Moves the focus among the results: from the focused one, or to the one of the Tab order when the focus is
 * elsewhere. Going up from the first one leads back to the field.
 */
export function moveInResults(body: HTMLElement, field: HTMLElement | null, step: 1 | -1): void {
  const rows = [...body.querySelectorAll<HTMLElement>(`.${ROW_CLASS}`)];
  const at = rows.findIndex((row) => row === globalThis.document.activeElement);
  if (at === 0 && step === -1) {
    field?.focus();
    return;
  }
  const next = at < 0 ? (rows.find((row) => row.tabIndex === 0) ?? rows[0]) : rows[at + step];
  next?.focus();
  next?.scrollIntoView({ block: 'nearest' });
}

export function SearchResultList({
  found,
  document,
  activeId,
  nothingHint,
  open,
  announce,
}: {
  found: SearchResults;
  document: RegDocument;
  /** The unit, annex or recital that the detail pane shows. */
  activeId: string | null;
  /** What to do when nothing is found. */
  nothingHint: string;
  open: (result: SearchResult) => void;
  announce: (message: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const groups = useMemo(() => resultGroups(found.results), [found]);
  const focusId = found.results.some((result) => result.id === cursor) ? cursor : groups[0]?.results[0]?.id;

  // Another query: its best result is at the top.
  useLayoutEffect(() => {
    const body = listRef.current?.parentElement;
    if (body) body.scrollTop = 0;
  }, [found]);

  const count = resultCount(found);
  useEffect(() => {
    const timer = setTimeout(() => {
      announce(count);
    }, COUNT_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [count, found, announce]);

  return (
    <div class="search-results" ref={listRef}>
      {found.total === 0 && <p class="search-hint">{nothingHint}</p>}
      {groups.map(({ kind, results }) => (
        <div key={kind} role="group" aria-labelledby={`search-${kind}`}>
          <div id={`search-${kind}`} class="search-kind">
            {t(KIND_KEYS[kind])}
          </div>
          <div lang={document.language}>
            {results.map((result) => (
              <ResultRow
                key={result.id}
                result={result}
                active={result.id === activeId}
                focusable={result.id === focusId}
                onFocus={() => {
                  setCursor(result.id);
                }}
                open={open}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** One result, with the semantics of a row of the outline: a link that Enter follows. */
function ResultRow({
  result,
  active,
  focusable,
  onFocus,
  open,
}: {
  result: SearchResult;
  active: boolean;
  focusable: boolean;
  onFocus: () => void;
  open: (result: SearchResult) => void;
}) {
  return (
    <div
      class={ROW_CLASS}
      role="link"
      tabIndex={focusable ? 0 : -1}
      data-active={active}
      aria-current={active ? 'location' : undefined}
      onFocus={onFocus}
      onClick={() => {
        open(result);
      }}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === 'Enter') open(result);
      }}
    >
      <div class="result-head">
        <span class="result-name">
          <span class="label">
            <Marked text={result.label} ranges={result.labelRanges} />
          </span>
          {result.title && (
            <>
              {' '}
              <span class="title">
                <Marked text={result.title} ranges={result.titleRanges} />
              </span>
            </>
          )}
        </span>
        {result.page !== undefined && (
          <span class="page" lang={uiLanguage()}>
            {t('pdfPage', String(result.page))}
          </span>
        )}
      </div>
      {result.excerpt && (
        <p class="result-excerpt">
          <Marked text={result.excerpt.text} ranges={result.excerpt.ranges} />
        </p>
      )}
    </div>
  );
}
