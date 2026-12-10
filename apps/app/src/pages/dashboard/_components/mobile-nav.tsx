import { Button } from "@devize/ui/button";
import { Icons } from "@devize/ui/icons";
import { Logo } from "@devize/ui/logo";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@devize/ui/sheet";
import { Search } from "lucide-react";
import { useState } from "react";
import { Link } from "@/components/link";
import { useScopedI18n } from "@/locales/client";
import { commandMenuIntent, useOpenCommandMenu } from "./command-menu";
import { SidebarContent } from "./sidebar-content";

/** Under 1024px: the mark, and a button that opens the sidebar as a drawer. */
export function MobileNav({ isSuperAdmin }: { isSuperAdmin?: boolean }) {
  const t = useScopedI18n("navigation");
  const tc = useScopedI18n("commandMenu");
  const [open, setOpen] = useState(false);
  const openSearch = useOpenCommandMenu();
  return (
    // Out by the buttons' padding, so their icons sit on the page's edge.
    <div className="-mx-[14px] -mb-4 -mt-4 flex h-14 items-center gap-1 lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-11 [&_svg]:size-[22px]"
            aria-label={t("openMenu")}
          >
            <Icons.Menu />
          </Button>
        </SheetTrigger>
        <SheetContent
          side="left"
          closeLabel={t("closeMenu")}
          closeClassName="right-4 top-4"
          aria-describedby={undefined}
          className="gap-2 bg-shell px-3 py-3"
        >
          <SheetTitle className="sr-only">{t("main")}</SheetTitle>
          <SidebarContent
            isSuperAdmin={isSuperAdmin}
            onNavigate={() => setOpen(false)}
          />
        </SheetContent>
      </Sheet>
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
