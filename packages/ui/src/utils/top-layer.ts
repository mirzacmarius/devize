// Elements that stay usable above every popup, like the toasts. Popups open
// in the browser's top layer, above anything a z-index can lift, so such an
// element goes there too, and UI-SDK keeps it above each new popup and out of
// a modal's inert page. That binding comes with the popups' code, which a
// page loads on intent (components/overlays/persistent.ts): until then no
// popup is open, so there is nothing to stay above.

type Bind = (element: HTMLElement) => () => void;

const kept = new Map<HTMLElement, (() => void) | undefined>();
let bind: Bind | undefined;

/** Puts the element in the top layer and keeps it above every popup. */
export function keepAbovePopups(element: HTMLElement): () => void {
  element.popover = "manual";
  element.showPopover?.();
  kept.set(element, bind?.(element));
  return () => {
    kept.get(element)?.();
    kept.delete(element);
    if (element.isConnected) element.hidePopover?.();
  };
}

/** Called by the popups' code once it's loaded. */
export function bindPersistentElements(next: Bind) {
  if (bind) return;
  bind = next;
  for (const [element, release] of kept) {
    if (!release) kept.set(element, next(element));
  }
}
