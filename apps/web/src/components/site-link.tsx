import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";

type SiteLinkProps = Omit<ComponentProps<"a">, "href"> & {
  /** A page of this site, with an optional section: "/preturi#producatori". */
  href: string;
};

/**
 * A link to a page of this site. The router opens it without reloading and
 * loads the page's code while the pointer rests on it; the build follows
 * every one and fails on an address that has no page.
 */
export function SiteLink({ href, ...props }: SiteLinkProps) {
  const [to, hash] = href.split("#");
  return <Link to={to} hash={hash} {...props} />;
}
