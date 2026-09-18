import { describe, expect, it } from 'vitest';
import { isGetDocumentRequest } from '@/core/messages';
import { MODEL_SCHEMA_VERSION, emptyDocument, findOutlineNode, type OutlineNode } from '@/core/model';

describe('model', () => {
  it('builds a complete empty document', () => {
    const doc = emptyDocument({ source: 'eurlex', url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj' });
    expect(doc.schemaVersion).toBe(MODEL_SCHEMA_VERSION);
    expect(doc.id).toBe(doc.url);
    expect(doc.articles).toEqual([]);
    expect(doc.notices).toEqual([]);
    expect(JSON.parse(JSON.stringify(doc))).toEqual(doc);
  });

  it('finds outline nodes at any depth', () => {
    const section: OutlineNode = {
      id: 'cpt-II.sct-I',
      kind: 'section',
      label: 'Section I',
      children: [],
      articleIds: ['art-5'],
    };
    const chapter: OutlineNode = {
      id: 'cpt-II',
      kind: 'chapter',
      label: 'CHAPTER II',
      children: [section],
      articleIds: [],
    };
    expect(findOutlineNode([chapter], 'cpt-II.sct-I')).toBe(section);
    expect(findOutlineNode([chapter], 'nope')).toBeUndefined();
  });

  it('recognises the document request only', () => {
    expect(isGetDocumentRequest({ type: 'reglens:get-document' })).toBe(true);
    expect(isGetDocumentRequest({ type: 'other' })).toBe(false);
    expect(isGetDocumentRequest(null)).toBe(false);
  });
});
