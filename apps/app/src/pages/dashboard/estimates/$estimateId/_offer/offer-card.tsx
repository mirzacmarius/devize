import { api } from "@devize/backend/convex/_generated/api";
import { withdrawalDeadline } from "@devize/backend/convex/offers/consumer";
import { Button } from "@devize/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@devize/ui/card";
import { Icons } from "@devize/ui/icons";
import { Input } from "@devize/ui/input";
import { toast } from "@devize/ui/sonner";
import { StatusPill, type StatusPillProps } from "@devize/ui/status-pill";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Mail, MessageCircle } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Lei } from "@/components/amount";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Fact, FactList } from "@/components/fact-list";
import { FoldCard } from "@/components/fold-card";
import { PaymentStages } from "@/components/payment-schedule";
import { SignatureImage } from "@/components/signature/signature-image";
import { useRun } from "@/components/use-run";
import {
  formatDay,
  formatMoney,
  formatPercent,
  formatTime,
} from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import { panelIntent } from "../_components/panels";
import type { Estimate } from "../_components/types";
import { copyText, offerUrl, useOrigin, whatsappNumber } from "./offer-link";
import { OfferQuestions } from "./offer-questions";
import { OfferVariants } from "./offer-variants";

type Offer = NonNullable<
  FunctionReturnType<typeof api.offers.offers.forEstimate>
>;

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
    body = <LiveOffer estimate={estimate} offer={offer} />;
  } else if (offer.status === "accepted") {
    body = <AcceptedOffer estimate={estimate} offer={offer} />;
  } else if (offer.status === "declined") {
    body = <DeclinedOffer offer={offer} />;
  } else {
    body = (
      <EndedOffer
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
      <FoldCard id="offer" title={t("row")} lead={lead}>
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
      <CardContent>{body}</CardContent>
    </Card>
  );
}

/** How the client pays the offer's choice, stage by stage. */
function OfferPayment({
  offer,
  folded = false,
}: {
  offer: Offer;
  folded?: boolean;
}) {
  const t = useScopedI18n("offer");
  if (offer.paymentSchedule.length === 0) {
    return null;
  }
  if (folded) {
    return (
      <details>
        <summary className="text-meta text-ink-2 hover:text-ink">
          {t("paymentStages", { count: offer.paymentSchedule.length })}
        </summary>
        <div className="mt-2">
          <PaymentStages
            stages={offer.paymentSchedule}
            total={offer.choice.totals.total}
          />
        </div>
      </details>
    );
  }
  return (
    <div className="grid gap-1.5">
      <p className="m-0 text-meta text-ink-3">{t("payment")}</p>
      <PaymentStages
        stages={offer.paymentSchedule}
        total={offer.choice.totals.total}
      />
    </div>
  );
}

/** A link the client can still open: sharing it and following the visits. */
function LiveOffer({ estimate, offer }: { estimate: Estimate; offer: Offer }) {
  const t = useScopedI18n("offer");
  const locale = useCurrentLocale();
  const run = useRun();
  const withdraw = useMutation(api.offers.offers.withdraw);
  const firm = useQuery(api.accounts.organizations.get, {
    organizationId: estimate.organizationId,
  });
  const client = useQuery(
    api.accounts.clients.get,
    estimate.client ? { clientId: estimate.client._id } : "skip",
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const origin = useOrigin();
  const url = offerUrl(origin, offer.token);

  const message = [
    estimate.client
      ? t("shareGreeting", { name: estimate.client.name })
      : t("shareGreetingNoName"),
    t("shareText", {
      firm: firm?.name ?? "",
      title: estimate.title,
      link: url,
    }),
    t("shareHow"),
  ].join("\n");
  const phone = whatsappNumber(client?.phone);
  const whatsapp = `https://wa.me/${phone ?? ""}?text=${encodeURIComponent(message)}`;
  const email = `mailto:${encodeURIComponent(client?.email ?? "")}?subject=${encodeURIComponent(
    t("emailSubject", { firm: firm?.name ?? "", title: estimate.title }),
  )}&body=${encodeURIComponent(message)}`;

  const copy = async () => {
    if (await copyText(url)) {
      toast.success(t("copied"));
    } else {
      toast.error(t("copyFailed"));
    }
  };

  const confirmWithdraw = async () => {
    setBusy(true);
    const result = await run(
      () => withdraw({ offerId: offer._id }),
      t("withdrawDone"),
    );
    setBusy(false);
    if (result.ok) {
      setConfirming(false);
    }
  };

  const facts = [
    t("sentOn", { date: formatDay(offer.sentAt, locale) }),
    offer.expiresAt !== undefined &&
      t("expiresOn", { date: formatDay(offer.expiresAt, locale) }),
    offer.paymentSchedule.length === 0 &&
      offer.depositPercent !== undefined &&
      t("deposit", { percent: formatPercent(offer.depositPercent, locale) }),
    offer.consumer && t("consumer"),
    offer.createdByName && t("madeBy", { name: offer.createdByName }),
  ].filter(Boolean);

  return (
    <>
      <div className="grid gap-1.5">
        <label htmlFor="offer-link" className="text-meta text-ink-3">
          {t("link")}
        </label>
        <div className="flex gap-2">
          <Input
            id="offer-link"
            readOnly
            value={url}
            onFocus={(event) => event.target.select()}
            className="min-w-0 font-mono text-code"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t("copy")}
            onClick={copy}
          >
            <Icons.Copy aria-hidden />
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" asChild>
          <a href={whatsapp} target="_blank" rel="noreferrer">
            <MessageCircle aria-hidden />
            {t("whatsapp")}
          </a>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <a href={email}>
            <Mail aria-hidden />
            {t("email")}
          </a>
        </Button>
        <Button variant="link" className="text-meta" asChild>
          <a href={`/o/${offer.token}`} target="_blank" rel="noreferrer">
            {t("openAsClient")}
          </a>
        </Button>
      </div>
      <OfferPayment offer={offer} folded />
      <div className="grid gap-1 text-meta text-ink-2">
        <span>{facts.join("\u00a0· ")}</span>
        <span>
          {offer.viewCount === 0 || offer.lastViewedAt === undefined
            ? t("notViewed")
            : t("views", {
                count: offer.viewCount,
                date: formatDay(offer.lastViewedAt, locale),
                time: formatTime(offer.lastViewedAt, locale),
              })}
        </span>
      </div>
      {(offer.variants.length > 0 || offer.optionalItems.length > 0) && (
        <ChoiceBox label={t("looking")} offer={offer} />
      )}
      <OfferQuestions offerId={offer._id} assistant={offer.assistant} live />
      <Button
        type="button"
        variant="link"
        className="justify-self-start text-meta text-ink-2"
        onClick={() => setConfirming(true)}
      >
        {t("withdraw")}
      </Button>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={t("withdrawTitle")}
        description={t("withdrawDescription")}
        confirm={t("withdrawConfirm")}
        destructive
        busy={busy}
        onConfirm={confirmWithdraw}
      />
    </>
  );
}

/** The Variantă and works the client looks at, or accepted, and their total. */
function ChoiceBox({ label, offer }: { label?: string; offer: Offer }) {
  const t = useScopedI18n("offer");
  const locale = useCurrentLocale();
  const { choice } = offer;
  const total = formatMoney(choice.totals.total, locale);
  return (
    <div className="grid gap-1">
      {label && <p className="m-0 text-meta text-ink-3">{label}</p>}
      <FactList>
        <Fact label={t("choice")}>
          {choice.variantName ??
            (offer.variants.length > 0 && offer.baseLabel
              ? offer.baseLabel
              : t("defaultChoice"))}
        </Fact>
        <Fact label={choice.totals.vat !== 0 ? t("total") : t("totalNoVat")}>
          <Lei value={total} />
        </Fact>
      </FactList>
      {choice.excluded.length > 0 && (
        <p className="m-0 text-meta text-ink-3">
          {t("without", {
            items: choice.excluded.map((item) => item.title).join(", "),
          })}
        </p>
      )}
    </div>
  );
}

/** The client's yes: who signed, when, for what, and their signature. */
function AcceptedOffer({
  estimate,
  offer,
}: {
  estimate: Estimate;
  offer: Offer;
}) {
  const t = useScopedI18n("offer");
  const locale = useCurrentLocale();
  const { signature } = offer;
  const signedAt = signature?.signedAt ?? offer.decidedAt;
  const name = signature?.name ?? estimate.client?.name ?? "";
  return (
    <>
      {signedAt !== undefined && (
        <p className="m-0 text-body text-ink">
          {t("accepted", {
            name,
            date: formatDay(signedAt, locale),
            time: formatTime(signedAt, locale),
          })}
        </p>
      )}
      {/* The total is the Deviz's own unless the client chose among some. */}
      {(offer.variants.length > 0 || offer.optionalItems.length > 0) && (
        <ChoiceBox offer={offer} />
      )}
      <div className="grid gap-2">
        <OfferPayment offer={offer} folded />
        <SigningEvidence estimate={estimate} offer={offer} />
      </div>
      <OfferQuestions
        offerId={offer._id}
        assistant={offer.assistant}
        live={false}
      />
      <ClientViewLink token={offer.token} />
    </>
  );
}

/**
 * What stands behind the client's signature (Legea 214/2024): the hash of
 * what they signed, where they signed from, and the copy emailed to them.
 */
function SigningEvidence({
  estimate,
  offer,
}: {
  estimate: Estimate;
  offer: Offer;
}) {
  const t = useScopedI18n("offer.evidence");
  const tOffer = useScopedI18n("offer");
  const locale = useCurrentLocale();
  const { signature } = offer;
  if (!signature) {
    return null;
  }
  const evidence = signature.evidence ?? {};
  const facts = [
    evidence.address && t("address", { address: evidence.address }),
    evidence.userAgent && t("browser", { browser: evidence.userAgent }),
    signature.earlyStart && t("earlyStart"),
    offer.consumer &&
      t("withdrawalUntil", {
        date: formatDay(withdrawalDeadline(signature.signedAt), locale),
      }),
    offer.confirmation
      ? t("confirmation", {
          email: offer.confirmation.email,
          date: formatDay(offer.confirmation.sentAt, locale),
        })
      : !estimate.client?.email && t("noConfirmation"),
  ].filter((fact): fact is string => typeof fact === "string");
  return (
    <details>
      <summary className="text-meta text-ink-2 hover:text-ink">
        {t("title")}
      </summary>
      {signature.path ? (
        <div className="mt-2 rounded-md border border-border px-2">
          <SignatureImage
            path={signature.path}
            label={tOffer("signatureLabel", { name: signature.name })}
          />
        </div>
      ) : (
        <p className="m-0 mt-2 text-meta text-ink-3">
          {tOffer("typedSignature")}
        </p>
      )}
      <ul className="m-0 mt-2 grid list-none gap-1 p-0 text-meta text-ink-2">
        {signature.contentHash && (
          <li className="break-all font-mono text-code">
            {t("code", { hash: signature.contentHash })}
          </li>
        )}
        {facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
    </details>
  );
}

/** The client's no, with their reason when they gave one. */
function DeclinedOffer({ offer }: { offer: Offer }) {
  const t = useScopedI18n("offer");
  const locale = useCurrentLocale();
  return (
    <>
      {offer.decidedAt !== undefined && (
        <p className="m-0 text-body text-ink">
          {t("declined", { date: formatDay(offer.decidedAt, locale) })}
        </p>
      )}
      <p className="m-0 whitespace-pre-line text-body text-ink-2">
        {offer.declineReason
          ? t("declineReason", { reason: offer.declineReason })
          : t("noReason")}
      </p>
      <OfferQuestions
        offerId={offer._id}
        assistant={offer.assistant}
        live={false}
      />
      <p className="m-0 text-meta text-ink-3">{t("closed")}</p>
    </>
  );
}

/** A link that stopped working, withdrawn or expired, and the way to a new one. */
function EndedOffer({ offer, action }: { offer: Offer; action: ReactNode }) {
  const t = useScopedI18n("offer");
  const locale = useCurrentLocale();
  return (
    <>
      <p className="m-0 text-body text-ink-2">
        {offer.status === "expired" && offer.expiresAt !== undefined
          ? t("expired", { date: formatDay(offer.expiresAt, locale) })
          : t("withdrawn")}
      </p>
      {action}
    </>
  );
}

function ClientViewLink({ token }: { token: string }) {
  const t = useScopedI18n("offer");
  return (
    <Button variant="link" className="justify-self-start text-meta" asChild>
      <a href={`/o/${token}`} target="_blank" rel="noreferrer">
        {t("openAsClient")}
      </a>
    </Button>
  );
}
