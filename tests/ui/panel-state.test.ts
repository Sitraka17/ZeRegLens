import { describe, expect, it } from 'vitest';
import type { SummaryResult } from '@/ai/provider';
import { emptyDocument } from '@/core/model';
import {
  INITIAL_DOCUMENT_SCOPED,
  documentIdentity,
  documentScopedReducer,
  summaryExportOf,
  unavailableReasonOf,
  type DocumentScoped,
  type SummaryState,
} from '@/ui/use-panel';

const URL_A = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554';
const URL_B = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022L2555';

const result: SummaryResult = {
  bullets: ['Financial entities manage ICT risk.'],
  disclaimer: 'AI-generated summary for reading assistance only.',
  outputLanguage: 'en',
  provider: 'remote',
  model: 'mistral-small',
  chunks: 1,
};

function ready(url: string, tabId = 1) {
  return { kind: 'ready' as const, tabId, document: emptyDocument({ source: 'eurlex', url }) };
}

function withSummary(identity: string, summary: SummaryState): DocumentScoped {
  const shown = documentScopedReducer(INITIAL_DOCUMENT_SCOPED, { type: 'document', identity });
  return documentScopedReducer(shown, { type: 'summary', identity, unitId: 'art-5', summary });
}

describe('documentIdentity', () => {
  it('is the tab and the URL without its fragment, and null without a document', () => {
    expect(documentIdentity(ready(URL_A))).toBe(documentIdentity(ready(`${URL_A}#art_5`)));
    expect(documentIdentity(ready(URL_A))).not.toBe(documentIdentity(ready(URL_B)));
    expect(documentIdentity(ready(URL_A, 1))).not.toBe(documentIdentity(ready(URL_A, 2)));
    expect(documentIdentity({ kind: 'loading' })).toBeNull();
    expect(documentIdentity({ kind: 'error' })).toBeNull();
  });
});

describe('documentScopedReducer', () => {
  const a = documentIdentity(ready(URL_A))!;
  const b = documentIdentity(ready(URL_B))!;

  it('starts another document from nothing: two acts with the same art-5 share no summary', () => {
    const onA = withSummary(a, { loading: false, result });
    const visible = documentScopedReducer(onA, { type: 'visible-unit', identity: a, unitId: 'art-5' });
    const onB = documentScopedReducer(visible, { type: 'document', identity: b });
    expect(onB).toEqual({ identity: b, summaries: {}, visibleUnitId: null });
  });

  it('keeps everything when the same document is shown again', () => {
    const onA = withSummary(a, { loading: false, result });
    expect(documentScopedReducer(onA, { type: 'document', identity: a })).toBe(onA);
  });

  it('drops a summary or a visible unit of a document that is no longer shown', () => {
    const onB = documentScopedReducer(withSummary(a, { loading: true }), { type: 'document', identity: b });
    const late = documentScopedReducer(onB, {
      type: 'summary',
      identity: a,
      unitId: 'art-5',
      summary: { loading: false, result },
    });
    expect(late).toBe(onB);
    expect(documentScopedReducer(onB, { type: 'visible-unit', identity: a, unitId: 'art-5' })).toBe(onB);
  });

  it('replaces an error with a new attempt, and clear-errors removes errors only', () => {
    const failed = withSummary(a, { loading: false, error: { code: 'network', detail: 'Failed to fetch' } });
    const retried = documentScopedReducer(failed, {
      type: 'summary',
      identity: a,
      unitId: 'art-5',
      summary: { loading: true },
    });
    expect(retried.summaries['art-5']).toEqual({ loading: true });

    const mixed = documentScopedReducer(failed, {
      type: 'summary',
      identity: a,
      unitId: 'art-6',
      summary: { loading: false, result },
    });
    const cleared = documentScopedReducer(mixed, { type: 'clear-errors' });
    expect(Object.keys(cleared.summaries)).toEqual(['art-6']);
    expect(documentScopedReducer(cleared, { type: 'clear-errors' })).toBe(cleared);
  });
});

describe('summaryExportOf', () => {
  it('keeps the units with a result, with who wrote them', () => {
    expect(
      summaryExportOf({
        'art-5': { loading: false, result },
        'art-6': { loading: true },
        'art-7': { loading: false, error: { code: 'auth', detail: '401' } },
      }),
    ).toEqual({
      summaries: { 'art-5': ['Financial entities manage ICT risk.'] },
      summaryMeta: { 'art-5': { provider: 'remote', model: 'mistral-small' } },
    });
  });
});

describe('unavailableReasonOf', () => {
  it('explains every state that blocks a summary', () => {
    expect(unavailableReasonOf(null, null)).toBeNull();
    expect(unavailableReasonOf({ status: 'available' }, null)).toBeNull();
    expect(unavailableReasonOf({ status: 'downloading' }, null)).toBeNull();
    expect(unavailableReasonOf({ status: 'downloadable' }, null)).toBe('download-required');
    expect(unavailableReasonOf({ status: 'downloadable' }, { code: 'unavailable', detail: 'x' })).toBe(
      'download-failed',
    );
    expect(
      unavailableReasonOf({ status: 'downloadable' }, { code: 'unavailable', reason: 'device-or-policy', detail: 'x' }),
    ).toBe('device-or-policy');
    expect(unavailableReasonOf({ status: 'unavailable', reason: 'not-configured' }, null)).toBe('not-configured');
  });
});
