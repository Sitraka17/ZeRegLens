/**
 * Tells which unit the reader is looking at, so that the side panel can follow the page.
 * Read-only: an IntersectionObserver on the elements reported by the adapter.
 */
export class VisibleUnitTracker {
  private observer: IntersectionObserver | undefined;
  private readonly visible = new Set<string>();
  private current: string | null = null;

  constructor(
    /** Unit ids in document order, each with its element. */
    private readonly units: readonly { id: string; element: Element }[],
    private readonly onChange: (unitId: string | null) => void,
  ) {}

  start(): void {
    if (this.observer || this.units.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const idOf = new Map<Element, string>(this.units.map((unit) => [unit.element, unit.id]));
    // A unit is "current" when it crosses the upper part of the viewport.
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = idOf.get(entry.target);
          if (!id) continue;
          if (entry.isIntersecting) this.visible.add(id);
          else this.visible.delete(id);
        }
        this.publish();
      },
      { rootMargin: '-10% 0px -55% 0px', threshold: 0 },
    );
    for (const unit of this.units) this.observer.observe(unit.element);
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.visible.clear();
    this.current = null;
  }

  private publish(): void {
    // First visible unit in document order; when none is in the band, keep the last one.
    const next = this.units.find((unit) => this.visible.has(unit.id))?.id ?? this.current;
    if (next === this.current) return;
    this.current = next;
    this.onChange(next);
  }
}
