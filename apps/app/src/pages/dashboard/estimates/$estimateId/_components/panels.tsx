import { intentProps, onIntent, onIntentDialog } from "@/components/on-intent";
import type { Panel } from "./types";

// A Deviz's sheets and dialogs load as they're about to open, not with its
// page (byte budgets, ADR 0056): spread `panelIntent(kind)` on what opens
// one, and estimate-page.tsx renders them from their first opening on.

export const DetailsSheet = onIntentDialog(() =>
  import("./details-sheet").then((module) => module.DetailsSheet),
);
export const OfferDialog = onIntentDialog(() =>
  import("../_offer/offer-dialog").then((module) => module.OfferDialog),
);
export const MarkupsDialog = onIntentDialog(() =>
  import("./markups-dialog").then((module) => module.MarkupsDialog),
);
export const TargetPriceDialog = onIntentDialog(() =>
  import("./target-dialog").then((module) => module.TargetPriceDialog),
);
export const ProposalSheet = onIntentDialog(() =>
  import("../_proposal/proposal-sheet").then((module) => module.ProposalSheet),
);
export const OmissionsSheet = onIntentDialog(() =>
  import("../_proposal/omissions-sheet").then(
    (module) => module.OmissionsSheet,
  ),
);
export const AddNormSheet = onIntentDialog(() =>
  import("./add-norm-sheet").then((module) => module.AddNormSheet),
);
export const CustomItemDialog = onIntentDialog(() =>
  import("./custom-item-dialog").then((module) => module.CustomItemDialog),
);
// These two take what they edit instead of `open`.
export const ItemDialog = onIntent(() =>
  import("./item-dialog").then((module) => module.ItemDialog),
);
export const SectionDialog = onIntent(() =>
  import("./section-dialog").then((module) => module.SectionDialog),
);

const intents: Record<Panel["kind"], ReturnType<typeof intentProps>> = {
  details: DetailsSheet.intent,
  offer: OfferDialog.intent,
  markups: MarkupsDialog.intent,
  target: TargetPriceDialog.intent,
  proposal: ProposalSheet.intent,
  omissions: OmissionsSheet.intent,
  addNorm: AddNormSheet.intent,
  custom: CustomItemDialog.intent,
  item: intentProps(ItemDialog.preload),
  newSection: intentProps(SectionDialog.preload),
  section: intentProps(SectionDialog.preload),
};

/** Starts loading a panel on hover, focus or press of what opens it. */
export function panelIntent(kind: Panel["kind"]) {
  return intents[kind];
}
