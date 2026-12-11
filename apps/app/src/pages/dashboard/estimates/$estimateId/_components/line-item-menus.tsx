import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@devize/ui/dropdown-menu";
import { useMutation } from "convex/react";
import { useState } from "react";
import { useRun } from "@/components/use-run";
import { useScopedI18n } from "@/locales/client";
import { orderedSections, type SectionGroup } from "./groups";
import { panelIntent } from "./panels";
import type { LineItem, OpenPanel, Section } from "./types";

type Group = SectionGroup<Section, LineItem>;

// The Articole's menus, loaded as one is about to open (line-items-card.tsx;
// byte budgets, ADR 0063). Each opening starts them afresh, so a delete asked
// for and left is asked for again.

/** More ways to add to the Articole: an own item, a Capitol, an Obiect. */
export function AddMenuContent({
  isEmpty,
  open,
}: {
  isEmpty: boolean;
  open: OpenPanel;
}) {
  const t = useScopedI18n("estimate");
  return (
    <DropdownMenuContent align="end">
      {!isEmpty && (
        <>
          <DropdownMenuItem
            {...panelIntent("custom")}
            onSelect={() => open({ kind: "custom" })}
          >
            {t("items.addCustom")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuItem
        {...panelIntent("newSection")}
        onSelect={() => open({ kind: "newSection", sectionKind: "chapter" })}
      >
        {t("sections.newChapter")}
      </DropdownMenuItem>
      <DropdownMenuItem
        {...panelIntent("newSection")}
        onSelect={() => open({ kind: "newSection", sectionKind: "object" })}
      >
        {t("sections.newObject")}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}

/** What can be done with an Obiect or Capitol. */
export function SectionMenuContent({
  group,
  siblings,
  open,
}: {
  group: Group;
  siblings: Section[];
  open: OpenPanel;
}) {
  const t = useScopedI18n("estimate");
  const move = useMutation(api.estimates.sections.move);
  const remove = useMutation(api.estimates.sections.remove);
  const run = useRun();
  const [confirming, setConfirming] = useState(false);
  const { section } = group;
  const place = siblings.findIndex((sibling) => sibling._id === section._id);
  const isEmpty = group.items.length === 0 && group.chapters.length === 0;

  // Sections move among their siblings: right after the one two places up to
  // go up, after the next one to go down.
  const moveTo = (afterId: Id<"sections"> | undefined) =>
    run(() => move({ sectionId: section._id, afterId }));

  return (
    <DropdownMenuContent align="end" className="min-w-52">
      <DropdownMenuItem
        {...panelIntent("addNorm")}
        onSelect={() => open({ kind: "addNorm", sectionId: section._id })}
      >
        {t("sections.addNormHere")}
      </DropdownMenuItem>
      <DropdownMenuItem
        {...panelIntent("custom")}
        onSelect={() => open({ kind: "custom", sectionId: section._id })}
      >
        {t("sections.addCustomHere")}
      </DropdownMenuItem>
      {section.kind === "object" && (
        <DropdownMenuItem
          {...panelIntent("newSection")}
          onSelect={() =>
            open({
              kind: "newSection",
              sectionKind: "chapter",
              parentId: section._id,
            })
          }
        >
          {t("sections.addChapterHere")}
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        {...panelIntent("section")}
        onSelect={() => open({ kind: "section", section })}
      >
        {t("sections.rename")}
      </DropdownMenuItem>
      {place > 0 && (
        <DropdownMenuItem onSelect={() => moveTo(siblings[place - 2]?._id)}>
          {t("moveUp")}
        </DropdownMenuItem>
      )}
      {place < siblings.length - 1 && (
        <DropdownMenuItem onSelect={() => moveTo(siblings[place + 1]?._id)}>
          {t("moveDown")}
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        className="text-danger focus:text-danger"
        onSelect={(event) => {
          if (!confirming) {
            event.preventDefault();
            setConfirming(true);
            return;
          }
          void run(
            () =>
              remove({
                sectionId: section._id,
                withContents: !isEmpty,
              }),
            t("sections.deleted", { name: section.name }),
          );
        }}
      >
        {confirming
          ? isEmpty
            ? t("confirmDelete")
            : t("sections.confirmDeleteAll")
          : t("sections.delete")}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}

/** What can be done with a line item. */
export function ItemMenuContent({
  item,
  siblings,
  position,
  sections,
  lastItems,
  newNorm,
  open,
}: {
  item: LineItem;
  siblings: LineItem[];
  position: number;
  sections: Section[];
  lastItems: ReadonlyMap<string, Id<"lineItems">>;
  newNorm: boolean;
  open: OpenPanel;
}) {
  const t = useScopedI18n("estimate");
  const update = useMutation(api.estimates.lineItems.update);
  const move = useMutation(api.estimates.lineItems.move);
  const upgrade = useMutation(api.estimates.lineItems.upgradeNorm);
  const remove = useMutation(api.estimates.lineItems.remove);
  const run = useRun();
  const [confirming, setConfirming] = useState(false);
  const sectionId = item.sectionId ?? null;

  // Items move within their section: after the one two places up, or after
  // the next one. With no item before, it goes first.
  const moveAfter = (afterId: Id<"lineItems"> | undefined) =>
    run(() => move({ lineItemId: item._id, sectionId, afterId }));
  // Into another section, at its end.
  const moveTo = (target: Id<"sections"> | null) =>
    run(() =>
      move({
        lineItemId: item._id,
        sectionId: target,
        afterId: lastItems.get(target ?? ""),
      }),
    );

  return (
    <DropdownMenuContent align="end" className="min-w-56">
      {item.confidence !== undefined && (
        <DropdownMenuItem
          onSelect={() =>
            run(
              () => update({ lineItemId: item._id, confirm: true }),
              t("items.confirmed"),
            )
          }
        >
          {t("items.confirmAi")}
        </DropdownMenuItem>
      )}
      {newNorm && (
        <DropdownMenuItem
          onSelect={() =>
            run(() => upgrade({ lineItemId: item._id }), t("items.upgraded"))
          }
        >
          {t("items.upgradeNorm")}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        {...panelIntent("item")}
        onSelect={() => open({ kind: "item", item })}
      >
        {t("items.edit")}
      </DropdownMenuItem>
      {position > 0 && (
        <DropdownMenuItem
          onSelect={() => moveAfter(siblings[position - 2]?._id)}
        >
          {t("moveUp")}
        </DropdownMenuItem>
      )}
      {position < siblings.length - 1 && (
        <DropdownMenuItem
          onSelect={() => moveAfter(siblings[position + 1]?._id)}
        >
          {t("moveDown")}
        </DropdownMenuItem>
      )}
      {sections.length > 0 && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t("items.moveTo")}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            {item.sectionId && (
              <DropdownMenuItem onSelect={() => moveTo(null)}>
                {t("sections.none")}
              </DropdownMenuItem>
            )}
            {orderedSections(sections)
              .filter(({ section }) => section._id !== item.sectionId)
              .map(({ section, nested }) => (
                <DropdownMenuItem
                  key={section._id}
                  onSelect={() => moveTo(section._id)}
                >
                  {nested ? `— ${section.name}` : section.name}
                </DropdownMenuItem>
              ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        className="text-danger focus:text-danger"
        onSelect={(event) => {
          if (!confirming) {
            event.preventDefault();
            setConfirming(true);
            return;
          }
          void run(() => remove({ lineItemId: item._id }), t("items.deleted"));
        }}
      >
        {confirming ? t("confirmDelete") : t("items.delete")}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}
