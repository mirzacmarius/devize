import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import { useQuery } from "convex/react";
import { type ReactNode, useState } from "react";
import { usePageTitle } from "@/components/page-title";
import { StandalonePage } from "@/components/standalone-page";
import { useRouter } from "@/lib/navigation";
import { useScopedI18n } from "@/locales/client";

export function OnboardingLayout({ children }: { children: ReactNode }) {
  const t = useScopedI18n("onboarding");
  usePageTitle(t("title"));
  return (
    <StandalonePage>
      {children}
      <SignedInAs />
    </StandalonePage>
  );
}

/**
 * Who is signed in, and a way out. Someone who signed in with the wrong
 * address has no firm yet, so no sidebar and no account menu to sign out
 * from: without this they stay on these steps.
 */
function SignedInAs() {
  const t = useScopedI18n("onboarding");
  const user = useQuery(api.users.getUser);
  const { signOut } = useAuthActions();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  if (!user) {
    return null;
  }
  const leave = async () => {
    setLeaving(true);
    await signOut();
    router.replace("/login");
  };
  return (
    <p className="m-0 flex flex-wrap items-center justify-center gap-x-1.5 text-center text-meta text-ink-3">
      {user.email && <span>{t("signedInAs", { email: user.email })}</span>}
      <Button
        type="button"
        variant="link"
        className="h-auto p-0 text-meta"
        disabled={leaving}
        onClick={leave}
      >
        {t("signOut")}
      </Button>
    </p>
  );
}
