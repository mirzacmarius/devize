import { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import { useQuery } from "convex/react";
import { useState } from "react";
import { onIntentDialog } from "@/components/on-intent";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import type { Estimate } from "../_components/types";

// The sheet, with its editor and swap picker, loads as it's about to open.
const VariantsSheet = onIntentDialog(() =>
  import("./variants-sheet").then((module) => module.VariantsSheet),
);

/**
 * The Deviz's Variante for the Ofertă, as a line on its card: which there are,
 * and the sheet to make and change them.
 */
export function OfferVariants({ estimate }: { estimate: Estimate }) {
  const t = useScopedI18n("offer.variants");
  const locale = useCurrentLocale();
  const data = useQuery(api.offers.variants.forEstimate, {
    estimateId: estimate._id,
  });
  const [open, setOpen] = useState(false);
  const editable = estimate.lockedAt === undefined;
  if (data === undefined || (!editable && data.variants.length === 0)) {
    return null;
  }
  const names = data.variants.map((variant) => variant.name);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-3">
      <div className="grid min-w-0 gap-0.5">
        <span className="text-body text-ink">{t("title")}</span>
        <span className="text-meta text-ink-3">
          {names.length === 0
            ? t("none")
            : t("some", {
                names: new Intl.ListFormat(locale).format([
                  t("baseInList"),
                  ...names,
                ]),
              })}
        </span>
      </div>
      <Button
        type="button"
        variant="link"
        {...VariantsSheet.intent}
        onClick={() => setOpen(true)}
      >
        {!editable ? t("view") : names.length === 0 ? t("add") : t("edit")}
      </Button>
      <VariantsSheet.Component
        estimate={estimate}
        variants={data}
        open={open}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
