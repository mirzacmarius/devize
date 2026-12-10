import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import { hasSessionHint } from "@/lib/session-hint";

type SiteLinkProps = Omit<ComponentProps<"a">, "href"> & {
  /** A page of this site, with an optional section: "/preturi#producatori". */
  href: string;
};

/**
 * A link to a page of this site. The router opens it without reloading and
 * loads the page's code while the pointer rests on it; the build follows
 * every one and fails on an address that has no page.
 *
 * "/" is the exception for someone signed in: there the Worker opens the app
 * (ADR 0057), so the browser loads it instead of the router.
 */
export function SiteLink({ href, onClick, ...props }: SiteLinkProps) {
  const [to, hash] = href.split("#");
  return (
    <Link
      to={to}
      hash={hash}
      onClick={(event) => {
        onClick?.(event);
        if (href === "/" && hasSessionHint(document.cookie)) {
          event.preventDefault();
          window.location.assign("/");
        }
      }}
      {...props}
    />
  );
}
