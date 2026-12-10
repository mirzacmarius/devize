import { Button } from "@devize/ui/button";
import { EmptyState } from "@devize/ui/empty-state";
import { Icons } from "@devize/ui/icons";
import { Link } from "@/components/link";
import { usePageTitle } from "@/components/page-title";
import { useScopedI18n } from "@/locales/client";

/** An address that leads to no page, or to one this person may not see. */
export function NotFound() {
  const t = useScopedI18n("errors");
  usePageTitle(t("pageNotFoundTitle"));
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center px-4">
      <EmptyState
        icon={<Icons.Problem />}
        title={t("pageNotFoundTitle")}
        description={t("pageNotFound")}
        action={
          <Button variant="outline" asChild>
            <Link href="/">{t("backHome")}</Link>
          </Button>
        }
      />
    </div>
  );
}
