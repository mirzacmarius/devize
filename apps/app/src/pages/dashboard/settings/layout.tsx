import { PageHeader } from "@devize/ui/page-header";
import type { ReactNode } from "react";
import { useScopedI18n } from "@/locales/client";
import { SettingsTabs } from "./_components/settings-tabs";

export function SettingsLayout({ children }: { children: ReactNode }) {
  const t = useScopedI18n("settings");
  return (
    <>
      <PageHeader title={t("title")} />
      {/* The tabs and the rules run to the page's margin, as a list's do. */}
      <div className="grid min-w-0 gap-6">
        <SettingsTabs />
        <div className="settings-sections grid min-w-0 gap-6">{children}</div>
      </div>
    </>
  );
}
