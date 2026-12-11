// The links above the Articole (section-links.tsx) and the frame that holds
// their place while they load, so nothing under them moves when they come.

export const NAV_CLASS =
  "grid grid-cols-2 border-t border-border max-sm:-mx-4 max-sm:-mb-6 max-sm:-mt-3 sm:-mt-1 md:grid-cols-4 md:border-b xl:hidden";

export const LINK_CLASS =
  "flex min-h-14 min-w-0 items-center justify-between gap-2 border-border px-4 py-2 transition-colors max-sm:min-h-[52px] max-sm:py-1.5 hover:bg-tile focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-md:[&:nth-child(even)]:border-l max-md:[&:nth-child(n+3)]:border-t sm:max-md:[&:nth-child(even)]:pr-0 sm:max-md:[&:nth-child(odd)]:pl-0 md:gap-1 md:px-3 md:first:pl-0 md:last:pr-0 md:[&:not(:first-child)]:border-l";

/** Four empty cells where the links will be. */
export function SectionLinksFrame() {
  return (
    <div aria-hidden className={NAV_CLASS}>
      {[0, 1, 2, 3].map((cell) => (
        <span key={cell} className={LINK_CLASS} />
      ))}
    </div>
  );
}
