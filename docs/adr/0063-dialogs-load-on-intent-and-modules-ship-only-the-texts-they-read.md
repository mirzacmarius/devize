# Dialogs load on intent, and modules ship only the texts they read

Marius's byte budgets (ADR 0056: 150 kB cold-entry JS, 50 kB route JS, Brotli) failed on every app page when the app moved to Cloudflare. The Deviz page was the heaviest, at 389 kB cold, 240 kB of it its own. Most of that was code nobody sees when the page opens: dialogs and sheets, and the Romanian texts of whole scopes.

## How

- **A dialog's code loads on intent** (`apps/app/src/components/on-intent.tsx`). `onIntentDialog(load)` gives a component that renders nothing until its dialog first opens, and `intent`, props for its trigger that start the load on a pointer over it, its focus or its press. The dialog stays mounted after it first opens, so closing it still animates. `onIntent(load)` and `OnceShown` do the same for a component that isn't a dialog. The Deviz page keeps its panels in `$estimateId/_components/panels.tsx`, where `panelIntent(kind)` gives each trigger its props.
- **A page whose dialogs open from many places** (Antemăsurătoare, Coș) loads them once the browser is idle after it shows (`useIdlePreload`), instead of spreading `intent` over every trigger; the first open waits only if it comes sooner.
- **One-field forms are plain React state.** The username forms (Bun venit, Setări) dropped TanStack Form and zod, 29 kB of their pages; `convex/utils/validators.ts` checks a username in plain code, for the app and the server alike.
- **The toasts load at the first toast** (`packages/ui/src/components/sonner.tsx`): `toast.success(…)` queues the message until Sonner arrives, then hands it over.
- **The error sentences load when the browser is idle, or with the first error** (`apps/app/src/components/error-messages.ts`, through `use-error-message.ts`). Until then `useErrorMessage` gives the general sentence; `useRun` waits for them before its toast, so a failed mutation shows its own sentence even right after the page opened.
- **The terms notice loads only for a firm that hasn't accepted the current terms** (`dashboard/_components/terms-gate.tsx`, ADR 0051). Acasă's first steps (`setup-card.tsx`) load only while a firm is new, and the invoice archive's download (`invoice-archive-download.ts`) when someone reaches for its button.
- **Fewer, larger files.** Each file is compressed alone, so two dozen small files cost about 8 kB more than the same code in one. Every signed-in page imports the app's frame at build time (`scripts/app-frame-import.ts`), so what the frame shares with pages joins its file instead of a file each, 3.4 kB less per page; and the small modules nearly every page uses are imported by the entry (`src/main.tsx`), under 1 kB less again. Rolldown's own grouping (`codeSplitting.groups`) split the entry into eight files whenever any group was set, and inlining small shared files needs `strictExecutionOrder`, which adds 12 kB to the entry: both were measured and left out.
- **Lucide icons come through one re-export** (`packages/ui/src/components/icon-set.ts`), so a page bundles only the icons it names.
- **A module ships only the Romanian texts it reads** (`apps/app/scripts/dictionary-scopes.ts`). The build reads each module's syntax: for `const t = useScopedI18n("estimate")`, the keys of `t("title")`, the start of `t(`status.${…}`)` and both sides of `t(ok ? "a" : "b")`. It puts those texts, with their plural forms, at the top of the module (`registerTexts`), so they travel in the module's own chunk and join their scope's table when it loads. A `t` passed on, or called with a key it can't follow, brings its whole scope; a `t` in a hook's dependency list reads nothing. While serving, a module still imports its whole scopes, which reload with the dictionary file. Other languages still load a whole scope at a time.

Texts in separate modules, shared between the chunks that read them, were tried first: by key they made a hundred tiny chunks for the Deviz page, by group they cost more bytes than texts written into each module, whose repeats Brotli takes almost for free.

## Consequences

- The Deviz page went from 365.9 kB cold, 226.1 kB its own, after PR #84 to 259.3 and 122.4 before UI-SDK (ADR 0060), and 225.3 and 103.2 after it. The entry went from 139.7 to 137 kB before UI-SDK and 122 after it.
- A trigger of a lazy dialog needs its `intent` props, or the first open waits for the chunk.
- A key read in a way the build can't see, such as a `t` kept in an object, would show its key: keep `t` in a `const` and call it with a written key, a template or a condition. Each Romanian build is checked in a browser by the pages' own texts.
- `budgets-over.json` was written again; the pages still over are the next PRs.
