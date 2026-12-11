import { onIntentDialog, useIdlePreload } from "@/components/on-intent";
import type { ConfirmDialogProps } from "./confirm-dialog-content";

const Dialog = onIntentDialog(() =>
  import("./confirm-dialog-content").then(
    (module) => module.ConfirmDialogContent,
  ),
);

/**
 * Asks before a step that's hard to undo: publish, archive, delete, leave.
 * The dialog isn't part of the page's first download: it loads once the
 * browser is idle, or when it first opens (byte budgets, ADR 0063).
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  useIdlePreload(Dialog.preload);
  return <Dialog.Component {...props} />;
}
