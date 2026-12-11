import { intentProps } from "@/components/on-intent";
import type { Panel } from "./types";

// A Deviz's sheets and dialogs load as they're about to open, not with its
// page (byte budgets, ADR 0063): spread `panelIntent(kind)` on what opens
// one. estimate-panels.tsx renders them and knows where each one is, so the
// page's own file doesn't carry their list; it loads once the browser is
// idle (estimate-page.tsx), or with the first panel asked for.

/** The module that renders the panels: estimate-panels.tsx. */
export const loadPanels = () => import("./estimate-panels");

const intents = new Map<Panel["kind"], ReturnType<typeof intentProps>>();

/** Starts loading a panel on hover, focus or press of what opens it. */
export function panelIntent(kind: Panel["kind"]) {
  let intent = intents.get(kind);
  if (!intent) {
    intent = intentProps(() =>
      loadPanels().then((module) => module.preloadPanel(kind)),
    );
    intents.set(kind, intent);
  }
  return intent;
}
