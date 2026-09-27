import { render } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { t, uiLanguage } from '@/i18n';
import { exportFileName, toCsv, toJson, toMarkdown, toTsv, type ExportInput, type ExportLocale } from '@/core/export';
import type { GlossaryMatch } from '@/core/glossary';
import type { Article, OutlineNode, RefGraph, RegDocument } from '@/core/model';
import { reviewUrl } from '@/core/review';
import { usePanel, type PanelViewModel, type SummaryState, type Tab } from '@/ui/use-panel';
import './panel.css';

function App() {
  const vm = usePanel();
  return <Panel vm={vm} />;
}

function Panel({ vm }: { vm: PanelViewModel }) {
  const { state } = vm;
  switch (state.kind) {
    case 'loading':
      return <StatusScreen message={t('panelLoading')} />;
    case 'unsupported':
      return <StatusScreen message={t('panelUnsupported')} hint={t('panelUnsupportedHint')} />;
    case 'permission-required':
      return (
        <StatusScreen message={t('panelPermissionRequired')}>
          <button class="btn btn-primary" onClick={vm.requestPermissions}>
            {t('panelPermissionGrant')}
          </button>
        </StatusScreen>
      );
    case 'pdf':
      return <StatusScreen message={t('panelPdf')} />;
    case 'consent-required':
      return (
        <StatusScreen message={t('panelConsentRequired')}>
          <button class="btn btn-primary" onClick={vm.acceptConsent}>
            {t('panelConsentAccept')}
          </button>
        </StatusScreen>
      );
    case 'error':
      return <StatusScreen message={t('panelError')} hint={state.detail} />;
    case 'ready':
      return <ReadyPanel vm={vm} document={state.document} />;
  }
}

function StatusScreen({
  message,
  hint,
  children,
}: {
  message: string;
  hint?: string;
  children?: preact.ComponentChildren;
}) {
  return (
    <div class="status-screen">
      <p>{message}</p>
      {hint && <p class="hint">{hint}</p>}
      {children}
    </div>
  );
}

function ReadyPanel({ vm, document }: { vm: PanelViewModel; document: RegDocument }) {
  const activeUnit = useMemo(
    () => (vm.visibleUnitId ? document.articles.find((a) => a.id === vm.visibleUnitId) : null),
    [document.articles, vm.visibleUnitId],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!activeUnit) return;
      const index = document.articles.indexOf(activeUnit);
      if (e.key === 'ArrowDown' || e.key === 'j') {
        const next = document.articles[index + 1];
        if (next) vm.scrollTo(next.id);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        const prev = document.articles[index - 1];
        if (prev) vm.scrollTo(prev.id);
      }
    },
    [activeUnit, document.articles, vm],
  );

  useEffect(() => {
    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);

  return (
    <>
      <Header document={document} vm={vm} />
      {document.notices.length > 0 && <NoticeBanners notices={document.notices} />}
      {vm.showReviewPrompt && <ReviewBanner onDismiss={vm.dismissReviewPrompt} />}
      <TabBar tab={vm.tab} setTab={vm.setTab} />
      <div class="panel-body" role="region" aria-label={vm.tab === 'outline' ? t('outlineTitle') : t('articlesTitle')}>
        {vm.tab === 'outline' ? (
          <OutlineView document={document} visibleUnitId={vm.visibleUnitId} scrollTo={vm.scrollTo} />
        ) : (
          <ArticleList document={document} visibleUnitId={vm.visibleUnitId} scrollTo={vm.scrollTo} />
        )}
      </div>
      {activeUnit && <UnitDetail unit={activeUnit} document={document} vm={vm} />}
      <ToggleRow pageLinks={vm.pageLinks} onToggle={vm.togglePageLinks} />
      <ExportBar document={document} vm={vm} />
      <footer class="panel-footer-disclaimer">{t('panelFooterDisclaimer')}</footer>
    </>
  );
}

function Header({ document, vm }: { document: RegDocument; vm: PanelViewModel }) {
  const aiStatus = vm.aiAvailability?.status ?? 'unavailable';
  const aiLabel =
    vm.settings?.aiMode === 'off'
      ? t('aiOff')
      : vm.settings?.aiMode === 'remote'
        ? t('aiRemote')
        : aiStatus === 'available'
          ? t('aiLocal')
          : aiStatus === 'downloadable'
            ? t('aiDownload')
            : aiStatus === 'downloading'
              ? t('aiDownloading', '...')
              : t('aiUnavailable');

  return (
    <header class="panel-header">
      <span class="panel-title">
        {document.shortTitle && <span class="short">{document.shortTitle} </span>}
        {document.title}
      </span>
      <span class="ai-badge" data-status={aiStatus}>
        {aiLabel}
      </span>
      <a
        class="settings-link"
        href="#"
        onClick={(e: Event) => {
          e.preventDefault();
          void import('wxt/browser').then(({ browser }) => browser.runtime.openOptionsPage());
        }}
      >
        {t('settingsLink')}
      </a>
    </header>
  );
}

function NoticeBanners({ notices }: { notices: readonly string[] }) {
  const labels: Record<string, string> = {
    consolidated: 'Consolidated text (documentation tool, no legal effect)',
    'multilingual-view': 'Multilingual view (limited parsing)',
    'landing-page': 'Landing page (document is PDF only)',
    partial: 'Some parts could not be parsed',
  };
  return (
    <>
      {notices.map((n) => (
        <div class="notice-banner" key={n}>
          {labels[n] ?? n}
        </div>
      ))}
    </>
  );
}

function ReviewBanner({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div class="review-banner">
      <span>{t('reviewPrompt')}</span>
      <span class="review-actions">
        <a class="btn btn-small btn-primary" href={reviewUrl()} target="_blank" rel="noopener" onClick={onDismiss}>
          {t('reviewAction')}
        </a>
        <button class="btn btn-small" onClick={onDismiss}>
          {t('reviewDismiss')}
        </button>
      </span>
    </div>
  );
}

function TabBar({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  return (
    <div class="tab-bar" role="tablist">
      <button
        class="tab-btn"
        role="tab"
        aria-selected={tab === 'outline'}
        onClick={() => {
          setTab('outline');
        }}
      >
        {t('outlineTitle')}
      </button>
      <button
        class="tab-btn"
        role="tab"
        aria-selected={tab === 'articles'}
        onClick={() => {
          setTab('articles');
        }}
      >
        {t('articlesTitle')}
      </button>
    </div>
  );
}

function OutlineView({
  document,
  visibleUnitId,
  scrollTo,
}: {
  document: RegDocument;
  visibleUnitId: string | null;
  scrollTo: (id: string) => void;
}) {
  if (document.outline.length === 0 && document.articles.length === 0) {
    return (
      <div class="status-screen">
        <p>{t('noArticles')}</p>
      </div>
    );
  }

  return (
    <div class="outline-tree">
      {document.outline.map((node) => (
        <OutlineNodeView
          key={node.id}
          node={node}
          document={document}
          visibleUnitId={visibleUnitId}
          scrollTo={scrollTo}
        />
      ))}
      {document.rootArticleIds.map((id) => {
        const unit = document.articles.find((a) => a.id === id);
        if (!unit) return null;
        return (
          <div
            key={id}
            class="outline-unit"
            data-active={id === visibleUnitId}
            onClick={() => {
              scrollTo(id);
            }}
            onKeyDown={(e: KeyboardEvent) => {
              if (e.key === 'Enter') scrollTo(id);
            }}
            role="link"
            tabIndex={0}
          >
            {unit.label}
            {unit.title ? `: ${unit.title}` : ''}
          </div>
        );
      })}
    </div>
  );
}

function OutlineNodeView({
  node,
  document,
  visibleUnitId,
  scrollTo,
}: {
  node: OutlineNode;
  document: RegDocument;
  visibleUnitId: string | null;
  scrollTo: (id: string) => void;
}) {
  return (
    <div class="outline-node">
      <div
        class="outline-label"
        role="button"
        tabIndex={0}
        onClick={() => {
          const firstId = node.articleIds[0];
          if (firstId) scrollTo(firstId);
        }}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            const firstId = node.articleIds[0];
            if (firstId) scrollTo(firstId);
          }
        }}
      >
        <span class="kind">{node.kind}</span>
        <span class="name">
          {node.label}
          {node.title ? ` ${node.title}` : ''}
        </span>
      </div>
      <div class="outline-children">
        {node.children.map((child) => (
          <OutlineNodeView
            key={child.id}
            node={child}
            document={document}
            visibleUnitId={visibleUnitId}
            scrollTo={scrollTo}
          />
        ))}
        {node.articleIds.map((id) => {
          const unit = document.articles.find((a) => a.id === id);
          if (!unit) return null;
          return (
            <div
              key={id}
              class="outline-unit"
              data-active={id === visibleUnitId}
              onClick={() => {
                scrollTo(id);
              }}
              onKeyDown={(e: KeyboardEvent) => {
                if (e.key === 'Enter') scrollTo(id);
              }}
              role="link"
              tabIndex={0}
            >
              {unit.label}
              {unit.title ? `: ${unit.title}` : ''}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ArticleList({
  document,
  visibleUnitId,
  scrollTo,
}: {
  document: RegDocument;
  visibleUnitId: string | null;
  scrollTo: (id: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!visibleUnitId || !listRef.current) return;
    const active = listRef.current.querySelector('[data-active="true"]');
    active?.scrollIntoView({ block: 'nearest' });
  }, [visibleUnitId]);

  if (document.articles.length === 0) {
    return (
      <div class="status-screen">
        <p>{t('noArticles')}</p>
      </div>
    );
  }

  return (
    <div class="article-list" ref={listRef}>
      {document.articles.map((unit) => (
        <div
          key={unit.id}
          class="article-item"
          data-active={unit.id === visibleUnitId}
          onClick={() => {
            scrollTo(unit.id);
          }}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key === 'Enter') scrollTo(unit.id);
          }}
          role="link"
          tabIndex={0}
        >
          <span class="label">{unit.label}</span>
          {unit.title && <span class="title">{unit.title}</span>}
        </div>
      ))}
    </div>
  );
}

function UnitDetail({ unit, document, vm }: { unit: Article; document: RegDocument; vm: PanelViewModel }) {
  return (
    <div class="unit-detail">
      <div class="unit-detail-header">
        <span class="unit-label">{unit.label}</span>
        {unit.title && <span class="unit-title">{unit.title}</span>}
      </div>
      <SummarySection unit={unit} vm={vm} />
      <GlossarySection matches={vm.glossary} />
      <RefsSection unit={unit} document={document} graph={vm.graph} scrollTo={vm.scrollTo} />
    </div>
  );
}

function SummarySection({ unit, vm }: { unit: Article; vm: PanelViewModel }) {
  const summaryState: SummaryState | undefined = vm.summaries[unit.id];
  const canSummarize = vm.aiAvailability?.status === 'available' && !summaryState?.loading;

  return (
    <CollapsibleSection title={t('unitSummarize')} defaultOpen>
      {summaryState?.result ? (
        <>
          <ul class="summary-bullets">
            {summaryState.result.bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
          <p class="summary-disclaimer">{t('summaryDisclaimer')}</p>
        </>
      ) : summaryState?.loading ? (
        <p class="summary-loading">{t('unitSummarizing')}</p>
      ) : summaryState?.error ? (
        <p class="summary-error">{summaryState.error}</p>
      ) : (
        <button
          class="btn btn-small"
          disabled={!canSummarize}
          onClick={() => {
            vm.requestSummary(unit);
          }}
        >
          {t('unitSummarize')}
        </button>
      )}
    </CollapsibleSection>
  );
}

function GlossarySection({ matches }: { matches: GlossaryMatch[] }) {
  if (matches.length === 0) return null;

  return (
    <CollapsibleSection title={t('glossaryTitle')} count={matches.length}>
      <div class="glossary-list">
        {matches.map((m) => (
          <div key={m.id} class="glossary-term">
            <div class="term-name">{m.term}</div>
            <div class="term-def">{m.definition}</div>
            <div class="term-source">{m.source}</div>
          </div>
        ))}
      </div>
    </CollapsibleSection>
  );
}

function RefsSection({
  unit,
  document,
  graph,
  scrollTo,
}: {
  unit: Article;
  document: RegDocument;
  graph: RefGraph | null;
  scrollTo: (id: string) => void;
}) {
  const outgoing = graph?.outgoing[unit.id] ?? [];
  const incoming = graph?.incoming[unit.id] ?? [];
  const internalOut = outgoing.filter((r) => r.scope === 'internal' && r.targetId);
  const externalOut = outgoing.filter((r) => r.scope === 'external');

  if (internalOut.length === 0 && externalOut.length === 0 && incoming.length === 0) return null;

  const unitLabel = (id: string) => {
    const a = document.articles.find((u) => u.id === id);
    return a ? a.label + (a.title ? `: ${a.title}` : '') : id;
  };

  return (
    <CollapsibleSection title={t('refsTitle')} count={internalOut.length + externalOut.length + incoming.length}>
      {internalOut.length > 0 && (
        <div class="ref-group">
          <div class="ref-group-label">{t('refsCited')}</div>
          {dedup(internalOut.flatMap((r) => (r.targetId ? [r.targetId] : []))).map((targetId) => (
            <a
              key={targetId}
              class="ref-link"
              href="#"
              onClick={(e: Event) => {
                e.preventDefault();
                scrollTo(targetId);
              }}
            >
              {unitLabel(targetId)}
            </a>
          ))}
        </div>
      )}
      {incoming.length > 0 && (
        <div class="ref-group">
          <div class="ref-group-label">{t('refsCitedBy')}</div>
          {incoming.map((sourceId) => (
            <a
              key={sourceId}
              class="ref-link"
              href="#"
              onClick={(e: Event) => {
                e.preventDefault();
                scrollTo(sourceId);
              }}
            >
              {unitLabel(sourceId)}
            </a>
          ))}
        </div>
      )}
      {externalOut.length > 0 && (
        <div class="ref-group">
          <div class="ref-group-label">External</div>
          {externalOut.map((r, i) => (
            <span key={i} class="ref-link ref-external">
              {r.raw}
            </span>
          ))}
        </div>
      )}
    </CollapsibleSection>
  );
}

function dedup(ids: string[]): string[] {
  return [...new Set(ids)];
}

function CollapsibleSection({
  title,
  count,
  defaultOpen,
  children,
}: {
  title: string;
  count?: number;
  defaultOpen?: boolean;
  children: preact.ComponentChildren;
}) {
  const [open, setOpen] = useState(defaultOpen ?? false);

  return (
    <div class="section">
      <div
        class="section-header"
        role="button"
        aria-expanded={open}
        tabIndex={0}
        onClick={() => {
          setOpen(!open);
        }}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen(!open);
          }
        }}
      >
        <span class="chevron" aria-hidden="true">
          {'▶'}
        </span>
        {title}
        {count !== undefined && <span class="count">{count}</span>}
      </div>
      {open && <div class="section-body">{children}</div>}
    </div>
  );
}

function ToggleRow({ pageLinks, onToggle }: { pageLinks: boolean; onToggle: () => void }) {
  return (
    <label class="toggle-row">
      <input type="checkbox" checked={pageLinks} onChange={onToggle} />
      {t('pageLinksToggle')}
    </label>
  );
}

function ExportBar({ document, vm }: { document: RegDocument; vm: PanelViewModel }) {
  const [toast, setToast] = useState<string | null>(null);

  const locale: ExportLocale = uiLanguage();
  const input = useMemo((): ExportInput => {
    const summaries: Record<string, string[]> = {};
    for (const [id, s] of Object.entries(vm.summaries)) {
      if (s.result) summaries[id] = s.result.bullets;
    }
    return {
      document,
      summaries,
      graph: vm.graph ?? undefined,
      locale,
    };
  }, [document, vm.summaries, vm.graph, locale]);

  const download = useCallback(
    (content: string, ext: 'csv' | 'md' | 'json') => {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = globalThis.document.createElement('a');
      a.href = url;
      a.download = exportFileName(document, ext);
      a.click();
      URL.revokeObjectURL(url);
    },
    [document],
  );

  const copyTsv = useCallback(() => {
    void navigator.clipboard.writeText(toTsv(input)).then(
      () => {
        setToast(t('exportCopied'));
        setTimeout(() => {
          setToast(null);
        }, 2000);
      },
      () => {
        setToast('Copy failed');
        setTimeout(() => {
          setToast(null);
        }, 2000);
      },
    );
  }, [input]);

  return (
    <>
      <div class="export-bar">
        <span class="bar-label">{t('exportTitle')}</span>
        <button
          class="btn btn-small"
          onClick={() => {
            download(toCsv(input), 'csv');
          }}
        >
          {t('exportCsv')}
        </button>
        <button class="btn btn-small" onClick={copyTsv}>
          {t('exportTsv')}
        </button>
        <button
          class="btn btn-small"
          onClick={() => {
            download(toMarkdown(input), 'md');
          }}
        >
          {t('exportMarkdown')}
        </button>
        <button
          class="btn btn-small"
          onClick={() => {
            download(toJson(input), 'json');
          }}
        >
          {t('exportJson')}
        </button>
      </div>
      {toast && <div class="toast">{toast}</div>}
    </>
  );
}

const root = document.getElementById('app');
if (root) render(<App />, root);
