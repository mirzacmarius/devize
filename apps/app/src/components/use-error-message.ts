import { useCallback } from "react";
import { useIdlePreload } from "@/components/on-intent";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";

let messages: typeof import("./error-messages") | undefined;
let loading: Promise<void> | undefined;

/**
 * Loads the error sentences (error-messages.ts). Pages start it when the
 * browser is idle; useRun waits for it before its toast, so a failed
 * mutation shows its own sentence even right after the page opened.
 */
export function loadErrorMessages(): Promise<void> {
  loading ??= import("./error-messages").then(
    (module) => {
      messages = module;
    },
    (error: unknown) => {
      // A dropped connection may let the next try through.
      loading = undefined;
      throw error;
    },
  );
  return loading;
}

/** Turns an error from a Convex function into a sentence for a toast. */
export function useErrorMessage() {
  const t = useScopedI18n("errors");
  const locale = useCurrentLocale();
  useIdlePreload(loadErrorMessages);
  return useCallback(
    // Until the sentences arrive, the general one.
    (error: unknown) => messages?.errorMessage(error, locale) ?? t("unknown"),
    [t, locale],
  );
}
