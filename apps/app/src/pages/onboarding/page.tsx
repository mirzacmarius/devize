import { api } from "@devize/backend/convex/_generated/api";
import { username as validUsername } from "@devize/backend/convex/utils/validators";
import { Button } from "@devize/ui/button";
import { Card } from "@devize/ui/card";
import { Input } from "@devize/ui/input";
import { cn } from "@devize/ui/utils";
import { useMutation, useQuery } from "convex/react";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useRun } from "@/components/use-run";
import { useRouter } from "@/lib/navigation";
import { useScopedI18n } from "@/locales/client";

export default function OnboardingUsername() {
  const t = useScopedI18n("onboarding");
  const tUsername = useScopedI18n("username");
  const user = useQuery(api.users.getUser);
  const updateUsername = useMutation(api.users.updateUsername);
  const router = useRouter();

  const run = useRun();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (validUsername(value) === undefined) {
      setError(tUsername("invalid"));
      return;
    }
    setSubmitting(true);
    await run(() => updateUsername({ username: value }));
    setSubmitting(false);
  }

  useEffect(() => {
    if (user?.username) {
      router.push("/");
    }
  }, [user, router]);

  if (!user) {
    return null;
  }

  return (
    <div className="mx-auto grid w-full max-w-[400px] flex-1 content-center gap-4 pb-24">
      <Card className="grid gap-6 p-6 sm:p-8">
        <div className="grid gap-1.5">
          <h1 className="m-0 text-title-screen text-ink">{t("title")}</h1>
          <p className="m-0 text-body text-ink-2">{t("description")}</p>
        </div>
        <form
          className="grid w-full gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void submit();
          }}
        >
          <div className="flex w-full flex-col gap-1.5">
            <label
              htmlFor="username"
              className="text-meta font-medium text-ink"
            >
              {tUsername("label")}
            </label>
            <Input
              id="username"
              name="username"
              placeholder={tUsername("placeholder")}
              autoComplete="off"
              required
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setError(undefined);
              }}
              aria-invalid={error !== undefined}
              aria-describedby={error ? "username-error" : undefined}
              className={cn(
                error &&
                  "border-danger focus-visible:border-danger focus-visible:ring-danger/15",
              )}
            />
            {error && (
              // Announced when it shows, and read with the field after.
              <span
                id="username-error"
                role="alert"
                className="text-meta text-danger"
              >
                {error}
              </span>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? <Loader2 className="animate-spin" /> : t("continue")}
          </Button>
        </form>
      </Card>
      <p className="m-0 text-center text-meta text-ink-3">{t("hint")}</p>
    </div>
  );
}
