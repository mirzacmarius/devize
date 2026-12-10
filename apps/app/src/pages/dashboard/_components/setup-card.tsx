import type { api } from "@devize/backend/convex/_generated/api";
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
import type { FunctionReturnType } from "convex/server";
import { Link } from "@/components/link";
import { useScopedI18n } from "@/locales/client";
import { newEstimateIntent } from "../estimates/_components/lazy-new-estimate-dialog";

type Overview = FunctionReturnType<typeof api.home.overview>;

/** The three steps a new firm has in front of it, each with its way there. */
export function SetupCard({
  setup,
  onNewEstimate,
}: {
  setup: Overview["setup"];
  onNewEstimate: () => void;
}) {
  const t = useScopedI18n("home.setup");
  const steps = [
    {
      key: "firm",
      done: setup.firmDetails,
      action: (
        <Button variant="outline" size="sm" asChild>
          <Link href="/settings">{t("firmAction")}</Link>
        </Button>
      ),
    },
    {
      key: "rates",
      done: setup.rates,
      action: (
        <Button variant="outline" size="sm" asChild>
          <Link href="/rates">{t("ratesAction")}</Link>
        </Button>
      ),
    },
    {
      key: "estimate",
      done: setup.estimates,
      action: (
        <Button
          variant="outline"
          size="sm"
          {...newEstimateIntent}
          onClick={onNewEstimate}
        >
          {t("estimateAction")}
        </Button>
      ),
    },
  ] as const;

  return (
    <Card>
      <CardHeader className="grid justify-stretch gap-1">
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="m-0 grid list-none gap-4 p-0">
          {steps.map((step, index) => (
            <li
              key={step.key}
              className="grid grid-cols-[auto_minmax(0,1fr)] gap-3"
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-6 place-items-center rounded-full text-pill tabular-nums",
                  step.done
                    ? "bg-success-dot/15 text-success-dot [&_svg]:size-3.5"
                    : "bg-tile text-ink-2",
                )}
              >
                {step.done ? <Icons.Check /> : index + 1}
              </span>
              <div className="grid justify-items-start gap-2">
                <p
                  className={cn(
                    "m-0 text-body",
                    step.done ? "text-ink-3" : "text-ink",
                  )}
                >
                  {t(step.key)}
                  {step.done && <span className="sr-only"> {t("done")}</span>}
                </p>
                {!step.done && step.action}
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
