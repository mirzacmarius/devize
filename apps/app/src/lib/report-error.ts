import type { BrowserOptions } from "@sentry/react";
import { scrubBreadcrumb, scrubEvent, scrubSpan } from "@/lib/sentry-scrub";

const dsn = import.meta.env.VITE_SENTRY_DSN;

/**
 * Error reports to Sentry. Without VITE_SENTRY_DSN, as on laptops and in CI,
 * nothing loads and nothing is sent. Sentry's code loads after the page has
 * shown, so it costs the first view nothing. Reports say what broke, never
 * who it happened to: no user, IP address, cookies, headers, bodies, local
 * variables, query strings or link tokens (sentry-scrub.ts).
 */
const options = {
  dsn,
  environment: import.meta.env.VITE_DEPLOYMENT,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    stackFrameVariables: false,
  },
  beforeSend: scrubEvent,
  beforeSendSpan: scrubSpan,
  beforeBreadcrumb: scrubBreadcrumb,
} satisfies BrowserOptions;

let sentry: Promise<typeof import("@sentry/react")> | undefined;

function loadSentry() {
  sentry ??= import("@sentry/react").then((module) => {
    module.init(options);
    return module;
  });
  return sentry;
}

/** Starts Sentry once the browser is idle, when there is somewhere to send to. */
export function startErrorReports() {
  if (!dsn) return;
  const start = () => void loadSentry();
  if ("requestIdleCallback" in window) {
    requestIdleCallback(start, { timeout: 5000 });
  } else {
    setTimeout(start, 2000);
  }
}

/** Reports an error the app caught, such as a PDF that failed to build. */
export function reportError(error: unknown) {
  if (!dsn) {
    console.error(error);
    return;
  }
  void loadSentry().then((module) => module.captureException(error));
}
