import { Button } from "@devize/ui/button";
import { Icons } from "@devize/ui/icons";
import { Logo } from "@devize/ui/logo";
import { Search } from "lucide-react";
import { useState } from "react";
import { Link } from "@/components/link";
import { onIntentDialog, useIdlePreload } from "@/components/on-intent";
import { useScopedI18n } from "@/locales/client";
import { commandMenuIntent, useOpenCommandMenu } from "./command-menu";

// The drawer loads when the browser is idle, or as its button is about to
// be pressed (byte budgets, ADR 0063).
const Menu = onIntentDialog(() =>
  import("./mobile-menu").then((module) => module.MobileMenu),
);

/** Under 1024px: the mark, and a button that opens the sidebar as a drawer. */
export function MobileNav({ isSuperAdmin }: { isSuperAdmin?: boolean }) {
  const t = useScopedI18n("navigation");
  const tc = useScopedI18n("commandMenu");
  const [open, setOpen] = useState(false);
  const openSearch = useOpenCommandMenu();
  useIdlePreload(Menu.preload);
  return (
    // Out by the buttons' padding, so their icons sit on the page's edge.
    <div className="-mx-[14px] -mb-4 -mt-4 flex h-14 items-center gap-1 lg:hidden">
      <Button
        variant="ghost"
        size="icon"
        className="size-11 [&_svg]:size-[22px]"
        aria-label={t("openMenu")}
        aria-haspopup="dialog"
        aria-expanded={open}
        {...Menu.intent}
        onClick={() => setOpen(true)}
      >
        <Icons.Menu />
      </Button>
      <Menu.Component
        open={open}
        onOpenChange={setOpen}
        isSuperAdmin={isSuperAdmin}
      />
      <Link
        href="/"
        className="flex rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Logo className="size-7" />
      </Link>
      <Button
        variant="ghost"
        size="icon"
        className="ml-auto size-11 [&_svg]:size-[22px]"
        aria-label={tc("title")}
        {...commandMenuIntent}
        onClick={openSearch}
      >
        <Search />
      </Button>
    </div>
  );
}
