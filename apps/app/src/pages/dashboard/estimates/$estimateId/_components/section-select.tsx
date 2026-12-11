import type { Id } from "@devize/backend/convex/_generated/dataModel";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@devize/ui/select";
import { useScopedI18n } from "@/locales/client";
import { orderedSections } from "./groups";
import type { Section } from "./types";

// The Select keeps "" for "nothing chosen", so "no section" needs a value.
const NONE = "none";

/** Picks a Deviz's Obiect or Capitol, or none. */
export function SectionSelect({
  id,
  sections,
  value,
  onChange,
}: {
  id?: string;
  sections: readonly Section[];
  value: Id<"sections"> | undefined;
  onChange: (value: Id<"sections"> | undefined) => void;
}) {
  const t = useScopedI18n("estimate");
  return (
    <Select
      value={value ?? NONE}
      onValueChange={(next) =>
        onChange(next === NONE ? undefined : (next as Id<"sections">))
      }
    >
      <SelectTrigger id={id}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{t("sections.none")}</SelectItem>
        {sections.length > 0 && <SelectSeparator />}
        {orderedSections(sections).map(({ section, nested }) => (
          <SelectItem key={section._id} value={section._id}>
            {nested ? `— ${section.name}` : section.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
