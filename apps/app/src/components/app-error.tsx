import { Button } from "@devize/ui/button";
import { EmptyState } from "@devize/ui/empty-state";
import { Icons } from "@devize/ui/icons";
import { useEffect } from "react";
import { usePageTitle } from "@/components/page-title";
import { reportError } from "@/lib/report-error";
import { useScopedI18n } from "@/locales/client";

/**
 * Shown in place of a page that failed in a way no page expects. It reports
 * the error and offers a reload, which also picks up a newer version.
 */
export function AppError({ error }: { error: unknown; reset: () => void }) {
  const t = useScopedI18n("errors");
  usePageTitle(t("appFailedTitle"));
  useEffect(() => {
    reportError(error);
  }, [error]);
  return (
    <div className="flex min-h-[60vh] w-full items-center justify-center px-4">
      <EmptyState
        icon={<Icons.Problem />}
        title={t("appFailedTitle")}
        description={t("appFailed")}
        action={
          <Button variant="outline" onClick={() => window.location.reload()}>
            {t("reload")}
          </Button>
        }
      />
    </div>
  );
}
