import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { CardTitle } from "@devize/ui/card";
import { Suspense, useState } from "react";
import { onIntent } from "@/components/on-intent";
import { useScopedI18n } from "@/locales/client";
import { StatementDialog } from "./lazy-dialogs";
import type { ListedStatement, Overview } from "./types";

// A list to pick from only once there are two Situații: it loads then, and
// the title shows until it's here.
const StatementSelect = onIntent(() =>
  import("./statement-select").then((module) => module.StatementSelect),
);

/** The open Situație's title, and the way to the others once there are more. */
export function StatementPicker({
  statements,
  selected,
  onSelect,
}: {
  statements: ListedStatement[];
  selected: Id<"workStatements">;
  onSelect: (statementId: Id<"workStatements">) => void;
}) {
  const t = useScopedI18n("progress.list");
  const current = statements.find((statement) => statement._id === selected);
  const title = t("number", { number: current?.number ?? 1 });

  if (statements.length < 2) {
    return <CardTitle>{title}</CardTitle>;
  }

  return (
    <Suspense fallback={<CardTitle>{title}</CardTitle>}>
      <StatementSelect.Component
        statements={statements}
        selected={selected}
        title={title}
        onSelect={onSelect}
      />
    </Suspense>
  );
}

/** Starts the next Situație, from where the last one left off. */
export function NewStatementButton({
  overview,
  onCreated,
}: {
  overview: Overview;
  onCreated: (statementId: Id<"workStatements">) => void;
}) {
  const t = useScopedI18n("progress.list");
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Button
        type="button"
        {...StatementDialog.intent}
        onClick={() => setCreating(true)}
      >
        {t("new")}
      </Button>
      <StatementDialog.Component
        estimateId={overview.estimate._id}
        open={creating}
        defaultPeriodStart={overview.nextPeriodStart}
        onClose={() => setCreating(false)}
        onCreated={onCreated}
      />
    </>
  );
}
