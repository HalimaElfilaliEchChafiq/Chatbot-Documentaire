import { type RefObject, useEffect, useSyncExternalStore } from 'react';

/** Whether a media query matches. The server renders the wide layout. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', changed);
      return () => list.removeEventListener('change', changed);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Makes a panel that covers the page behave like a dialog: focus moves in, stays in and returns afterwards. */
export function useOverlay(panel: RefObject<HTMLElement | null>, covering: boolean) {
  useEffect(() => {
    const element = panel.current;
    if (!covering || !element) return;
    const before = document.activeElement;
    const silenced: Element[] = [];
    for (let level: Element = element; level.parentElement; level = level.parentElement) {
      for (const sibling of level.parentElement.children) {
        if (sibling !== level && !sibling.hasAttribute('inert')) {
          sibling.setAttribute('inert', '');
          silenced.push(sibling);
        }
      }
      if (level.parentElement === document.body) break;
    }
    element.focus();
    return () => {
      silenced.forEach((item) => item.removeAttribute('inert'));
      if (before instanceof HTMLElement) before.focus();
    };
  }, [panel, covering]);
}

export function useEscape(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onEscape();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, onEscape]);
}
