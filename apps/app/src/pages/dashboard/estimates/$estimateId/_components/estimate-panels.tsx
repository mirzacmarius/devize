import { OnceShown, onIntent, onIntentDialog } from "@/components/on-intent";
import type { Estimate, Panel } from "./types";

// Each panel loads as it's about to open: panels.tsx starts the download.
const DetailsSheet = onIntentDialog(() =>
  import("./details-sheet").then((module) => module.DetailsSheet),
);
const OfferDialog = onIntentDialog(() =>
  import("../_offer/offer-dialog").then((module) => module.OfferDialog),
);
const MarkupsDialog = onIntentDialog(() =>
  import("./markups-dialog").then((module) => module.MarkupsDialog),
);
const TargetPriceDialog = onIntentDialog(() =>
  import("./target-dialog").then((module) => module.TargetPriceDialog),
);
const ProposalSheet = onIntentDialog(() =>
  import("../_proposal/proposal-sheet").then((module) => module.ProposalSheet),
);
const OmissionsSheet = onIntentDialog(() =>
  import("../_proposal/omissions-sheet").then(
    (module) => module.OmissionsSheet,
  ),
);
const AddNormSheet = onIntentDialog(() =>
  import("./add-norm-sheet").then((module) => module.AddNormSheet),
);
const CustomItemDialog = onIntentDialog(() =>
  import("./custom-item-dialog").then((module) => module.CustomItemDialog),
);
// These two take what they edit instead of `open`.
const ItemDialog = onIntent(() =>
  import("./item-dialog").then((module) => module.ItemDialog),
);
const SectionDialog = onIntent(() =>
  import("./section-dialog").then((module) => module.SectionDialog),
);

const preloads: Record<Panel["kind"], () => Promise<unknown>> = {
  details: DetailsSheet.preload,
  offer: OfferDialog.preload,
  markups: MarkupsDialog.preload,
  target: TargetPriceDialog.preload,
  proposal: ProposalSheet.preload,
  omissions: OmissionsSheet.preload,
  addNorm: AddNormSheet.preload,
  custom: CustomItemDialog.preload,
  item: ItemDialog.preload,
  newSection: SectionDialog.preload,
  section: SectionDialog.preload,
};

/** Starts loading a panel, for panels.tsx's `panelIntent`. */
export function preloadPanel(kind: Panel["kind"]) {
  return preloads[kind]();
}

/**
 * A Deviz's sheets and dialogs, each from its first opening on, so it can
 * slide out when it closes.
 */
export function EstimatePanels({
  estimate,
  panel,
  setPanel,
}: {
  estimate: Estimate;
  panel: Panel | null;
  setPanel: (panel: Panel | null) => void;
}) {
  const close = () => setPanel(null);
  return (
    <>
      <DetailsSheet.Component
        estimate={estimate}
        open={panel?.kind === "details"}
        onClose={close}
      />
      <OfferDialog.Component
        estimate={estimate}
        open={panel?.kind === "offer"}
        onClose={close}
      />
      <MarkupsDialog.Component
        estimate={estimate}
        open={panel?.kind === "markups"}
        onClose={close}
      />
      <TargetPriceDialog.Component
        estimate={estimate}
        open={panel?.kind === "target"}
        onClose={close}
      />
      <ProposalSheet.Component
        estimate={estimate}
        open={panel?.kind === "proposal"}
        onClose={close}
      />
      <OmissionsSheet.Component
        estimate={estimate}
        open={panel?.kind === "omissions"}
        onClose={close}
      />
      <AddNormSheet.Component
        estimate={estimate}
        open={panel?.kind === "addNorm"}
        sectionId={panel?.kind === "addNorm" ? panel.sectionId : undefined}
        onClose={close}
        onCustom={(sectionId) => setPanel({ kind: "custom", sectionId })}
      />
      <CustomItemDialog.Component
        estimate={estimate}
        open={panel?.kind === "custom"}
        sectionId={panel?.kind === "custom" ? panel.sectionId : undefined}
        onClose={close}
      />
      <OnceShown when={panel?.kind === "item"}>
        <ItemDialog.Component
          item={panel?.kind === "item" ? panel.item : null}
          onClose={close}
        />
      </OnceShown>
      <OnceShown
        when={panel?.kind === "section" || panel?.kind === "newSection"}
      >
        <SectionDialog.Component
          estimate={estimate}
          panel={
            panel?.kind === "section" || panel?.kind === "newSection"
              ? panel
              : null
          }
          onClose={close}
        />
      </OnceShown>
    </>
  );
}
