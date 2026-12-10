# UI-SDK replaces Radix, loaded on intent

Marius decided on 10 December 2026 that UI-SDK (`@ui-sdk/react`, headless behaviors) replaces Radix in `packages/ui`, with the styling staying Tailwind on the current tokens. This moves the popups: dialog, sheet, dropdown menu, tooltip and select. The byte budgets (ADR 0056) shaped how.

## Weight

UI-SDK is heavier than Radix. Measured alone, with Vite and Brotli: its dialog 54 kB against Radix's 13.5, its menu 66 against 30, all the families together 108.5 against 44. Its dialog carries the sheet presentation and spring physics even when unused. Imported the way Radix was, it would have added tens of kB to every page.

## How

- **The public modules stay, and stay small.** `dialog.tsx`, `sheet.tsx`, `dropdown-menu.tsx`, `tooltip.tsx` and `select.tsx` keep their exports and props, so the app didn't change. They hold the state (open, value), the triggers and the layout parts. UI-SDK's code lives in `components/overlays/*`, which no page imports.
- **The behavior loads on intent** (`utils/load-on-intent.ts`): a pointer over a trigger, its focus or its press, an open, or else the browser being idle (4 s at most). The idle load means a popup is usually there before anyone reaches for it.
- **Until then a trigger is a plain button** (`utils/pending-trigger.tsx`) that looks the same and remembers what happened: a press or an opening key opens the popup as soon as its behavior arrives, with the first item focused after a key, and a trigger that had the focus keeps it. A dialog's and a sheet's trigger is always our own button; UI-SDK wraps only their content, which renders once they first open.
- **A select shows its value before it loads.** The select reads each `SelectItem`'s text from its children, so the trigger shows the chosen item's label at once, and UI-SDK gets it (`itemToLabel`) for items it hasn't rendered. Items must therefore be written inside the `Select`, not in a component of their own; `""` selects nothing, as before.
- **Popups render in place, in the browser's top layer**, not in portals. `@ui-sdk/core/layer.css` comes first in `globals.css` so our styles win. The toasts would sit under a modal's backdrop there, so `AbovePopups` puts them in the top layer too and UI-SDK keeps them above every popup and out of the modal's inert page (`bindPersistentLayer`): a toast's button works while a dialog is open.
- Behaviors kept from Radix where UI-SDK differs: a menu item's async `onSelect` closes the menu at once; checkbox and radio items close it; `onCloseAutoFocus` still decides where the focus goes after a dialog closes.

## Consequences

- Radix is gone from the repository. The popups moved in this PR; the rest followed one family per PR: our own `Slot` (`utils/slot.tsx`) and `Switch` (PR #93), our own `Avatar` (PR #99), and the scroll area, which no page used, was deleted.
- The switch and the avatar are a few lines of our own, not UI-SDK's: they show on first view, where UI-SDK's would bring its core along (Brotli, alone: switch 16.7 kB against Radix's 4.8, avatar 13.3 against 3.1). Ours keep Radix's markup and behavior: a `button` with `role="switch"`, `aria-checked` and `data-state`; an image shown only once it has loaded, with the initials until then or when it fails. The avatar took about 1.8 kB off every page.
- Measured on main after the toasts and dialogs began loading on intent (PR #84): every app page lost about 29 kB of cold-entry JS (Acasă 192.3 → 163.5 kB, Brotli), half of it route JS (52.5 → 38.3 kB); six more pages fit the budgets, and `budgets-over.json` was written again.
- A popup's first open may wait for its chunk on a slow line when the pointer goes straight to it; the press is kept and it opens on arrival.
- UI-SDK is in beta (0.1.0-beta.25, pinned exactly). A version bump is a deliberate PR that tests the popups in a browser.
