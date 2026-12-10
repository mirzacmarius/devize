import type { Id } from "@devize/backend/convex/_generated/dataModel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@devize/ui/select";
import { formatCalendarDate } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import type { ListedStatement } from "./types";

/** The open Situație's title, which opens the list of the others. */
export function StatementSelect({
  statements,
  selected,
  title,
  onSelect,
}: {
  statements: ListedStatement[];
  selected: Id<"workStatements">;
  title: string;
  onSelect: (statementId: Id<"workStatements">) => void;
}) {
  const t = useScopedI18n("progress.list");
  const tStatus = useScopedI18n("progress.status");
  const locale = useCurrentLocale();
  return (
    <Select
      value={selected}
      onValueChange={(value) => onSelect(value as Id<"workStatements">)}
    >
      <SelectTrigger
        aria-label={t("pick")}
        // A title that opens, so it starts where the card's other titles do.
        className="-ml-[9px] h-8 w-auto gap-1.5 border-transparent bg-transparent px-2 text-title-card hover:border-transparent hover:bg-tile"
      >
        <SelectValue>{title}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {statements.map((statement) => (
          <SelectItem key={statement._id} value={statement._id}>
            {[
              t("number", { number: statement.number }),
              t("period", {
                start: formatCalendarDate(statement.periodStart, locale),
                end: formatCalendarDate(statement.periodEnd, locale),
              }),
              tStatus(statement.status),
            ].join(" · ")}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
