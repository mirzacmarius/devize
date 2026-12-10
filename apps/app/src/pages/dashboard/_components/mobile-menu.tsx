import { Sheet, SheetContent, SheetTitle } from "@devize/ui/sheet";
import { useScopedI18n } from "@/locales/client";
import { SidebarContent } from "./sidebar-content";

/**
 * The sidebar as a drawer, under 1024px. It loads when the browser is idle,
 * or as its button is about to be pressed (mobile-nav.tsx).
 */
export function MobileMenu({
  open,
  onOpenChange,
  isSuperAdmin,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isSuperAdmin?: boolean;
}) {
  const t = useScopedI18n("navigation");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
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
          onNavigate={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
}
