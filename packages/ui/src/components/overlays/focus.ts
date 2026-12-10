/**
 * Radix's `onCloseAutoFocus` on UI-SDK's `finalFocus`: the handler gets an
 * event it may cancel after moving the focus itself, which then stays where
 * it put it. Otherwise UI-SDK returns the focus as usual.
 */
export function closeAutoFocus(
  handler: (event: Event) => void,
): HTMLElement | undefined {
  const event = new Event("closeAutoFocus", { cancelable: true });
  handler(event);
  if (!event.defaultPrevented) return undefined;
  const active = document.activeElement;
  return active instanceof HTMLElement ? active : undefined;
}
