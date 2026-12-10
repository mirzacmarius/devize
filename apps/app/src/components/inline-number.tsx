import { cn } from "@devize/ui/utils";
import { useRef, useState } from "react";
import { formatInputNumber, parseDecimal } from "@/lib/format";
import { useCurrentLocale } from "@/locales/client";

/**
 * A number inside a table that reads as text and edits in place: click,
 * type "42,5", then Enter or click away. Escape puts the old value back.
 */
export function InlineNumber({
  value,
  format,
  onCommit,
  label,
  disabled,
  min = 0,
  fixed = false,
  placeholder,
  className,
}: {
  value: number;
  format: (value: number) => string;
  onCommit: (value: number) => void;
  // What the field is, for screen readers: "Cantitate, Gresie porțelanată".
  label: string;
  disabled?: boolean;
  min?: number;
  // Its width comes from `className`, so a column of them lines up.
  fixed?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const locale = useCurrentLocale();
  const [draft, setDraft] = useState<string | null>(null);
  // The text the field showed when it got the focus. Left as it was, it saves
  // nothing: the value can be older than a save still on its way, as when the
  // field is entered again right after Enter.
  const focused = useRef<string | null>(null);

  if (disabled) {
    return (
      <span className={cn("tabular-nums", className)}>{format(value)}</span>
    );
  }

  const shown = draft ?? format(value);

  const commit = () => {
    if (draft === null) {
      return;
    }
    const parsed = parseDecimal(draft);
    setDraft(null);
    if (draft === focused.current) {
      return;
    }
    if (parsed !== undefined && parsed >= min && parsed !== value) {
      onCommit(parsed);
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      placeholder={placeholder}
      value={shown}
      // As wide as the number, so its column is no wider than its numbers.
      style={
        fixed
          ? undefined
          : { width: `calc(${Math.max(shown.length, 4)}ch + 18px)` }
      }
      onFocus={(event) => {
        const text = formatInputNumber(value, locale);
        focused.current = text;
        setDraft(text);
        // Select after React puts the raw number in, unless the field was
        // left meanwhile: select() would focus it again, with the old value.
        const input = event.currentTarget;
        requestAnimationFrame(() => {
          if (document.activeElement === input) {
            input.select();
          }
        });
      }}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          // Blur once React has dropped the draft, so nothing is saved.
          const input = event.currentTarget;
          setDraft(null);
          requestAnimationFrame(() => input.blur());
        }
      }}
      className={cn(
        // The field's own edge and padding hang past the column, so the number
        // lines up with the head and the plain numbers around it.
        "-mr-[9px] h-8 rounded-sm border border-transparent bg-transparent px-2 text-right text-body tabular-nums text-ink transition-colors hover:border-edge focus:border-input focus:border-b-edge focus:bg-field focus:outline-none focus-visible:shadow-[0_0_0_3px_hsl(var(--ring)/0.2)]",
        className,
      )}
    />
  );
}
