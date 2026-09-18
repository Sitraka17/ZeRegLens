/**
 * Turns the cross-references printed in the page ("Article 28(1)", "l'article 5, paragraphe 2") into links.
 *
 * Footprint on the page, by design as small as it gets:
 * - the matched text stays where it is, in the light DOM, so selection, copy and find-in-page keep working;
 * - it is only wrapped in a <span data-reglens-ref> host whose CLOSED shadow root holds the link and its
 *   style: page scripts cannot look inside, page CSS does not leak in, our CSS does not leak out;
 * - no id, class or attribute is written on any element of the page;
 * - remove() restores every text node to its exact original value.
 */
import type { Reference, RegDocument } from '../core/model';
import { findReferences, resolveReferences } from '../core/refs';

export const REF_HOST_ATTRIBUTE = 'data-reglens-ref';

const LINK_CSS = `
a { color: inherit; text-decoration: underline dotted; text-decoration-thickness: 1px; text-underline-offset: 2px; cursor: pointer; border-radius: 2px; }
a:hover { text-decoration-style: solid; background: rgba(255, 204, 0, 0.28); }
a:focus-visible { outline: 2px solid #1d3f94; outline-offset: 1px; background: rgba(255, 204, 0, 0.28); }
`;

const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'TD',
  'TH',
  'LI',
  'TR',
  'TABLE',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'DD',
  'DT',
  'BLOCKQUOTE',
  'SECTION',
  'ARTICLE',
]);
const SKIPPED_ANCESTORS = 'a, button, script, style, textarea, select, [contenteditable="true"], [data-reglens-ref]';

export interface LinkTarget {
  targetId: string;
  paragraph?: string;
}

export interface PageLinkerOptions {
  document: RegDocument;
  /** Elements reported by the adapter, keyed by unit id, "<unitId>.p<n>", recital, annex or outline id. */
  sink: Map<string, Element>;
  /** Tooltip shown on a link: usually the label and heading of the target. */
  describeTarget(targetId: string): string;
  onActivate(fromUnitId: string, target: LinkTarget): void;
}

interface Patch {
  original: string;
  pieces: Node[];
}

interface TextSlice {
  node: Text;
  start: number;
  /** False inside links and controls: read for context, never wrapped. */
  linkable: boolean;
}

export class PageLinker {
  private patches: Patch[] = [];
  private sheet: CSSStyleSheet | null | undefined;

  constructor(private readonly options: PageLinkerOptions) {}

  get active(): boolean {
    return this.patches.length > 0;
  }

  /** Injects the links. Returns how many were created. Safe to call twice: the second call is a no-op. */
  inject(): number {
    if (this.active) return 0;
    const { document: regDocument, sink } = this.options;
    const containers: string[] = [
      ...regDocument.articles.map((unit) => unit.id),
      ...regDocument.recitals.map((recital) => recital.id),
      ...regDocument.annexes.map((annex) => annex.id),
    ];
    let count = 0;
    for (const id of containers) {
      const element = sink.get(id);
      if (element?.isConnected) count += this.linkContainer(id, element);
    }
    return count;
  }

  /** Puts every touched text node back exactly as it was. */
  remove(): void {
    for (const patch of this.patches.reverse()) {
      const first = patch.pieces[0];
      const parent = first?.parentNode;
      if (first && parent && patch.pieces.every((piece) => piece.parentNode === parent)) {
        parent.insertBefore((first.ownerDocument ?? document).createTextNode(patch.original), first);
        for (const piece of patch.pieces) parent.removeChild(piece);
      } else {
        // The page re-rendered this part: unwrap whatever host is still attached.
        for (const piece of patch.pieces) {
          if (piece instanceof Element && piece.isConnected) piece.replaceWith(...Array.from(piece.childNodes));
        }
      }
    }
    this.patches = [];
  }

  private linkContainer(unitId: string, container: Element): number {
    const slices = this.collectText(container);
    if (slices.length === 0) return 0;
    const text = this.joinText(slices);
    const language = this.options.document.language;
    const references = resolveReferences(findReferences(text, language), this.options.document, unitId);

    // Group the references that can be linked by the text node that fully contains them.
    const perNode = new Map<Text, { reference: Reference; from: number; to: number }[]>();
    for (const reference of references) {
      const target = this.linkTarget(unitId, reference);
      if (!target) continue;
      const slice = findSlice(slices, reference.start);
      if (!slice?.linkable) continue;
      const from = reference.start - slice.start;
      const to = reference.end - slice.start;
      if (to > slice.node.data.length) continue; // spans several nodes: left as plain text
      const list = perNode.get(slice.node) ?? [];
      list.push({ reference, from, to });
      perNode.set(slice.node, list);
    }

    let count = 0;
    for (const [node, matches] of perNode) {
      const patch: Patch = { original: node.data, pieces: [node] };
      // Right to left, so that the offsets of the matches still to process stay valid.
      for (const match of matches.sort((a, b) => b.from - a.from)) {
        const target = this.linkTarget(unitId, match.reference);
        if (!target) continue;
        const tail = node.splitText(match.to);
        const middle = node.splitText(match.from);
        const host = this.createHost(unitId, target);
        middle.replaceWith(host);
        host.append(middle);
        patch.pieces.splice(1, 0, host, tail);
        count += 1;
      }
      this.patches.push(patch);
    }
    return count;
  }

  /** Where a reference leads, or undefined when it must stay plain text. */
  private linkTarget(unitId: string, reference: Reference): LinkTarget | undefined {
    if (reference.scope !== 'internal' || !reference.targetId) return undefined;
    const { sink } = this.options;
    const paragraphKey = reference.paragraph ? `${reference.targetId}.p${reference.paragraph}` : undefined;
    const hasParagraph = paragraphKey !== undefined && sink.has(paragraphKey);
    // A unit pointing at itself is only useful when it names one of its paragraphs.
    if (reference.targetId === unitId && !hasParagraph) return undefined;
    if (!hasParagraph && !sink.has(reference.targetId)) return undefined;
    return {
      targetId: reference.targetId,
      ...(hasParagraph && reference.paragraph ? { paragraph: reference.paragraph } : {}),
    };
  }

  private createHost(unitId: string, target: LinkTarget): HTMLElement {
    const ownerDocument = this.options.sink.get(unitId)?.ownerDocument ?? document;
    const host = ownerDocument.createElement('span');
    host.setAttribute(REF_HOST_ATTRIBUTE, target.targetId);
    const shadow = host.attachShadow({ mode: 'closed' });

    const link = ownerDocument.createElement('a');
    const element = this.options.sink.get(
      target.paragraph ? `${target.targetId}.p${target.paragraph}` : target.targetId,
    );
    const nativeId = element?.getAttribute('id');
    // A native id gives a real, shareable fragment. Otherwise the click handler does the scrolling.
    link.setAttribute('href', nativeId ? `#${nativeId}` : '#');
    link.setAttribute('title', this.options.describeTarget(target.targetId));
    link.append(ownerDocument.createElement('slot'));
    link.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      this.options.onActivate(unitId, target);
    });

    const sheet = this.sharedSheet(ownerDocument);
    if (sheet) {
      shadow.adoptedStyleSheets = [sheet];
    } else {
      const style = ownerDocument.createElement('style');
      style.textContent = LINK_CSS;
      shadow.append(style);
    }
    shadow.append(link);
    return host;
  }

  /** One constructable stylesheet shared by every link: cheap, and not subject to the page CSP. */
  private sharedSheet(ownerDocument: Document): CSSStyleSheet | null {
    if (this.sheet !== undefined) return this.sheet;
    try {
      const Sheet = ownerDocument.defaultView?.CSSStyleSheet ?? CSSStyleSheet;
      const sheet = new Sheet();
      sheet.replaceSync(LINK_CSS);
      this.sheet = sheet;
    } catch {
      this.sheet = null; // Firefox content scripts, older engines: fall back to a <style> element.
    }
    return this.sheet;
  }

  private collectText(container: Element): TextSlice[] {
    const ownerDocument = container.ownerDocument;
    const walker = ownerDocument.createTreeWalker(container, 4 /* NodeFilter.SHOW_TEXT */);
    const slices: TextSlice[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node as Text;
      if (text.data.trim() === '') continue;
      slices.push({ node: text, start: 0, linkable: !text.parentElement?.closest(SKIPPED_ANCESTORS) });
    }
    return slices;
  }

  /**
   * Concatenates the text nodes of a unit so that the reference engine sees whole sentences
   * ("Article 4(1) of" + "Regulation (EU) No 575/2013" often sit in different nodes, and the second
   * half is what makes the reference external). A line break separates different blocks.
   */
  private joinText(slices: TextSlice[]): string {
    let text = '';
    let previousBlock: Element | null = null;
    const blockOf = new Map<Element, Element | null>();
    for (const slice of slices) {
      const parent = slice.node.parentElement;
      let block: Element | null = null;
      if (parent) {
        if (!blockOf.has(parent)) blockOf.set(parent, nearestBlock(parent));
        block = blockOf.get(parent) ?? null;
      }
      if (text !== '' && block !== previousBlock) text += '\n';
      previousBlock = block;
      slice.start = text.length;
      text += slice.node.data;
    }
    return text;
  }
}

function nearestBlock(element: Element): Element | null {
  for (let current: Element | null = element; current; current = current.parentElement) {
    if (BLOCK_TAGS.has(current.tagName.toUpperCase())) return current;
  }
  return null;
}

/** The slice that contains `offset` (binary search: slices are sorted by start). */
function findSlice(slices: TextSlice[], offset: number): TextSlice | undefined {
  let low = 0;
  let high = slices.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const slice = slices[middle];
    if (!slice) return undefined;
    if (offset < slice.start) high = middle - 1;
    else if (offset >= slice.start + slice.node.data.length) low = middle + 1;
    else return slice;
  }
  return undefined;
}
