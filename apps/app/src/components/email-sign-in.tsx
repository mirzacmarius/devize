import { useAuthActions } from "@convex-dev/auth/react";
import { Button } from "@devize/ui/button";
import { Icons } from "@devize/ui/icons";
import { Input } from "@devize/ui/input";
import { Label } from "@devize/ui/label";
import { type FormEvent, useEffect, useState } from "react";
import { Turnstile } from "@/components/turnstile";
import { appErrorOf } from "@/lib/errors";
import { useScopedI18n } from "@/locales/client";

// Matches the backend's emailSignIn.ts.
const PROVIDER = "email-code";
const CODE_LENGTH = 8;
const RESEND_AFTER_SECONDS = 30;
// Set where a code goes only to someone Cloudflare Turnstile let through
// (ADR 0055). Without it, Convex decides alone: a development deployment
// with TURNSTILE_CHECK=off sends codes to anyone.
const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || undefined;

/**
 * Sign-in with a code sent by email: the address first, then the 8 digits
 * from the email. Nothing redirects, so it works on any address of the app.
 * Once signed in, the sign-in page's route opens the page that asked for it.
 */
export function EmailSignIn() {
  const t = useScopedI18n("login");
  const { signIn } = useAuthActions();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  // Turnstile's token, good for one code, and its challenge, started afresh
  // after each code asked for.
  const [check, setCheck] = useState<string | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [round, setRound] = useState(0);
  const checking = TURNSTILE_SITE_KEY !== undefined && check === null;
  const shownError = error ?? (checkFailed ? t("checkFailed") : undefined);

  // Counts down to when another code can be asked for.
  useEffect(() => {
    if (wait <= 0) {
      return;
    }
    const timer = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const sendCode = async (address: string) => {
    // Outside the try: the React Compiler skips a component with a condition
    // inside one.
    const params: Record<string, string> = check
      ? { email: address, turnstileToken: check }
      : { email: address };
    setBusy(true);
    setError(undefined);
    try {
      await signIn(PROVIDER, params);
      setSentTo(address);
      setCode("");
      setWait(RESEND_AFTER_SECONDS);
    } catch (cause) {
      setError(sendError(cause));
    } finally {
      setBusy(false);
      if (TURNSTILE_SITE_KEY) {
        setCheck(null);
        setRound((value) => value + 1);
      }
    }
  };

  // Each form has its own challenge: moving one would reload its frame.
  const turnstile = TURNSTILE_SITE_KEY && (
    <Turnstile
      key={`${sentTo ? "code" : "email"}-${round}`}
      siteKey={TURNSTILE_SITE_KEY}
      onToken={(token) => {
        setCheck(token);
        if (token) {
          setCheckFailed(false);
        }
      }}
      onError={() => setCheckFailed(true)}
    />
  );

  const sendError = (cause: unknown) => {
    const code = appErrorOf(cause)?.code;
    return code === "forbidden"
      ? t("checkFailed")
      : code === "rate_limited"
        ? t("tooManyCodes")
        : t("sendFailed");
  };

  const submitEmail = (event: FormEvent) => {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError(t("emailInvalid"));
      return;
    }
    void sendCode(address);
  };

  const submitCode = async (event: FormEvent) => {
    event.preventDefault();
    const digits = code.replace(/\D/g, "");
    if (!sentTo) {
      return;
    }
    if (digits.length !== CODE_LENGTH) {
      setError(t("codeLength"));
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      // Once Convex confirms the session, the sign-in page's route moves on
      // (routes/login.tsx); the button keeps spinning until then.
      await signIn(PROVIDER, { email: sentTo, code: digits });
    } catch {
      setError(t("codeWrong"));
      setBusy(false);
    }
  };

  if (!sentTo) {
    return (
      <form className="grid gap-3 text-left" onSubmit={submitEmail} noValidate>
        <div className="grid gap-1.5">
          <Label htmlFor="sign-in-email">{t("email")}</Label>
          <Input
            id="sign-in-email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={t("emailPlaceholder")}
            aria-invalid={shownError !== undefined}
            aria-describedby={shownError ? "sign-in-error" : "sign-in-hint"}
            className="h-10"
          />
          <p id="sign-in-hint" className="m-0 text-meta text-ink-3">
            {t("emailHint")}
          </p>
        </div>
        {shownError && (
          <p
            id="sign-in-error"
            role="alert"
            className="m-0 text-meta text-danger"
          >
            {shownError}
          </p>
        )}
        {turnstile}
        <Button
          type="submit"
          size="lg"
          disabled={busy || checking}
          className="w-full"
        >
          {busy && <Icons.Loader className="animate-spin" aria-hidden />}
          {t("sendCode")}
        </Button>
      </form>
    );
  }

  return (
    <form className="grid gap-3 text-left" onSubmit={submitCode} noValidate>
      <p className="m-0 text-body text-ink-2" aria-live="polite">
        {t("codeSent", { email: sentTo })}
      </p>
      <div className="grid gap-1.5">
        <Label htmlFor="sign-in-code">{t("code")}</Label>
        <Input
          id="sign-in-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={CODE_LENGTH + 3}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="12345678"
          className="h-10 font-mono tracking-[0.2em]"
          aria-invalid={shownError !== undefined}
          aria-describedby={shownError ? "sign-in-error" : undefined}
          autoFocus
        />
      </div>
      {shownError && (
        <p
          id="sign-in-error"
          role="alert"
          className="m-0 text-meta text-danger"
        >
          {shownError}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy} className="w-full">
        {busy && <Icons.Loader className="animate-spin" aria-hidden />}
        {t("verify")}
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="link"
          onClick={() => {
            setSentTo(null);
            setError(undefined);
          }}
        >
          {t("otherEmail")}
        </Button>
        <Button
          type="button"
          variant="link"
          disabled={busy || wait > 0 || checking}
          onClick={() => void sendCode(sentTo)}
        >
          {wait > 0 ? t("resendIn", { seconds: wait }) : t("resend")}
        </Button>
      </div>
      {turnstile}
    </form>
  );
}
