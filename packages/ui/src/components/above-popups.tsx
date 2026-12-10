"use client";

import * as React from "react";
import { keepAbovePopups } from "../utils/top-layer";

/**
 * Shows its children above every popup, dialogs included, and keeps them
 * usable while a modal is open: for the toasts, whose buttons a dialog's
 * backdrop would otherwise cover. The wrapper takes no room; the children
 * keep their own fixed position.
 */
function AbovePopups({ children }: { children?: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    return keepAbovePopups(element);
  }, []);
  return (
    <div
      ref={ref}
      className="m-0 h-0 w-0 overflow-visible border-0 bg-transparent p-0 [inset:auto]"
    >
      {children}
    </div>
  );
}

export { AbovePopups };
