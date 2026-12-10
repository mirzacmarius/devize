import { api } from "@devize/backend/convex/_generated/api";
import { DropdownMenu, DropdownMenuTrigger } from "@devize/ui/dropdown-menu";
import { useQuery } from "convex/react";
import { ChevronsUpDown } from "lucide-react";
import { useState } from "react";
import { useFirm } from "@/components/firm-provider";
import {
  intentProps,
  OnceShown,
  onIntent,
  useIdlePreload,
} from "@/components/on-intent";
import { initials } from "@/lib/initials";
import { useRouter } from "@/lib/navigation";
import { useScopedI18n } from "@/locales/client";

// The form for a new Firmă loads as "Firmă nouă" is about to be chosen.
const { Component: NewFirmDialog, preload: preloadNewFirm } = onIntent(() =>
  import("./new-firm-dialog").then((module) => module.NewFirmDialog),
);
const newFirmIntent = intentProps(preloadNewFirm);

// The menu itself loads when the browser is idle, or as the switcher is
// about to open (byte budgets, ADR 0063).
const Menu = onIntent(() =>
  import("./firm-menu").then((module) => module.FirmMenu),
);
const menuIntent = intentProps(Menu.preload);

/**
 * The Firmă the user works in, raised on the shell, with the others, the
 * invitations from other firms and "Firmă nouă" in its menu (firm-menu.tsx).
 */
export function FirmSwitcher({ onNavigate }: { onNavigate?: () => void }) {
  const t = useScopedI18n("firm");
  const tInvite = useScopedI18n("invite");
  const { firm } = useFirm();
  const invitations = useQuery(api.accounts.invitations.listMine) ?? [];
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  useIdlePreload(Menu.preload);

  return (
    <>
      <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger
          {...menuIntent}
          className="grid w-full grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-nav-active/60 data-[state=open]:bg-nav-active/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span
            aria-hidden
            className="relative grid size-7 place-items-center rounded-sm bg-panel text-[11px] font-semibold tracking-[0.02em] text-ink-2 shadow-raised"
          >
            {initials(firm.name)}
            {invitations.length > 0 && (
              // An invitation waits in the menu.
              <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-brand ring-2 ring-shell" />
            )}
          </span>
          <span className="grid min-w-0">
            <span className="truncate text-body font-medium text-ink">
              {firm.name}
            </span>
            <span className="truncate text-meta text-ink-3">
              {t(`kinds.${firm.kind}`)} · {t(`roles.${firm.role}`)}
            </span>
          </span>
          <ChevronsUpDown className="size-4 text-ink-3" aria-hidden />
          <span className="sr-only">
            {t("switch")}
            {invitations.length > 0 &&
              ` · ${tInvite("menuLabel")}: ${invitations.length}`}
          </span>
        </DropdownMenuTrigger>
        <OnceShown when={menuOpen}>
          <Menu.Component
            invitations={invitations}
            onNavigate={onNavigate}
            onNewFirm={() => setCreating(true)}
            newFirmIntent={newFirmIntent}
          />
        </OnceShown>
      </DropdownMenu>
      <OnceShown when={creating}>
        <NewFirmDialog
          open={creating}
          onOpenChange={setCreating}
          onCreated={() => {
            setCreating(false);
            router.push("/estimates");
            onNavigate?.();
          }}
        />
      </OnceShown>
    </>
  );
}
