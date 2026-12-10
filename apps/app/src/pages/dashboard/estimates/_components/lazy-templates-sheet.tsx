import { onIntentDialog } from "@/components/on-intent";

/**
 * The Șabloane sheet (templates-sheet.tsx), loaded as it's about to open:
 * spread `templatesIntent` on what opens it.
 */
export const { Component: TemplatesSheet, intent: templatesIntent } =
  onIntentDialog(() =>
    import("./templates-sheet").then((module) => module.TemplatesSheet),
  );
