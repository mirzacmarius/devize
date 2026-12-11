import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Count } from "@devize/ui/badge";
import { Button } from "@devize/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@devize/ui/card";
import { DropdownMenu, DropdownMenuTrigger } from "@devize/ui/dropdown-menu";
import { Icons } from "@devize/ui/icons";
import { StatusPill } from "@devize/ui/status-pill";
import {
  Table,
  TableBody,
  TableCell,
  TableGroupRow,
  TableHead,
  TableHeader,
  TableRow,
} from "@devize/ui/table";
import { cn } from "@devize/ui/utils";
import { useMutation } from "convex/react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Fragment, type ReactNode, Suspense, useRef, useState } from "react";
import { useNormSource } from "@/components/norm-source";
import {
  intentProps,
  OnceShown,
  onIntent,
  useIdlePreload,
} from "@/components/on-intent";
import { useRun } from "@/components/use-run";
import { useScrolledPast } from "@/components/use-scrolled-past";
import {
  formatMoney,
  formatQuantity,
  formatUnit,
  keepUnits,
} from "@/lib/format";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";
import { groupLines, type NumberedItem, type SectionGroup } from "./groups";
import { panelIntent } from "./panels";
import type { Estimate, LineItem, OpenPanel, Section, Updates } from "./types";

// The rows' menus and what an opened row shows load as they're reached for,
// or once the browser is idle (byte budgets, ADR 0063).
const InlineNumber = onIntent(() =>
  import("@/components/inline-number").then((module) => module.InlineNumber),
);
const EmptyItems = onIntent(() =>
  import("./empty-items").then((module) => module.EmptyItems),
);
const LockedNote = onIntent(() =>
  import("./locked-note").then((module) => module.LockedNote),
);
const ItemDetails = onIntent(() =>
  import("./item-details").then((module) => module.ItemDetails),
);
const detailsIntent = intentProps(ItemDetails.preload);
const menus = () => import("./line-item-menus");
const SectionMenuContent = onIntent(() =>
  menus().then((module) => module.SectionMenuContent),
);
const ItemMenuContent = onIntent(() =>
  menus().then((module) => module.ItemMenuContent),
);
const AddMenuContent = onIntent(() =>
  menus().then((module) => module.AddMenuContent),
);
const preloadMenus = () =>
  Promise.all([
    SectionMenuContent.preload(),
    ItemMenuContent.preload(),
    AddMenuContent.preload(),
  ]);
const menuIntent = intentProps(preloadMenus);

type Group = SectionGroup<Section, LineItem>;

// The card is a size container, so the columns follow its width, not the
// screen's: beside the checks at 1280 px it's narrower than alone at 1024 px.
// A narrow card drops the number and quantity columns, a mid-size one the
// unit price, and the item's own lines then show what they held.
const FROM_MID = "hidden [@container(min-width:38rem)]:table-cell";
const FROM_WIDE = "hidden [@container(min-width:44rem)]:table-cell";
const NARROW_ONLY = "[@container(min-width:38rem)]:hidden";
const MID_UP = "hidden [@container(min-width:38rem)]:block";
const MID_ONLY =
  "hidden [@container(min-width:38rem)]:inline [@container(min-width:44rem)]:hidden";
// The item column starts right after the number, or at the card's edge without it.
const ITEM_CELL = "pl-0";
const NESTED_ITEM_CELL = "pl-3 [@container(min-width:38rem)]:pl-4";
// So heads and section names start where the titles do: past the number where
// it's in the cell, at the cell's start where it has a column of its own.
const TITLE_CELL = "pl-7 [@container(min-width:38rem)]:pl-0";
const NESTED_TITLE_CELL = "pl-10 [@container(min-width:38rem)]:pl-4";

/**
 * A property of a row, on its quietest line: a dot and a word, both in the
 * state's colour, as everywhere else.
 */
function RowTag({
  tone,
  children,
}: {
  tone: "danger" | "warning" | "ai";
  children: ReactNode;
}) {
  return <StatusPill tone={tone}>{children}</StatusPill>;
}

/**
 * A price the shops have changed since: the warning's dot beside it, its word
 * for screen readers and under the pointer.
 */
function StaleMark({ label }: { label: string }) {
  return (
    <StatusPill tone="warning" title={label} className="mr-2">
      <span className="sr-only">{label}</span>
    </StatusPill>
  );
}

/** Lei for one unit of a line item, all kinds of resources together. */
function unitPrice(item: LineItem) {
  const { material, labor, equipment, transport } = item.unitCost;
  return Math.round((material + labor + equipment + transport) * 100) / 100;
}

/**
 * The Articole de deviz, by Obiect and Capitol, with their quantities and
 * values. A row opens to show its resources.
 */
export function LineItemsCard({
  estimate,
  updates,
  editable,
  open,
}: {
  estimate: Estimate;
  updates: Updates | undefined;
  editable: boolean;
  open: OpenPanel;
}) {
  const t = useScopedI18n("estimate");
  const tProposal = useScopedI18n("proposal");
  useIdlePreload(preloadMenus);
  const addMenu = useMenu();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const groups = groupLines(estimate.sections, estimate.lineItems);
  const count = estimate.lineItems.length;
  const isEmpty = count === 0 && estimate.sections.length === 0;
  // The heads stick once the header has gone under the page's bar: its 44 px
  // and the 6 px the heads rise into the header.
  const header = useRef<HTMLDivElement>(null);
  const stuck = useScrolledPast(header, !isEmpty, 50);
  const newNorms = new Set(updates?.normUpdates.map((u) => u.lineItemId));
  const newPrices = new Set(updates?.priceChanges.map((c) => c.lineItemId));
  // The last item of each section, so an item moved there goes to its end.
  const lastItems = new Map<string, Id<"lineItems">>();
  for (const item of estimate.lineItems) {
    lastItems.set(item.sectionId ?? "", item._id);
  }

  const toggle = (itemId: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });

  const rows = (items: readonly NumberedItem<LineItem>[], nested: boolean) =>
    items.map(({ item, index }, position) => (
      <ItemRows
        key={item._id}
        item={item}
        index={index}
        nested={nested}
        siblings={items.map((row) => row.item)}
        position={position}
        sections={estimate.sections}
        lastItems={lastItems}
        editable={editable}
        expanded={expanded.has(item._id)}
        onToggle={() => toggle(item._id)}
        newNorm={newNorms.has(item._id)}
        newPrice={newPrices.has(item._id)}
        open={open}
      />
    ));

  const sectionRows = (group: Group, nested: boolean, siblings: Group[]) => (
    <Fragment key={group.section._id}>
      <SectionRow
        group={group}
        nested={nested}
        siblings={siblings.map((sibling) => sibling.section)}
        editable={editable}
        open={open}
      />
      {rows(group.items, nested)}
      {group.items.length === 0 && group.chapters.length === 0 && (
        <TableRow className="hover:bg-transparent">
          <TableCell className={FROM_MID} />
          <TableCell
            colSpan={4}
            className={cn(
              "text-meta text-ink-3",
              nested ? NESTED_ITEM_CELL : ITEM_CELL,
            )}
          >
            <p className="m-0 pl-7 [@container(min-width:38rem)]:pl-0">
              {t("sections.empty")}
            </p>
          </TableCell>
        </TableRow>
      )}
      {group.chapters.map((chapter) =>
        sectionRows(chapter, true, group.chapters),
      )}
    </Fragment>
  );

  return (
    <Card>
      {/* The title, its count and what it's in on one baseline, and the
          note or the buttons at the end on it too. The title stands where a
          button's words would put it, with buttons or without. */}
      <CardHeader ref={header} className="flex-wrap items-baseline">
        <div className="flex items-baseline gap-2 pt-1">
          <CardTitle>{t("items.title")}</CardTitle>
          <Count tone="plain">{count}</Count>
          <span className="ml-1 text-meta text-ink-3">{t("items.inLei")}</span>
        </div>
        {editable && (
          <div className="flex flex-wrap items-center gap-2">
            {/* An empty Deviz offers these in its empty state. */}
            {!isEmpty && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-ai hover:text-ai"
                  {...panelIntent("proposal")}
                  onClick={() => open({ kind: "proposal" })}
                >
                  <Icons.AI aria-hidden />
                  {tProposal("open")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-r-none"
                  {...panelIntent("addNorm")}
                  onClick={() => open({ kind: "addNorm" })}
                >
                  <Plus aria-hidden />
                  {t("items.addNorm")}
                </Button>
              </>
            )}
            <DropdownMenu
              open={addMenu.open}
              onOpenChange={addMenu.onOpenChange}
            >
              <DropdownMenuTrigger asChild>
                {isEmpty ? (
                  <Button variant="outline" size="sm" {...menuIntent}>
                    {t("items.addSection")}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    className="-ml-[9px] w-8 rounded-l-none px-0"
                    aria-label={t("items.addMore")}
                    {...menuIntent}
                  >
                    <ChevronDown aria-hidden />
                  </Button>
                )}
              </DropdownMenuTrigger>
              <OnceShown when={addMenu.open}>
                <AddMenuContent.Component isEmpty={isEmpty} open={open} />
              </OnceShown>
            </DropdownMenu>
          </div>
        )}
        {!editable && (
          <Suspense fallback={null}>
            <LockedNote.Component
              estimateId={estimate._id}
              label={t("items.locked")}
              className="max-sm:hidden"
            />
          </Suspense>
        )}
      </CardHeader>
      <CardContent className="[container-type:inline-size]">
        {isEmpty ? (
          <Suspense fallback={null}>
            <EmptyItems.Component
              estimate={estimate}
              editable={editable}
              open={open}
            />
          </Suspense>
        ) : (
          <Table bleed className="items-table" data-stuck={stuck || undefined}>
            <TableHeader>
              <TableRow>
                <TableHead className={cn("w-7 text-right", FROM_MID)}>
                  #
                </TableHead>
                <TableHead className={TITLE_CELL}>
                  {t("items.columns.item")}
                </TableHead>
                {/* Over the numbers, not over the unit that follows them. */}
                <TableHead
                  className={cn("w-[104px] pr-9 text-right", FROM_MID)}
                >
                  {t("items.columns.quantity")}
                </TableHead>
                <TableHead className={cn("w-[88px] text-right", FROM_WIDE)}>
                  {t("items.columns.unitPrice")}
                </TableHead>
                <TableHead className="w-[100px] text-right">
                  {t("items.columns.value")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows(groups.loose, false)}
              {groups.sections.map((group) =>
                sectionRows(group, false, groups.sections),
              )}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function SectionRow({
  group,
  nested,
  siblings,
  editable,
  open,
}: {
  group: Group;
  nested: boolean;
  siblings: Section[];
  editable: boolean;
  open: OpenPanel;
}) {
  const t = useScopedI18n("estimate");
  const locale = useCurrentLocale();
  const { section } = group;

  return (
    // The same cells as an item row, since which columns show depends on the
    // card's width and a span can't follow it.
    <TableGroupRow className="items-band group/band">
      <TableCell className={cn("band-start", FROM_MID)} />
      <TableCell
        className={cn(
          "band-start",
          nested ? NESTED_TITLE_CELL : TITLE_CELL,
          editable && "relative",
        )}
      >
        <div
          className={cn(
            "flex min-w-0 flex-wrap items-baseline gap-x-2",
            editable && "pr-9",
          )}
        >
          {section.kind === "object" && (
            <span className="text-caption text-ink-3">
              {t("sections.object")}
            </span>
          )}
          {section.code && (
            <span className="text-meta tabular-nums text-ink-3">
              {section.code}
            </span>
          )}
          <span className="text-body font-medium text-ink">{section.name}</span>
        </div>
        {editable && (
          <div className="absolute right-1 top-1/2 -translate-y-1/2">
            <SectionMenu group={group} siblings={siblings} open={open} />
          </div>
        )}
      </TableCell>
      <TableCell className={FROM_MID} />
      <TableCell className={FROM_WIDE} />
      <TableCell className="band-end whitespace-nowrap text-right font-medium tabular-nums">
        {formatMoney(group.total, locale)}
      </TableCell>
    </TableGroupRow>
  );
}

/** What can be done to an Obiect or a Capitol. */
function SectionMenu({
  group,
  siblings,
  open,
}: {
  group: Group;
  siblings: Section[];
  open: OpenPanel;
}) {
  const t = useScopedI18n("estimate");
  const menu = useMenu();
  return (
    <DropdownMenu open={menu.open} onOpenChange={menu.onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          // With a pointer it shows on the band it belongs to.
          className="size-8 focus-visible:opacity-100 data-[state=open]:opacity-100 group-hover/band:opacity-100 [@media(hover:hover)]:opacity-0"
          aria-label={t("sections.menu", { name: group.section.name })}
          {...menuIntent}
        >
          <Icons.More aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <OnceShown when={menu.open}>
        <SectionMenuContent.Component
          key={menu.opened}
          group={group}
          siblings={siblings}
          open={open}
        />
      </OnceShown>
    </DropdownMenu>
  );
}

function ItemRows({
  item,
  index,
  nested,
  siblings,
  position,
  sections,
  lastItems,
  editable,
  expanded,
  onToggle,
  newNorm,
  newPrice,
  open,
}: {
  item: LineItem;
  index: number;
  nested: boolean;
  siblings: LineItem[];
  position: number;
  sections: Section[];
  lastItems: ReadonlyMap<string, Id<"lineItems">>;
  editable: boolean;
  expanded: boolean;
  onToggle: () => void;
  newNorm: boolean;
  newPrice: boolean;
  open: OpenPanel;
}) {
  const t = useScopedI18n("estimate");
  const locale = useCurrentLocale();
  const update = useMutation(api.estimates.lineItems.update);
  const run = useRun();
  const missingPrice = item.resources.some(
    (resource) => resource.priceSource === "missing",
  );
  const tags = [
    missingPrice && (
      <RowTag key="missing" tone="danger">
        {t("tags.missingPrice")}
      </RowTag>
    ),
    item.confidence !== undefined && (
      <RowTag key="ai" tone="ai">
        {t("tags.ai")}
      </RowTag>
    ),
    editable && newNorm && (
      <RowTag key="norm" tone="warning">
        {t("tags.newNorm")}
      </RowTag>
    ),
  ]
    .filter(Boolean)
    .slice(0, 2);
  const detailsId = `item-${item._id}`;
  // The quantity as text, where the field shows it: on a locked Deviz, and
  // while the field loads, after the page shows (byte budgets, ADR 0063).
  const quantity = (
    <span className="-my-1.5 tabular-nums">
      {formatQuantity(item.quantity, locale)}
    </span>
  );
  const unit = formatUnit(item.unit, locale);
  const price = formatMoney(unitPrice(item), locale);
  // A price the shops have changed since, while it can still be updated: a dot
  // by the price and the price in the warning's colour, wherever it shows; the
  // rail says it in words, once.
  const stale = editable && newPrice && (
    <StaleMark label={t("tags.oldPrice")} />
  );
  // Own items without a code are stored with a dash, for the printed forms.
  const code = item.code === "–" ? undefined : item.code;
  const source = useItemSource()(item);
  const tenderPosition =
    item.tenderRef &&
    t("tenderRef.position", { position: item.tenderRef.position });

  return (
    <>
      <TableRow className="items-row group/row [&>td]:py-[11px] [@container(min-width:38rem)]:[&>td]:h-14 [@container(min-width:38rem)]:[&>td]:py-2">
        <TableCell
          className={cn(
            "text-right align-top tabular-nums text-ink-3",
            FROM_MID,
          )}
        >
          {/* Gives way to the chevron where the row is reached for. */}
          <span
            className={cn(
              "transition-opacity group-focus-within/row:opacity-0 group-hover/row:opacity-0",
              expanded && "opacity-0",
            )}
          >
            {index}
          </span>
        </TableCell>
        <TableCell
          className={cn(
            "relative align-top",
            nested ? NESTED_ITEM_CELL : ITEM_CELL,
          )}
        >
          <button
            type="button"
            {...detailsIntent}
            onClick={onToggle}
            aria-expanded={expanded}
            aria-controls={detailsId}
            className={cn(
              "group relative grid w-full min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] gap-y-0.5 rounded-xs text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@container(min-width:38rem)]:grid-cols-[minmax(0,1fr)]",
              // Room for the row's menu where it's always shown; with a pointer
              // it floats over the row's end, only while it's asked for.
              editable && "[@media(hover:none)]:pr-9",
            )}
          >
            <ChevronRight
              aria-hidden
              className={cn(
                // In the number's column: 23 of them at rest would be 23 things
                // to look past.
                "absolute right-full top-0.5 mr-3 size-4 text-ink-3 opacity-0 transition-[opacity,transform] group-focus-within/row:opacity-100 group-hover/row:opacity-100",
                MID_UP,
                expanded && "rotate-90 opacity-100",
              )}
            />
            <span
              className={cn(
                "w-4 text-right tabular-nums text-ink-3",
                NARROW_ONLY,
              )}
            >
              {index}
            </span>
            <span className="text-body text-ink [text-wrap:pretty] group-hover:underline">
              {keepUnits(item.title)}
            </span>
            {/* Every row the same, so the eye knows where to find it. */}
            <span className="hidden text-meta tabular-nums text-ink-3 [@container(min-width:38rem)]:block">
              {[tenderPosition, code, source]
                .filter(Boolean)
                .map((part, place) => (
                  <Fragment key={part}>
                    {place > 0 && " · "}
                    <span className="whitespace-nowrap">{part}</span>
                  </Fragment>
                ))}
              <span className={MID_ONLY}>
                {" · "}
                <span
                  className={cn("whitespace-nowrap", stale && "text-warning")}
                >
                  {stale}
                  {t("items.pricePerUnit", { price, unit })}
                </span>
              </span>
              {tags.length > 0 && "\u2002"}
              {tags.length > 0 && (
                <span className="inline-flex flex-wrap gap-x-2">{tags}</span>
              )}
            </span>
            <span
              className={cn(
                "col-start-2 flex items-baseline justify-between gap-3 text-meta tabular-nums text-ink-3",
                NARROW_ONLY,
              )}
            >
              <span className={cn(stale && "text-warning")}>
                {stale}
                {t("items.quantityTimesPrice", {
                  quantity: formatQuantity(item.quantity, locale),
                  unit,
                  price,
                })}
              </span>
              <span className="whitespace-nowrap text-body text-ink">
                {formatMoney(item.totals.total, locale)}
              </span>
            </span>
            {/* A phone has what it needs in the title and the amounts. */}
            {(tenderPosition || source || tags.length > 0) && (
              <span
                className={cn(
                  "col-start-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-ink-3",
                  NARROW_ONLY,
                )}
              >
                {(tenderPosition || source) && (
                  <span>
                    {[tenderPosition, source].filter(Boolean).join(" · ")}
                  </span>
                )}
                {tags}
              </span>
            )}
          </button>
          {editable && (
            <div className="absolute right-1 top-1">
              <ItemMenu
                item={item}
                siblings={siblings}
                position={position}
                sections={sections}
                lastItems={lastItems}
                newNorm={newNorm}
                open={open}
              />
            </div>
          )}
        </TableCell>
        <TableCell className={cn("whitespace-nowrap pr-0 align-top", FROM_MID)}>
          {/* Held to the cell's end, so a long number grows to the left and
              stays in line with the others. */}
          <div className="flex items-baseline justify-end">
            {editable ? (
              <Suspense fallback={quantity}>
                <InlineNumber.Component
                  value={item.quantity}
                  format={(value) => formatQuantity(value, locale)}
                  label={t("quantityOf", { title: item.title })}
                  // Up by the field's padding, level with the item's first line.
                  className="-my-1.5 group-hover/row:border-input group-hover/row:border-b-edge"
                  onCommit={(value) =>
                    run(() => update({ lineItemId: item._id, quantity: value }))
                  }
                />
              </Suspense>
            ) : (
              quantity
            )}
            <span className="ml-2 min-w-7 text-left text-ink-3">{unit}</span>
          </div>
        </TableCell>
        <TableCell
          className={cn(
            "text-right align-top tabular-nums text-ink-2",
            FROM_WIDE,
            stale && "text-warning",
          )}
        >
          {stale}
          {price}
        </TableCell>
        <TableCell
          className={cn(
            // A row's figure in ink at the text's weight: the bands and the total
            // carry the weight.
            "align-top text-right tabular-nums text-ink",
            FROM_MID,
          )}
        >
          {formatMoney(item.totals.total, locale)}
        </TableCell>
      </TableRow>
      {expanded && (
        <TableRow id={detailsId} className="hover:bg-transparent">
          <TableCell className={FROM_MID} />
          <TableCell
            colSpan={4}
            className={cn("pt-0", nested ? NESTED_ITEM_CELL : ITEM_CELL)}
          >
            {/* No width of its own, so the wide resource table scrolls
                inside the row instead of widening the whole table. */}
            <div className="grid w-0 min-w-full gap-2 pl-7 [@container(min-width:38rem)]:pl-0">
              <Suspense fallback={null}>
                <ItemDetails.Component item={item} editable={editable} />
              </Suspense>
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

/**
 * Where a line item comes from, when that's worth saying on its row: "normă
 * ROCKWOOL · v2", "articol propriu". A first version of a base norm, the usual
 * case, says nothing.
 */
function useItemSource() {
  const t = useScopedI18n("estimate");
  const normSource = useNormSource();
  return (item: LineItem): string | undefined => {
    if (item.origin !== "norm") {
      return t(`origins.${item.origin}`);
    }
    const norm = item.norm;
    if (!norm) {
      return t("origins.deletedNorm");
    }
    if (norm.source === "base" && norm.version <= 1) {
      return undefined;
    }
    const version = norm.version > 1 ? ` · v${norm.version}` : "";
    return `${normSource(norm)}${version}`;
  };
}

function ItemMenu(props: {
  item: LineItem;
  siblings: LineItem[];
  position: number;
  sections: Section[];
  lastItems: ReadonlyMap<string, Id<"lineItems">>;
  newNorm: boolean;
  open: OpenPanel;
}) {
  const t = useScopedI18n("estimate");
  const menu = useMenu();
  return (
    <DropdownMenu open={menu.open} onOpenChange={menu.onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          // With a pointer it shows on the row it belongs to.
          className="size-8 bg-card focus-visible:opacity-100 data-[state=open]:opacity-100 group-hover/row:opacity-100 [@media(hover:hover)]:opacity-0"
          aria-label={t("items.menu", { title: props.item.title })}
          {...menuIntent}
        >
          <Icons.More aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <OnceShown when={menu.open}>
        <ItemMenuContent.Component key={menu.opened} {...props} />
      </OnceShown>
    </DropdownMenu>
  );
}

/** A row's menu: whether it's open, and how many times it has been. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(0);
  return {
    open,
    opened,
    onOpenChange: (next: boolean) => {
      setOpen(next);
      if (next) {
        setOpened((count) => count + 1);
      }
    },
  };
}
