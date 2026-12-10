import { onIntentDialog } from "@/components/on-intent";

/**
 * The client sheet (client-sheet.tsx), loaded as it's about to open: spread
 * `clientSheetIntent` on what opens it.
 */
export const {
  Component: ClientSheet,
  preload: preloadClientSheet,
  intent: clientSheetIntent,
} = onIntentDialog(() =>
  import("./client-sheet").then((module) => module.ClientSheet),
);
