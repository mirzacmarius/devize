import { intentProps, onIntent, onIntentDialog } from "@/components/on-intent";

// The page's dialogs and sheets load as they're about to open, not with the
// page (byte budgets, ADR 0063): spread `.intent` on what opens one.

export const StatementDialog = onIntentDialog(() =>
  import("./statement-dialog").then((module) => module.StatementDialog),
);
export const ApproveDialog = onIntentDialog(() =>
  import("./approve-dialog").then((module) => module.ApproveDialog),
);
export const GuaranteeDialog = onIntentDialog(() =>
  import("./guarantee-dialogs").then((module) => module.GuaranteeDialog),
);
export const ReleaseDialog = onIntentDialog(() =>
  import("./guarantee-dialogs").then((module) => module.ReleaseDialog),
);
// These two take what they show instead of `open`: render them inside
// `<OnceShown>`.
const attachment = onIntent(() =>
  import("./attachment-dialog").then((module) => module.AttachmentDialog),
);
export const AttachmentDialog = {
  ...attachment,
  intent: intentProps(attachment.preload),
};
const reception = onIntent(() =>
  import("./reception-sheet").then((module) => module.ReceptionSheet),
);
export const ReceptionSheet = {
  ...reception,
  intent: intentProps(reception.preload),
};
