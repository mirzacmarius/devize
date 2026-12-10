import { cn } from "@devize/ui/utils";
import { SiteLink } from "./site-link";

/**
 * A header link. The router marks it aria-current="page" when its page, or a
 * page under it, is open.
 */
export function NavLink({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <SiteLink
      href={href}
      className={cn(
        "rounded-md px-3 py-2 text-body text-ink-2 transition-colors hover:bg-tile hover:text-ink aria-[current=page]:text-ink",
        className,
      )}
    >
      {children}
    </SiteLink>
  );
}
