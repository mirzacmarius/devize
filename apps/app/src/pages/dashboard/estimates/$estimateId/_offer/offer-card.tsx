import { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@devize/ui/card";
import { StatusPill, type StatusPillProps } from "@devize/ui/status-pill";
import { useQuery } from "convex/react";
import { type ReactNode, Suspense } from "react";
import { FoldCard } from "@/components/fold-card";
import { onIntent } from "@/components/on-intent";
import { formatDay } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import { panelIntent } from "../_components/panels";
import type { Estimate } from "../_components/types";
import type { Offer } from "./offer-states";
import { OfferVariants } from "./offer-variants";

// How a made Ofertă stands loads with it: once the Deviz has one, or on
// intent to open the row that folds it.
const LiveOffer = onIntent(() =>
  import("./offer-states").then((module) => module.LiveOffer),
);
const AcceptedOffer = onIntent(() =>
  import("./offer-states").then((module) => module.AcceptedOffer),
);
const DeclinedOffer = onIntent(() =>
  import("./offer-states").then((module) => module.DeclinedOffer),
);
const EndedOffer = onIntent(() =>
  import("./offer-states").then((module) => module.EndedOffer),
);

const tones: Record<Offer["status"], StatusPillProps["tone"]> = {
  draft: "neutral",
  sent: "neutral",
  viewed: "neutral",
  accepted: "success",
  declined: "declined",
  expired: "warning",
  withdrawn: "neutral",
};

/**
 * The Deviz's Ofertă as the firm follows it: making the client's link and
 * sending it, the client's visits and what they look at, and their answer
 * with the signature.
 */
export function OfferCard({
  estimate,
  onCreate,
}: {
  estimate: Estimate;
  onCreate: () => void;
}) {
  const t = useScopedI18n("offer");
  const locale = useCurrentLocale();
  const offer = useQuery(api.offers.offers.forEstimate, {
    estimateId: estimate._id,
  });
  if (offer === undefined) {
    return null;
  }

  const open = estimate.status === "draft" || estimate.status === "sent";
  const empty = estimate.lineItems.length === 0;
  const createButton = (label: string) =>
    open ? (
      <>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={empty}
          {...panelIntent("offer")}
          onClick={onCreate}
          className="justify-self-start"
        >
          {label}
        </Button>
        {empty && <p className="m-0 text-meta text-ink-3">{t("empty")}</p>}
      </>
    ) : (
      <p className="m-0 text-meta text-ink-3">{t("closed")}</p>
    );

  let body: ReactNode;
  if (offer === null) {
    body = (
      <>
        <p className="m-0 text-meta text-ink-2">
          {estimate.status === "draft" && empty ? t("empty") : t("hint")}
        </p>
        {/* A draft has it in its header; one already marked sent only here. */}
        {estimate.status !== "draft" && createButton(t("create"))}
        <OfferVariants estimate={estimate} />
      </>
    );
  } else if (offer.status === "sent" || offer.status === "viewed") {
    body = <LiveOffer.Component estimate={estimate} offer={offer} />;
  } else if (offer.status === "accepted") {
    body = <AcceptedOffer.Component estimate={estimate} offer={offer} />;
  } else if (offer.status === "declined") {
    body = <DeclinedOffer.Component offer={offer} />;
  } else {
    body = (
      <EndedOffer.Component
        offer={offer}
        action={
          <>
            <OfferVariants estimate={estimate} />
            {createButton(t("newLink"))}
          </>
        }
      />
    );
  }

  // Nothing to follow yet on a draft, and nothing left to follow once signed:
  // the row says so and the rest stays a click away.
  const signedAt = offer?.signature?.signedAt ?? offer?.decidedAt;
  const lead =
    offer === null && estimate.status === "draft"
      ? t("notCreated")
      : offer?.status === "accepted"
        ? signedAt === undefined
          ? t("status.accepted")
          : t("acceptedLead", { date: formatDay(signedAt, locale) })
        : undefined;
  if (lead) {
    return (
      <FoldCard
        id="offer"
        title={t("row")}
        lead={lead}
        preload={offer ? AcceptedOffer.preload : undefined}
      >
        {body}
      </FoldCard>
    );
  }

  return (
    <Card id="offer" className="scroll-mt-4">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        {offer && (
          <StatusPill tone={tones[offer.status]}>
            {t(`status.${offer.status}`)}
          </StatusPill>
        )}
      </CardHeader>
      <CardContent>
        <Suspense fallback={null}>{body}</Suspense>
      </CardContent>
    </Card>
  );
}
