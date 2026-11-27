import { describe, expect, it } from 'vitest';
import {
  absoluteUrl,
  blockText,
  cleanText,
  collectPdfLinks,
  inlineText,
  isPdfUrl,
  normalizeLanguage,
  pageUrl,
  slugify,
} from '@/adapters/dom-utils';
import { parseHeadingSections } from '@/adapters/generic';

function parse(html: string): Document {
  return new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html');
}

describe('dom-utils', () => {
  it('normalises non-breaking spaces', () => {
    expect(cleanText('Article 1 \n  Subject  matter ')).toBe('Article 1 Subject matter');
  });

  it('keeps sibling blocks on separate lines and joins list labels with their text', () => {
    const dom = parse(
      '<div id="a"><p>1.   Financial entities shall:</p>' +
        '<table><tbody><tr><td><p>(a)</p></td><td><p>identify risks;</p></td></tr></tbody></table>' +
        '<table><tbody><tr><td><p>(b)</p></td><td><p>report them.</p></td></tr></tbody></table></div>',
    );
    expect(blockText(dom.getElementById('a')!)).toBe(
      '1. Financial entities shall:\n(a) identify risks;\n(b) report them.',
    );
  });

  it('reads the French superscript "numéro" as nº and leaves other superscripts alone', () => {
    const dom = parse(
      '<p id="t">règlements (CE) n<span class="oj-super">o</span>&nbsp;1060/2009, (UE) N<sup>o</sup> 648/2012</p>' +
        '<p id="n">vu l’avis<a>(<span class="oj-super oj-note-tag">1</span>)</a>, 1<sup>er</sup> juillet, Jean<sup>o</sup></p>',
    );
    expect(inlineText(dom.getElementById('t'))).toBe('règlements (CE) nº 1060/2009, (UE) Nº 648/2012');
    expect(inlineText(dom.getElementById('n'))).toBe('vu l’avis(1), 1er juillet, Jeano');
  });

  it('reads the "numéro" of the EUR-Lex consolidated texts, written with a space before it, as Nº', () => {
    const dom = parse(
      '<p id="t">RÈGLEMENT (UE) N <span class="superscript">o</span> 575/2013 DU PARLEMENT</p>' +
        '<p id="u">règlement (UE) n\n   <span class="superscript">o</span>&nbsp;648/2012</p>' +
        '<p id="n">Jean <span class="superscript">o</span>, page 1<span class="superscript">o</span></p>',
    );
    expect(inlineText(dom.getElementById('t'))).toBe('RÈGLEMENT (UE) Nº 575/2013 DU PARLEMENT');
    expect(inlineText(dom.getElementById('u'))).toBe('règlement (UE) nº 648/2012');
    expect(inlineText(dom.getElementById('n'))).toBe('Jean o, page 1o');
  });

  it('leaves out excluded descendants and never modifies the DOM', () => {
    const dom = parse('<p id="p">Opinion of the ECB <a class="note">(1)</a>, adopted.</p>');
    const before = dom.body.innerHTML;
    expect(inlineText(dom.getElementById('p'), { exclude: 'a.note' })).toBe('Opinion of the ECB , adopted.');
    expect(dom.body.innerHTML).toBe(before);
  });

  it('resolves URLs and detects PDFs', () => {
    const base = new URL('https://www.cssf.lu/en/Document/circular-cssf-20-750/');
    expect(absoluteUrl('/wp-content/uploads/cssf20_750eng.pdf', base)).toBe(
      'https://www.cssf.lu/wp-content/uploads/cssf20_750eng.pdf',
    );
    expect(absoluteUrl('javascript:void(0)', base)).toBeUndefined();
    expect(absoluteUrl('#top', base)).toBeUndefined();
    expect(isPdfUrl('https://www.bis.org/publ/bcbs239.pdf?x=1')).toBe(true);
    expect(isPdfUrl('https://www.bis.org/publ/bcbs239.htm')).toBe(false);
    const dom = parse('<a href="/a.pdf" hreflang="fr">Version PDF</a><a href="/a.pdf">dup</a><a href="/b.html">no</a>');
    expect(collectPdfLinks(dom, base)).toEqual([
      { title: 'Version PDF', url: 'https://www.cssf.lu/a.pdf', type: 'pdf', language: 'fr' },
    ]);
  });

  it('takes the page URL from the context and drops the fragment', () => {
    const dom = parse('<p>x</p>');
    expect(pageUrl(dom, { url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj#art_5' }).href).toBe(
      'https://eur-lex.europa.eu/eli/reg/2022/2554/oj',
    );
  });

  it('normalises language tags', () => {
    expect(normalizeLanguage('fr-LU')).toBe('fr');
    expect(normalizeLanguage('ENG')).toBe('en');
    expect(normalizeLanguage('fra')).toBe('fr');
    expect(normalizeLanguage('')).toBeUndefined();
  });

  it('slugifies headings', () => {
    expect(slugify('3.2 Gestion des risques liés aux TIC')).toBe('3-2-gestion-des-risques-lies-aux-tic');
  });
});

describe('parseHeadingSections', () => {
  it('splits a page on its headings and numbers the units', () => {
    const dom = parse(
      '<main><p>Abstract of the publication.</p><nav><h2>Menu</h2><p>skip me</p></nav>' +
        '<h2 id="scope">1. Scope</h2><p>First paragraph.</p><ul><li>Item one</li><li>Item two</li></ul>' +
        '<h3>Principle 3: Accuracy</h3><p>Data should be accurate.</p><h2>Background</h2><p>Some context.</p></main>',
    );
    const sink = new Map<string, Element>();
    const units = parseHeadingSections(dom.querySelector('main')!, { exclude: 'nav', introTitle: 'Summary', sink });
    expect(units.map((unit) => [unit.id, unit.label, unit.title])).toEqual([
      ['sec-intro', '§', 'Summary'],
      ['sec-1', '1', 'Scope'],
      ['sec-2', 'Principle 3', 'Accuracy'],
      ['sec-3', '§ 3', 'Background'],
    ]);
    expect(units[1]?.text).toBe('First paragraph.\nItem one\nItem two');
    expect(units[1]?.anchor).toBe('scope');
    expect(sink.get('sec-1')?.id).toBe('scope');
  });
});
