import { Avatar, AvatarFallback, AvatarImage } from "@devize/ui/avatar";
import { Button } from "@devize/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@devize/ui/dropdown-menu";
import { Icons } from "@devize/ui/icons";
import { useState } from "react";
import {
  intentProps,
  OnceShown,
  onIntent,
  useIdlePreload,
} from "@/components/on-intent";
import { initials } from "@/lib/initials";
import { useScopedI18n } from "@/locales/client";

// The menu loads when the browser is idle, or as it is about to open
// (byte budgets, ADR 0063).
const Content = onIntent(() =>
  import("./account-menu-content").then((module) => module.AccountMenuContent),
);
const contentIntent = intentProps(Content.preload);

/** The signed-in user at the foot of the sidebar, with the account menu. */
export function AccountMenu({
  name,
  email,
  avatarUrl,
}: {
  name: string;
  email: string | undefined;
  avatarUrl: string | null | undefined;
}) {
  const t = useScopedI18n("navigation");
  const [open, setOpen] = useState(false);
  useIdlePreload(Content.preload);
  return (
    <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-2.5 pl-2 pt-2">
      <Avatar className="size-7">
        {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
        <AvatarFallback className="bg-nav-active text-[11px]">
          {initials(name)}
        </AvatarFallback>
      </Avatar>
      <span className="truncate text-meta font-medium text-ink">{name}</span>
      <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("accountMenu")}
            {...contentIntent}
          >
            <Icons.More />
          </Button>
        </DropdownMenuTrigger>
        <OnceShown when={open}>
          <Content.Component name={name} email={email} />
        </OnceShown>
      </DropdownMenu>
    </div>
  );
}
