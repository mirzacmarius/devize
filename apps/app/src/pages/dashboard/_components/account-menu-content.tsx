import { useAuthActions } from "@convex-dev/auth/react";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@devize/ui/dropdown-menu";
import { Icons } from "@devize/ui/icons";
import { useRouter } from "@/lib/navigation";
import { useScopedI18n } from "@/locales/client";
import { LanguageMenu } from "./language-menu";
import { ThemeMenu } from "./theme-menu";

/**
 * The account menu: the address, the theme, the language and signing out.
 * It loads as the menu is about to open (account-menu.tsx).
 */
export function AccountMenuContent({
  name,
  email,
}: {
  name: string;
  email: string | undefined;
}) {
  const t = useScopedI18n("navigation");
  const { signOut } = useAuthActions();
  const router = useRouter();
  // Straight to the sign-in page, not back to this page once signed in
  // again: whoever signs in next may be someone else.
  const leave = async () => {
    await signOut();
    router.replace("/login");
  };
  return (
    <DropdownMenuContent side="top" align="end" sideOffset={8} className="w-56">
      {email && email !== name && (
        <>
          <DropdownMenuLabel className="truncate text-meta font-normal text-ink-3">
            {email}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
        </>
      )}
      <ThemeMenu />
      <LanguageMenu />
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => void leave()}>
        <Icons.SignOut aria-hidden />
        {t("signOut")}
      </DropdownMenuItem>
    </DropdownMenuContent>
  );
}
