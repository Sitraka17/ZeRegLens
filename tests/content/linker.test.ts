import { describe, expect, it, vi } from 'vitest';
import { PageLinker, REF_HOST_ATTRIBUTE } from '@/content/linker';
import { emptyDocument, type Article, type RegDocument } from '@/core/model';

function unit(number: string, text: string): Article {
  return {
    id: `art-${number}`,
    kind: 'article',
    number,
    label: `Article ${number}`,
    path: [],
    paragraphs: [{ text }],
    text,
  };
}

function setup(html: string): { dom: Document; sink: Map<string, Element>; regDocument: RegDocument } {
  const dom = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html');
  const sink = new Map<string, Element>();
  const articles: Article[] = [];
  for (const element of Array.from(dom.querySelectorAll('[data-unit]'))) {
    const number = element.getAttribute('data-unit') ?? '';
    articles.push(unit(number, element.textContent));
    sink.set(`art-${number}`, element);
  }
  for (const element of Array.from(dom.querySelectorAll('[data-par]'))) {
    sink.set(element.getAttribute('data-par') ?? '', element);
  }
  const regDocument = emptyDocument({
    source: 'eurlex',
    url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj',
    language: 'en',
    articles,
    rootArticleIds: articles.map((article) => article.id),
  });
  return { dom, sink, regDocument };
}

const PAGE =
  '<div data-unit="5" id="art_5"><p>Article 5</p><p>As set out in Article 28(1) and in Articles 6 and 30, entities shall comply.</p>' +
  '<p>See Article 4(1) of <a href="/x">Regulation (EU) No 575/2013</a> and Article 99.</p></div>' +
  '<div data-unit="6" id="art_6"><p>Article 6</p><div data-par="art-6.p2" id="006.002"><p>2. Without prejudice to paragraph 2.</p></div></div>' +
  '<div data-unit="28" id="art_28"><p>Article 28</p><div data-par="art-28.p1" id="028.001"><p>1. General principles.</p></div></div>' +
  '<div data-unit="30"><p>Article 30</p><p>Key contractual provisions.</p></div>';

describe('PageLinker', () => {
  it('links internal references, leaves external and unresolved ones alone', () => {
    const { dom, sink, regDocument } = setup(PAGE);
    const linker = new PageLinker({ document: regDocument, sink, describeTarget: (id) => id, onActivate: vi.fn() });
    const count = linker.inject();
    const hosts = Array.from(dom.querySelectorAll(`[${REF_HOST_ATTRIBUTE}]`));
    const targets = hosts.map((host) => `${host.textContent}=>${host.getAttribute(REF_HOST_ATTRIBUTE) ?? ''}`);
    expect(count).toBe(hosts.length);
    expect(targets).toContain('Article 28(1)=>art-28');
    expect(targets.some((entry) => entry.endsWith('=>art-6'))).toBe(true);
    expect(targets.some((entry) => entry.endsWith('=>art-30'))).toBe(true);
    // Article 4(1) belongs to Regulation (EU) No 575/2013, Article 99 does not exist, "Article 5" is the unit itself.
    expect(targets.some((entry) => entry.endsWith('=>art-4'))).toBe(false);
    expect(targets.some((entry) => entry.endsWith('=>art-99'))).toBe(false);
    expect(targets.some((entry) => entry.endsWith('=>art-5'))).toBe(false);
  });

  it('keeps the visible text of the page identical', () => {
    const { dom, sink, regDocument } = setup(PAGE);
    const before = dom.body.textContent;
    new PageLinker({ document: regDocument, sink, describeTarget: (id) => id, onActivate: vi.fn() }).inject();
    expect(dom.body.textContent).toBe(before);
  });

  it('restores the DOM byte for byte on remove()', () => {
    const { dom, sink, regDocument } = setup(PAGE);
    const before = dom.body.innerHTML;
    const linker = new PageLinker({ document: regDocument, sink, describeTarget: (id) => id, onActivate: vi.fn() });
    expect(linker.inject()).toBeGreaterThan(0);
    expect(dom.body.innerHTML).not.toBe(before);
    linker.remove();
    expect(dom.body.innerHTML).toBe(before);
    expect(linker.active).toBe(false);
  });

  it('writes no id, class or style on the page elements', () => {
    const { dom, sink, regDocument } = setup(PAGE);
    new PageLinker({ document: regDocument, sink, describeTarget: (id) => id, onActivate: vi.fn() }).inject();
    for (const host of Array.from(dom.querySelectorAll(`[${REF_HOST_ATTRIBUTE}]`))) {
      expect(host.tagName).toBe('SPAN');
      expect(Array.from(host.attributes).map((attribute) => attribute.name)).toEqual([REF_HOST_ATTRIBUTE]);
      expect(host.shadowRoot).toBeNull(); // closed shadow root: invisible to page scripts
    }
  });

  it('links a relative paragraph reference to the paragraph of the current unit', () => {
    const { dom, sink, regDocument } = setup(PAGE);
    new PageLinker({ document: regDocument, sink, describeTarget: (id) => id, onActivate: vi.fn() }).inject();
    const inSix = Array.from(sink.get('art-6')?.querySelectorAll(`[${REF_HOST_ATTRIBUTE}]`) ?? []);
    expect(inSix.map((host) => host.textContent)).toContain('paragraph 2');
    expect(dom.querySelectorAll(`[${REF_HOST_ATTRIBUTE}]`).length).toBeGreaterThan(0);
  });
});
