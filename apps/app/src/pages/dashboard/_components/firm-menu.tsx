import { api } from "@devize/backend/convex/_generated/api";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@devize/ui/dropdown-menu";
import { Icons } from "@devize/ui/icons";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Check, Plus } from "lucide-react";
import type { ComponentProps } from "react";
import { useFirm } from "@/components/firm-provider";
import { Link } from "@/components/link";
import { useRun } from "@/components/use-run";
import { useRouter } from "@/lib/navigation";
import { useScopedI18n } from "@/locales/client";

export type Invitations = FunctionReturnType<
  typeof api.accounts.invitations.listMine
>;

/**
 * The firm switcher's menu: the user's firms, the invitations from other
 * firms and "Firmă nouă". It loads as the switcher is about to open
 * (firm-switcher.tsx).
 */
export function FirmMenu({
  invitations,
  onNavigate,
  onNewFirm,
  newFirmIntent,
}: {
  invitations: Invitations;
  onNavigate?: () => void;
  onNewFirm: () => void;
  newFirmIntent: ComponentProps<typeof DropdownMenuItem>;
}) {
  const t = useScopedI18n("firm");
  const tInvite = useScopedI18n("invite");
  const { firm, firms } = useFirm();
  const setActive = useMutation(api.accounts.organizations.setActive);
  const run = useRun();
  const router = useRouter();

  const open = async (organizationId: typeof firm._id) => {
    if (organizationId === firm._id) {
      return;
    }
    const result = await run(() => setActive({ organizationId }));
    if (result.ok) {
      // A page of one firm's Deviz makes no sense in another firm.
      router.push("/estimates");
      onNavigate?.();
    }
  };

  return (
    <DropdownMenuContent align="start" sideOffset={6} className="w-60">
      <DropdownMenuLabel className="text-caption text-ink-3">
        {t("yourFirms")}
      </DropdownMenuLabel>
      {firms.map((item) => (
        <DropdownMenuItem key={item._id} onSelect={() => open(item._id)}>
          <span className="min-w-0 flex-1 truncate">{item.name}</span>
          {item._id === firm._id && (
            <Check className="size-4" aria-label={t("current")} />
          )}
        </DropdownMenuItem>
      ))}
      {invitations.length > 0 && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-caption text-ink-3">
            {tInvite("menuLabel")}
          </DropdownMenuLabel>
          {invitations.map((invitation) => (
            <DropdownMenuItem key={invitation._id} asChild>
              <Link href={`/invite/${invitation.token}`} onClick={onNavigate}>
                <Icons.Assign className="size-4" aria-hidden />
                <span className="min-w-0 flex-1 truncate">
                  {invitation.organizationName}
                </span>
              </Link>
            </DropdownMenuItem>
          ))}
        </>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem {...newFirmIntent} onSelect={onNewFirm}>
        <Plus className="size-4" aria-hidden />
        {t("newFirm")}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}
