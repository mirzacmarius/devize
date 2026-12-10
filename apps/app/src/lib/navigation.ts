import {
  type AnyRouter,
  useLocation,
  useParams as useRouterParams,
  useRouter as useTanStackRouter,
} from "@tanstack/react-router";
import { useMemo } from "react";

const BASE = "https://devize.invalid";

/**
 * Where an address on this site leads, as the router takes it: "/catalog?
 * view=own#x" is the path, the query as strings and the hash.
 */
export function locationOf(href: string) {
  const url = new URL(href, BASE);
  return {
    to: url.pathname as never,
    search: Object.fromEntries(url.searchParams) as never,
    hash: url.hash ? url.hash.slice(1) : undefined,
  };
}

/**
 * Puts another address in place of this one, without waiting for its page.
 * Convex Auth waits for this before it signs in with the code Google sent
 * back, and the page's guard waits for that sign-in (lib/auth-state.ts):
 * waiting for the page here would leave both stuck on an empty screen.
 */
export function replaceAddress(router: AnyRouter, href: string): void {
  void router.navigate({ ...locationOf(href), replace: true });
}

/** Whether `href` leads to another site rather than a page of the app. */
export function isExternal(href: string): boolean {
  return new URL(href, BASE).origin !== BASE;
}

type NavigateOptions = {
  /** False keeps the page where it is scrolled, as for a filter's change. */
  scroll?: boolean;
};

/**
 * The app's navigation, by address: pages go to "/estimates/…?tab=…" as they
 * always wrote it, and the router underneath can change without touching them.
 */
export function useRouter() {
  const router = useTanStackRouter();
  return useMemo(
    () => ({
      push: (href: string, options?: NavigateOptions) =>
        void router.navigate({
          ...locationOf(href),
          resetScroll: options?.scroll !== false,
        }),
      replace: (href: string, options?: NavigateOptions) =>
        void router.navigate({
          ...locationOf(href),
          replace: true,
          resetScroll: options?.scroll !== false,
        }),
      back: () => router.history.back(),
      /** Starts loading the page's code and first data, as hovering its link does. */
      prefetch: (href: string) => void router.preloadRoute(locationOf(href)),
    }),
    [router],
  );
}

export function usePathname(): string {
  return useLocation({ select: (location) => location.pathname });
}

/** The address's query, read-only, as URLSearchParams. */
export function useSearchParams(): URLSearchParams {
  const search = useLocation({ select: (location) => location.searchStr });
  return useMemo(() => new URLSearchParams(search), [search]);
}

/** The page's $params, such as { estimateId } on /estimates/$estimateId. */
export function useParams(): Record<string, string | undefined> {
  return useRouterParams({ strict: false }) as Record<
    string,
    string | undefined
  >;
}

/**
 * The router's search as plain strings, as URLSearchParams reads it: the
 * app's addresses look like ?view=own, not ?view=%22own%22.
 */
export const searchFormat = {
  parse(search: string): Record<string, string> {
    return Object.fromEntries(new URLSearchParams(search));
  },
  stringify(search: Record<string, unknown>): string {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(search)) {
      if (value !== undefined && value !== null) {
        params.set(key, String(value));
      }
    }
    const text = params.toString();
    return text ? `?${text}` : "";
  },
};
