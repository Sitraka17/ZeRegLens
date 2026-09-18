/**
 * Scrolls to an element of the page and flashes a frame around it.
 * The frame lives in its own closed shadow root, attached to <html>: the target element itself is never
 * touched (no class, no inline style), and the overlay removes itself.
 */
export const OVERLAY_ATTRIBUTE = 'data-reglens-overlay';

/** Room left above the target: EUR-Lex and most institutional sites have a sticky header. */
const TOP_OFFSET = 96;
const FLASH_MS = 1600;

export function scrollToElement(element: Element): void {
  const view = element.ownerDocument.defaultView;
  if (!view) return;
  const reducedMotion = view.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const top = element.getBoundingClientRect().top + view.scrollY - TOP_OFFSET;
  view.scrollTo({ top: Math.max(0, top), behavior: reducedMotion ? 'auto' : 'smooth' });
  flash(element, reducedMotion);
}

export function removeOverlays(root: Document): void {
  for (const overlay of Array.from(root.querySelectorAll(`[${OVERLAY_ATTRIBUTE}]`))) overlay.remove();
}

function flash(element: Element, reducedMotion: boolean): void {
  const ownerDocument = element.ownerDocument;
  const view = ownerDocument.defaultView;
  if (!view) return;
  removeOverlays(ownerDocument);

  const rect = element.getBoundingClientRect();
  const host = ownerDocument.createElement('div');
  host.setAttribute(OVERLAY_ATTRIBUTE, '');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:absolute;top:0;left:0;width:0;height:0;pointer-events:none;z-index:2147483646;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const frame = ownerDocument.createElement('div');
  frame.style.cssText = [
    'position:absolute',
    `top:${rect.top + view.scrollY - 6}px`,
    `left:${rect.left + view.scrollX - 8}px`,
    `width:${rect.width + 16}px`,
    `height:${Math.min(rect.height, view.innerHeight) + 12}px`,
    'box-sizing:border-box',
    'border:2px solid #ffcc00',
    'border-radius:6px',
    'background:rgba(255,204,0,0.12)',
    'pointer-events:none',
    `transition:opacity ${reducedMotion ? 0 : 600}ms ease-out`,
    'opacity:1',
  ].join(';');
  shadow.append(frame);
  ownerDocument.documentElement.append(host);

  view.setTimeout(() => {
    frame.style.opacity = '0';
  }, FLASH_MS - 600);
  view.setTimeout(() => {
    host.remove();
  }, FLASH_MS);
}
