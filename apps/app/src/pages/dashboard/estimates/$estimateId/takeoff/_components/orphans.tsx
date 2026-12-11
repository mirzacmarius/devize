import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@devize/ui/select";
import { useMutation } from "convex/react";
import { Trash2 } from "lucide-react";
import { useRun } from "@/components/use-run";
import { formatQuantity, formatUnit } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import { TakeoffName } from "./items-card";
import type { Item, Takeoff } from "./types";

/** Takeoffs without an Articol: to hang on one, or to remove. */
export function Orphans({
  orphans,
  items,
  locked,
}: {
  orphans: readonly Takeoff[];
  items: readonly Item[];
  locked: boolean;
}) {
  const t = useScopedI18n("takeoff.items");
  const locale = useCurrentLocale();
  const link = useMutation(api.takeoffs.takeoffs.link);
  const remove = useMutation(api.takeoffs.takeoffs.remove);
  const run = useRun();
  return (
    <div className="mt-6 grid gap-2">
      <h3 className="m-0 text-title-card text-ink">{t("orphansTitle")}</h3>
      <p className="m-0 text-meta text-ink-3">{t("orphansDescription")}</p>
      <ul className="m-0 grid list-none gap-2 p-0">
        {orphans.map((takeoff) => (
          <li
            key={takeoff._id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border px-3 py-2 text-body"
          >
            <span className="min-w-0 flex-1 basis-56">
              <span className="text-ink">
                <TakeoffName takeoff={takeoff} />
              </span>
              <span className="text-ink-3">
                {" · "}
                {formatQuantity(takeoff.total, locale)}{" "}
                {formatUnit(takeoff.unit, locale)}
              </span>
            </span>
            {!locked && (
              <span className="flex items-center gap-2">
                <Select
                  onValueChange={(lineItemId) =>
                    void run(
                      () =>
                        link({
                          takeoffId: takeoff._id,
                          lineItemId: lineItemId as Id<"lineItems">,
                        }),
                      t("linked"),
                    )
                  }
                >
                  <SelectTrigger className="h-8 w-56" aria-label={t("linkTo")}>
                    <SelectValue placeholder={t("linkTo")} />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((item) => (
                      <SelectItem key={item._id} value={item._id}>
                        {item.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 text-ink-3"
                  aria-label={t("remove")}
                  onClick={() =>
                    void run(
                      () => remove({ takeoffId: takeoff._id }),
                      t("removed"),
                    )
                  }
                >
                  <Trash2 aria-hidden />
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
