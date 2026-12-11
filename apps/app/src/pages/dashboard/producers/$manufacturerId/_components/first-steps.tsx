import { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@devize/ui/card";
import { Icons } from "@devize/ui/icons";
import { cn } from "@devize/ui/utils";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link } from "@/components/link";
import type { intentProps } from "@/components/on-intent";
import { useRun } from "@/components/use-run";
import { useRouter } from "@/lib/navigation";
import { useScopedI18n } from "@/locales/client";
import type { Profile } from "./types";

// What starts loading a dialog as someone is about to open it.
type Intent = ReturnType<typeof intentProps>;

type Sample = NonNullable<
  FunctionReturnType<typeof api.producerAgent.onboarding.sample>
>;

const steps = ["details", "firstNorm", "review", "published"] as const;
type Step = (typeof steps)[number];

/**
 * The producer's first steps after it claims its profile (ADR 0058): say who
 * it is, write a first norm (from the sample Devize AI prepared, when there
 * is one), send it for review, and see it in the catalog. It goes once every
 * step is done. The profile page loads it for the producer's own firm only.
 */
export function FirstSteps({
  profile,
  onDetails,
  onDatasheet,
  detailsIntent,
  datasheetIntent,
}: {
  profile: Profile;
  // None when the viewer can't edit the profile's details.
  onDetails?: () => void;
  onDatasheet: () => void;
  detailsIntent: Intent;
  datasheetIntent: Intent;
}) {
  const t = useScopedI18n("producers.firstSteps");
  const sample = useQuery(api.producerAgent.onboarding.sample, {
    manufacturerId: profile._id,
  });
  const published = profile.norms.length > 0;
  const done: Record<Step, boolean> = {
    details:
      profile.details !== null && Object.values(profile.details).some(Boolean),
    firstNorm: published || profile.drafts.length > 0,
    review:
      published || profile.drafts.some((norm) => norm.status === "review"),
    published,
  };
  if (steps.every((step) => done[step])) {
    return null;
  }
  // The first step not done yet is the one to work on.
  const current = steps.find((step) => !done[step]);

  return (
    <Card className="min-w-0">
      <CardHeader className="grid justify-stretch gap-1">
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="m-0 grid list-none gap-4 p-0">
          <StepRow
            done={done.details}
            current={current === "details"}
            title={t("details.title")}
            hint={t("details.hint")}
          >
            {onDetails && !done.details && (
              <Button
                size="sm"
                variant="outline"
                onClick={onDetails}
                {...detailsIntent}
              >
                {t("details.action")}
              </Button>
            )}
          </StepRow>
          <StepRow
            done={done.firstNorm}
            current={current === "firstNorm"}
            title={t("firstNorm.title")}
            hint={t("firstNorm.hint")}
          >
            {sample && !sample.draftId && !done.firstNorm && (
              <SampleOffer manufacturerId={profile._id} sample={sample} />
            )}
            {!done.firstNorm && (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={onDatasheet}
                  {...datasheetIntent}
                >
                  <Icons.AI aria-hidden />
                  {t("firstNorm.fromDatasheet")}
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <Link href="/catalog/new?for=producer">
                    <Plus aria-hidden />
                    {t("firstNorm.newNorm")}
                  </Link>
                </Button>
              </div>
            )}
          </StepRow>
          <StepRow
            done={done.review}
            current={current === "review"}
            title={t("review.title")}
            hint={t("review.hint")}
          >
            {sample?.draftId && !done.review && (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/catalog/${sample.draftId}`}>
                  {t("review.openSample")}
                </Link>
              </Button>
            )}
          </StepRow>
          <StepRow
            done={done.published}
            current={current === "published"}
            title={t("published.title")}
            hint={t("published.hint")}
          >
            {profile.viewer.canSeeStats && (
              <Button size="sm" variant="ghost" asChild>
                <Link href={`/producers/${profile._id}/stats`}>
                  {t("published.stats")}
                </Link>
              </Button>
            )}
          </StepRow>
        </ol>
      </CardContent>
    </Card>
  );
}

function StepRow({
  done,
  current,
  title,
  hint,
  children,
}: {
  done: boolean;
  current: boolean;
  title: string;
  hint: string;
  children?: ReactNode;
}) {
  const t = useScopedI18n("producers.firstSteps");
  return (
    <li
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2"
      aria-current={current ? "step" : undefined}
    >
      <span
        className={cn(
          "mt-0.5 grid size-5 place-items-center rounded-full border",
          done
            ? "border-transparent bg-success-soft text-success"
            : current
              ? "border-ink"
              : "border-border",
        )}
      >
        {done && <Icons.Check aria-hidden className="size-3.5" />}
      </span>
      <div className="grid gap-0.5">
        <p
          className={cn(
            "m-0 text-body font-medium",
            done ? "text-ink-3" : "text-ink",
          )}
        >
          {title}
          {done && <span className="sr-only"> ({t("done")})</span>}
        </p>
        {!done && <p className="m-0 text-body text-ink-2">{hint}</p>}
      </div>
      {!done && children && (
        <div className="col-start-2 grid justify-items-start gap-3">
          {children}
        </div>
      )}
    </li>
  );
}

/** The sample norm the agent wrote from the producer's public data sheet. */
function SampleOffer({
  manufacturerId,
  sample,
}: {
  manufacturerId: Profile["_id"];
  sample: Sample;
}) {
  const t = useScopedI18n("producers.firstSteps.sample");
  const start = useMutation(api.producerAgent.onboarding.startFromSample);
  const run = useRun();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <div className="grid max-w-2xl gap-2 rounded-md border border-border bg-sunken px-4 py-3">
      <p className="m-0 text-body font-medium text-ink">
        {t("title", { title: sample.title })}
      </p>
      <p className="m-0 text-body text-ink-2">
        {sample.datasheet ? (
          <>
            {t("fromSheet")}{" "}
            <a
              href={sample.datasheet.url}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-[4px]"
            >
              {sample.datasheet.title}
            </a>
            . {t("check")}
          </>
        ) : (
          `${t("fromAnySheet")} ${t("check")}`
        )}
      </p>
      {sample.checks.length > 0 && (
        <ul className="m-0 grid list-disc gap-1 pl-5 text-body text-ink-2">
          {sample.checks.slice(0, 3).map((check) => (
            <li key={check}>{check}</li>
          ))}
        </ul>
      )}
      <div>
        <Button
          size="sm"
          variant="ai"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const result = await run(() => start({ manufacturerId }));
            setBusy(false);
            if (result.ok) {
              router.push(`/catalog/${result.value}`);
            }
          }}
        >
          <Icons.AI aria-hidden />
          {t("action")}
        </Button>
      </div>
    </div>
  );
}
