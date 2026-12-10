import { onIntentDialog } from "@/components/on-intent";

/**
 * The new Deviz dialog (new-estimate-dialog.tsx), loaded as it's about to
 * open: spread `newEstimateIntent` on what opens it.
 */
export const {
  Component: NewEstimateDialog,
  preload: preloadNewEstimateDialog,
  intent: newEstimateIntent,
} = onIntentDialog(() =>
  import("./new-estimate-dialog").then((module) => module.NewEstimateDialog),
);
