import { Link as RouterLink } from "@tanstack/react-router";
import type { AnchorHTMLAttributes, Ref } from "react";
import { isExternal, locationOf } from "@/lib/navigation";

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  /** A path on this site, with its query and hash: "/catalog?view=own". */
  href: string;
  /** Replaces the current entry in the history instead of adding one. */
  replace?: boolean;
  /** False for a link not worth loading ahead, such as one to a long list. */
  preload?: boolean;
  ref?: Ref<HTMLAnchorElement>;
};

/**
 * A link to a page of the app. Its page's code and first data start loading
 * while the pointer rests on it or a finger presses it (ADR 0056). A link to
 * another site is a plain <a>.
 */
export function Link({ href, replace, preload, ref, ...props }: LinkProps) {
  if (isExternal(href)) {
    return <a ref={ref} href={href} {...props} />;
  }
  return (
    <RouterLink
      ref={ref}
      {...locationOf(href)}
      replace={replace}
      preload={preload === false ? false : undefined}
      {...props}
    />
  );
}
