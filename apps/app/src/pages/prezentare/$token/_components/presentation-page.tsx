import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { EmptyState } from "@devize/ui/empty-state";
import { Icons } from "@devize/ui/icons";
import { useMutation, useQuery } from "convex/react";
import { type ReactNode, useEffect, useRef } from "react";
import { Link } from "@/components/link";
import { useRouteParam } from "@/components/use-route-param";
import { useScopedI18n } from "@/locales/client";

/**
 * What Devize is to one Producător (ADR 0058): what contractors already do
 * with its products, the sample norm the agent wrote for it, how taking part
 * works and what it gets, and the way to claim its profile. Every fact is
 * Devize's own count or the firm's public data sheet.
 */
export function PresentationPage() {
  const token = useRouteParam("token");
  const t = useScopedI18n("presentation");
  const view = useQuery(api.producerAgent.presentations.view, { token });
  useNoteView(token, view?.status === "open");

  if (view === undefined) {
    return (
      <p role="status" className="m-0 text-center text-body text-ink-3">
        {t("loading")}
      </p>
    );
  }
  if (view === null) {
    return (
      <Notice title={t("missingTitle")} description={t("missingDescription")} />
    );
  }
  if (view.status === "expired") {
    return (
      <Notice
        title={t("expiredTitle")}
        description={t("expiredDescription", { firm: view.firm })}
      />
    );
  }

  const { firm } = view;
  return (
    <article className="mx-auto grid w-full max-w-[640px] gap-8">
      <header className="grid gap-3">
        <h1 className="m-0 text-title-page text-ink [text-wrap:balance]">
          {t("heading", { firm })}
        </h1>
        <p className="m-0 text-body text-ink-2 sm:text-lead">{t("lead")}</p>
      </header>

      {(view.firms !== undefined || view.searchers !== undefined) && (
        <Section title={t("demandTitle")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {view.firms !== undefined && (
              <Figure
                count={view.firms}
                label={t("firms", { count: view.firms })}
              />
            )}
            {view.searchers !== undefined && (
              <Figure
                count={view.searchers}
                label={t("searchers", { count: view.searchers })}
              />
            )}
          </div>
          <p className="m-0 text-meta text-ink-3">{t("demandNote")}</p>
        </Section>
      )}

      {view.sample && (
        <Section title={t("sampleTitle")}>
          <p className="m-0 text-body text-ink">
            {t("sample", { product: view.sample.product })}{" "}
            {t("sampleResources", { count: view.sample.resources })}
          </p>
          <p className="m-0 text-body text-ink-2">
            {t("sampleNext", { firm })}
          </p>
        </Section>
      )}

      <Section title={t("stepsTitle")}>
        <ol className="m-0 grid list-none gap-3 p-0">
          {[
            t("steps.claim", { firm }),
            t("steps.norms"),
            t("steps.review"),
            t("steps.stats"),
          ].map((step, index) => (
            <li
              key={step}
              className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-body text-ink"
            >
              <span
                aria-hidden
                className="grid size-6 place-items-center rounded-full border border-border text-meta text-ink-2"
              >
                {index + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section title={t("getsTitle", { firm })}>
        <ul className="m-0 grid list-disc gap-2 pl-5 text-body text-ink">
          <li>{t("gets.profile")}</li>
          <li>{t("gets.norms", { firm })}</li>
          <li>{t("gets.stats")}</li>
        </ul>
      </Section>

      <ClaimCall
        firm={firm}
        manufacturerId={view.manufacturerId}
        claimed={view.claimed}
      />
    </article>
  );
}

/** Counts the visit once per page load; the server skips repeats. */
function useNoteView(token: string, open: boolean) {
  const noteView = useMutation(api.producerAgent.presentations.noteView);
  const noted = useRef(false);
  useEffect(() => {
    if (!open || noted.current) {
      return;
    }
    noted.current = true;
    // The count only informs Devize, so a failure needn't bother the visitor.
    noteView({ token }).catch(() => undefined);
  }, [noteView, open, token]);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <h2 className="m-0 text-title-card text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Figure({ count, label }: { count: number; label: string }) {
  return (
    <p className="m-0 grid gap-1 rounded-lg border border-card-border bg-card p-4">
      <span className="text-title-page text-ink tabular-nums">{count}</span>
      <span className="text-body text-ink-2">{label}</span>
    </p>
  );
}

/**
 * The way in: claiming the profile, which needs an account with the firm's
 * address (or the claim link our email carries), or opening it once claimed.
 */
function ClaimCall({
  firm,
  manufacturerId,
  claimed,
}: {
  firm: string;
  manufacturerId: Id<"manufacturers">;
  claimed: boolean;
}) {
  const t = useScopedI18n("presentation");
  return (
    <footer className="grid justify-items-start gap-3 border-card-border border-t pt-6">
      <Button asChild>
        <Link href={`/producers/${manufacturerId}`}>
          {claimed ? t("openProfile", { firm }) : t("claim")}
        </Link>
      </Button>
      <p className="m-0 text-body text-ink-2">
        {claimed ? t("claimedHint", { firm }) : t("claimHint")}
      </p>
      <p className="m-0 text-body text-ink-2">{t("questions")}</p>
    </footer>
  );
}

function Notice({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="mx-auto w-full max-w-[520px]">
      <EmptyState
        icon={<Icons.Problem />}
        title={title}
        description={description}
      />
    </div>
  );
}
