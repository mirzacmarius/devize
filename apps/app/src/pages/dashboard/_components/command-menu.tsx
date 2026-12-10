import type { Doc } from "@devize/backend/convex/_generated/dataModel";
import { cn } from "@devize/ui/utils";
import { Search } from "lucide-react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { intentProps, OnceShown, onIntent } from "@/components/on-intent";
import { useScopedI18n } from "@/locales/client";

/** What the menu opens in place: a new Deviz, or a client's sheet. */
export type Panel =
  | { kind: "estimate" }
  | { kind: "client"; client: Doc<"clients"> | null };

// The dialog, its search and the panels it opens load the first time the
// menu is about to open: on hover or focus of its button, or as Ctrl or ⌘ is
// pressed.
const { Component: CommandMenuDialog, preload: preloadDialog } = onIntent(() =>
  import("./command-menu-dialog").then((module) => module.CommandMenuDialog),
);

const OpenContext = createContext<() => void>(() => {});

/** Opens the search menu, as Ctrl+K does. */
export function useOpenCommandMenu() {
  return useContext(OpenContext);
}

/**
 * The search menu: Ctrl+K (⌘K on a Mac) from any page of the app jumps to a
 * Deviz, a client, an invoice, a norm or a page, or starts something new.
 */
export function CommandMenuProvider({
  isSuperAdmin = false,
  children,
}: {
  isSuperAdmin?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // The panel stays set while it closes, so it doesn't change as it slides out.
  const [panel, setPanel] = useState<Panel>({ kind: "estimate" });
  const [panelOpen, setPanelOpen] = useState(false);
  // Where the focus goes back to when the menu closes without going anywhere.
  const returnFocus = useRef<HTMLElement | null>(null);
  const show = useCallback((next: boolean) => {
    if (next) {
      returnFocus.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    }
    setOpen(next);
  }, []);
  const openMenu = useCallback(() => show(true), [show]);
  const close = useCallback(() => show(false), [show]);
  // Off to a page or a panel, which takes the focus instead.
  const leave = useCallback(() => {
    returnFocus.current = null;
    setOpen(false);
  }, []);
  const openPanel = useCallback(
    (next: Panel) => {
      leave();
      setPanel(next);
      setPanelOpen(true);
    },
    [leave],
  );

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Control" || event.key === "Meta") {
        preloadDialog().catch(() => {});
        return;
      }
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "k"
      ) {
        return;
      }
      // Not from another dialog or sheet, whose form would lose its focus.
      // (A dialog left open on a page kept hidden can't hold the focus.)
      const dialog =
        document.activeElement?.closest(
          '[role="dialog"], [role="alertdialog"]',
        ) ?? null;
      if (dialog && !dialog.hasAttribute("data-command-menu")) {
        return;
      }
      event.preventDefault();
      show(!dialog);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [show]);

  return (
    <OpenContext.Provider value={openMenu}>
      {children}
      <OnceShown when={open}>
        <CommandMenuDialog
          isSuperAdmin={isSuperAdmin}
          open={open}
          onOpenChange={show}
          returnFocus={returnFocus}
          onDone={close}
          onLeave={leave}
          onPanel={openPanel}
          panel={panel}
          panelOpen={panelOpen}
          onPanelOpenChange={setPanelOpen}
        />
      </OnceShown>
    </OpenContext.Provider>
  );
}

const noSubscription = () => () => {};

// A key as it's printed on the keyboard: a small cap, the same wherever a key
// is named.
export const KEYCAP =
  "inline-grid h-[18px] min-w-[18px] place-items-center rounded-[4px] border border-border px-1 font-sans text-[11px] leading-none text-ink-2";

/** "⌘K" on a Mac, "Ctrl K" elsewhere; "Ctrl K" while rendering on the server. */
export function useShortcutLabel() {
  const mac = useSyncExternalStore(
    noSubscription,
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );
  return mac ? "⌘K" : "Ctrl K";
}

/** Starts loading the search menu, for what opens it, on hover or focus. */
export const commandMenuIntent = intentProps(preloadDialog);

/** The sidebar's search: a row like its links, which opens the menu. */
export function CommandMenuButton({ onOpen }: { onOpen?: () => void }) {
  const t = useScopedI18n("commandMenu");
  const open = useOpenCommandMenu();
  const shortcut = useShortcutLabel();
  return (
    <button
      type="button"
      {...commandMenuIntent}
      onClick={() => {
        onOpen?.();
        open();
      }}
      aria-keyshortcuts="Control+K Meta+K"
      className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-body text-ink-2 transition-colors hover:bg-nav-active/60 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Search aria-hidden className="mx-1.5 size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{t("button")}</span>
      <kbd className={cn(KEYCAP, "text-ink-3 max-md:hidden")}>{shortcut}</kbd>
    </button>
  );
}
