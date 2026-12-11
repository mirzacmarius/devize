import { formatQuantity, formatUnit } from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import { ResourceTable } from "./resource-table";
import type { LineItem } from "./types";

/**
 * What an opened line item shows under its row: the tender's position it
 * comes from, its notes and its resources. Loads as a row is reached for
 * (line-items-card.tsx; byte budgets, ADR 0063).
 */
export function ItemDetails({
  item,
  editable,
}: {
  item: LineItem;
  editable: boolean;
}) {
  return (
    <>
      {item.tenderRef && <TenderRef item={item} />}
      {item.notes && (
        <p className="m-0 whitespace-pre-line text-body text-ink-2">
          {item.notes}
        </p>
      )}
      <ResourceTable item={item} editable={editable} />
    </>
  );
}

/**
 * The tender's own position for a line item imported from its lists: the
 * number, code and text, and the authority's unit and quantity, which the
 * forms print whatever the Deviz counts in.
 */
function TenderRef({ item }: { item: LineItem }) {
  const t = useScopedI18n("estimate");
  const locale = useCurrentLocale();
  const ref = item.tenderRef;
  if (!ref) {
    return null;
  }
  return (
    <div className="grid gap-0.5 rounded-md bg-sunken px-3 py-2 text-meta">
      <p className="m-0 text-caption text-ink-3">{t("tenderRef.title")}</p>
      <p className="m-0 text-ink-2">
        {[
          t("tenderRef.position", { position: ref.position }),
          ref.code,
          ref.quantity !== undefined && ref.unit
            ? `${formatQuantity(ref.quantity, locale)} ${formatUnit(ref.unit, locale)}`
            : undefined,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {ref.text && (
        <p className="m-0 whitespace-pre-line text-ink-2">{ref.text}</p>
      )}
    </div>
  );
}
