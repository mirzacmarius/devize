import { type ComponentProps, Suspense } from "react";
import { onIntent } from "@/components/on-intent";
import type { LockedNoteContent } from "./locked-note-content";

// Only a locked Deviz says it, so the note loads after the page shows
// (byte budgets, ADR 0063).
const Note = onIntent(() =>
  import("./locked-note-content").then((module) => module.LockedNoteContent),
);

/** A Deviz that can't change any more, and the way to change it: a revision. */
export function LockedNote(props: ComponentProps<typeof LockedNoteContent>) {
  return (
    <Suspense fallback={null}>
      <Note.Component {...props} />
    </Suspense>
  );
}
