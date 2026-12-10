import type * as React from "react";

import { cn } from "../utils";

export interface PageHeaderProps extends Omit<
  React.HTMLAttributes<HTMLElement>,
  "title"
> {
  // The identifier (DVZ-0142) or the name, never a sentence.
  title: React.ReactNode;
  // A StatusPill or the steps, where the line under the title starts.
  status?: React.ReactNode;
  // The line under the title: 3–4 facts joined by " · " on a detail page
  // ("Renovare baie · Maria Ionescu · 39.916,16 lei cu TVA"), one sentence
  // on a list page.
  description?: React.ReactNode;
  // At most a secondary and a primary Button, plus an icon button with a menu.
  actions?: React.ReactNode;
  // A Lucide icon or the product's photo, in a 56px tile before the title.
  thumb?: React.ReactNode;
  // The bar above the title: a Breadcrumb on the left, tools (date,
  // notifications) on the right.
  breadcrumb?: React.ReactNode;
  tools?: React.ReactNode;
}

// The top of every page: what this is, its state and the next action.
function PageHeader({
  title,
  status,
  description,
  actions,
  thumb,
  breadcrumb,
  tools,
  className,
  ...props
}: PageHeaderProps) {
  return (
    <header className={cn("grid min-w-0 gap-3", className)} {...props}>
      {(breadcrumb || tools) && (
        <div className="flex min-w-0 items-center justify-between gap-4">
          {breadcrumb ?? <span />}
          {tools && (
            <div className="flex shrink-0 items-center gap-3 text-meta text-ink-3">
              {tools}
            </div>
          )}
        </div>
      )}
      <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-3">
        {thumb && (
          <span
            aria-hidden
            className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-tile text-ink-2 shadow-[inset_0_0_0_1px_hsl(var(--border))] [&_svg]:size-6"
          >
            {thumb}
          </span>
        )}
        <div className="grid min-w-0 flex-1 basis-auto gap-0.5 sm:basis-64">
          <h1 className="m-0 text-title-screen text-ink [text-wrap:balance] max-sm:text-[22px] max-sm:leading-7">
            {title}
          </h1>
          {(status || description) && (
            // Facts after a status are a line, not a sentence: it has no measure.
            <div
              className={cn(
                "m-0 text-body tabular-nums text-ink-2 [text-wrap:pretty] [&_[data-slot=status-pill]]:text-body",
                !status && "max-w-[72ch]",
              )}
            >
              {status}
              {status && description && " · "}
              {description}
            </div>
          )}
        </div>
        {actions && (
          // Level with the title's line, and no taller than it.
          <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2 max-sm:[&>*]:h-11 max-sm:[&>*]:min-w-11 sm:-my-0.5">
            {actions}
          </div>
        )}
      </div>
    </header>
  );
}

export { PageHeader };
