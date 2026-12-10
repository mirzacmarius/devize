import * as React from "react";
import type { TriggerIntent } from "../../utils/pending-trigger";

/**
 * Picks up what the trigger saw before this behavior arrived
 * (utils/pending-trigger.tsx): gives the focus back to the trigger that
 * replaced it, and opens the popup it was pressed for.
 */
export function useOpenOnArrival(
  { intent, hadFocus, trigger }: TriggerIntent,
  open: (kind: "pointer" | "keyboard") => void,
) {
  const opened = React.useRef(open);
  React.useLayoutEffect(() => {
    const pending = intent.current;
    intent.current = null;
    if (hadFocus.current || pending === "keyboard") {
      trigger.current?.focus({ preventScroll: true });
    }
    hadFocus.current = false;
    if (pending) opened.current(pending);
  }, [intent, hadFocus, trigger]);
}
