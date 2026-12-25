/**
 * Which collapsible sections of the panel are open. The choice of the reader holds for every document until
 * the browser closes (see loadSections in src/core/storage.ts); a section never touched has its default state.
 */
import { createContext } from 'preact';
import { useCallback, useContext, useEffect, useMemo, useState } from 'preact/hooks';
import { loadSections, saveSection, type SectionName, type SectionStates } from '@/core/storage';

export interface Sections {
  states: SectionStates;
  setOpen: (name: SectionName, open: boolean) => void;
}

export const SectionsContext = createContext<Sections>({ states: {}, setOpen: () => undefined });

/** For the root of the panel, which stays mounted from one document to the next. */
export function useSections(): Sections {
  const [states, setStates] = useState<SectionStates>({});

  useEffect(() => {
    const load = () => {
      // Without the storage, the panel remembers its own sections only.
      void loadSections().then(setStatesFrom, () => undefined);
    };
    const setStatesFrom = (stored: SectionStates) => {
      setStates((current) => ({ ...current, ...stored }));
    };
    // The panel of another tab may have changed them while this one was hidden.
    const onVisibility = () => {
      if (globalThis.document.visibilityState === 'visible') load();
    };
    load();
    globalThis.document.addEventListener('visibilitychange', onVisibility);
    return () => {
      globalThis.document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const setOpen = useCallback((name: SectionName, open: boolean) => {
    setStates((current) => ({ ...current, [name]: open }));
    void saveSection(name, open).catch(() => undefined);
  }, []);

  return useMemo(() => ({ states, setOpen }), [states, setOpen]);
}

/** One section: its state, and what its header button does. */
export function useSection(name: SectionName, defaultOpen: boolean): [open: boolean, toggle: () => void] {
  const { states, setOpen } = useContext(SectionsContext);
  const open = states[name] ?? defaultOpen;
  return [
    open,
    () => {
      setOpen(name, !open);
    },
  ];
}
