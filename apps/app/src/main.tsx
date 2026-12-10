import "./styles.css";
// Small modules nearly every page uses travel in the entry file: one file
// compresses them better than one file each (byte budgets, ADR 0063).
import "@/components/on-intent";
import "@/components/use-error-message";
import "@/components/use-run";
import "@/components/wordmark";
import "@/lib/format";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { TooltipProvider } from "@devize/ui/tooltip";
import { RouterProvider } from "@tanstack/react-router";
import { ConvexReactClient, useConvexAuth } from "convex/react";
import { StrictMode, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { AppToaster } from "@/components/app-toaster";
import { ThemeProvider } from "@/components/theme-provider";
import { setAuthState } from "@/lib/auth-state";
import { replaceAddress } from "@/lib/navigation";
import { startErrorReports } from "@/lib/report-error";
import { setSessionHint } from "@/lib/session-hint";
import { LocaleProvider, storedLocale } from "@/locales/client";
import { createAppRouter } from "./router";

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);
const router = createAppRouter(convex);

/**
 * Copies Convex Auth's state to the route guards (lib/auth-state.ts) and to
 * the cookie that opens the app at "/" (lib/session-hint.ts), and runs the
 * guards again when someone signs in or out in this tab or another.
 */
function AuthBridge() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const known = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    setAuthState({ isLoading, isAuthenticated });
    if (isLoading) return;
    setSessionHint(isAuthenticated);
    if (known.current !== undefined && known.current !== isAuthenticated) {
      void router.invalidate();
    }
    known.current = isAuthenticated;
  }, [isLoading, isAuthenticated]);
  return null;
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("index.html has no #root");
}
createRoot(root).render(
  <StrictMode>
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <TooltipProvider delayDuration={0}>
        <LocaleProvider initial={storedLocale()}>
          <ConvexAuthProvider
            client={convex}
            // After Google, the code in the address goes through the router.
            replaceURL={(url) => replaceAddress(router, url)}
          >
            <AuthBridge />
            <RouterProvider router={router} />
          </ConvexAuthProvider>
          <AppToaster />
        </LocaleProvider>
      </TooltipProvider>
    </ThemeProvider>
  </StrictMode>,
);

startErrorReports();
