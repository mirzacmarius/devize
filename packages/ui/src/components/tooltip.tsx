"use client";

import * as React from "react";
import { loadOnIntent } from "../utils/load-on-intent";
import { Slot } from "../utils/slot";
import type * as Parts from "./overlays/tooltip-parts";

// A short hint beside its trigger. Its behavior is UI-SDK's tooltip, which a
// page loads once a pointer or the focus reaches a trigger, or once the
// browser is idle (overlays/tooltip-parts.tsx).
const tips = loadOnIntent(() => import("./overlays/tooltip-parts"));

const DelayContext = React.createContext<number | undefined>(undefined);

// The delay, in ms, before every tooltip inside opens. UI-SDK needs no
// provider: one open tooltip already makes the next open at once.
function TooltipProvider({
  delayDuration,
  children,
}: {
  delayDuration?: number;
  children?: React.ReactNode;
}) {
  return <DelayContext value={delayDuration}>{children}</DelayContext>;
}

const PendingContext = React.createContext<React.RefObject<boolean> | null>(
  null,
);

interface TooltipProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  delayDuration?: number;
  children?: React.ReactNode;
}

function Tooltip({ delayDuration, children, ...props }: TooltipProps) {
  const parts = tips.useModule();
  const shared = React.useContext(DelayContext);
  const pending = React.useRef(false);
  if (!parts) {
    return <PendingContext value={pending}>{children}</PendingContext>;
  }
  return (
    <parts.Tooltip delay={delayDuration ?? shared} pending={pending} {...props}>
      {children}
    </parts.Tooltip>
  );
}

function TooltipTrigger({
  asChild,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  ...props
}: Parts.TriggerProps) {
  const parts = tips.useModule();
  const pending = React.useContext(PendingContext);
  if (parts) {
    return (
      <parts.Trigger
        asChild={asChild}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onFocus={onFocus}
        onBlur={onBlur}
        {...props}
      />
    );
  }
  const mark = (hovered: boolean) => {
    if (pending) pending.current = hovered;
    if (hovered) tips.warm();
  };
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      type={asChild ? undefined : "button"}
      {...props}
      onPointerEnter={(event: React.PointerEvent<HTMLButtonElement>) => {
        onPointerEnter?.(event);
        mark(true);
      }}
      onPointerLeave={(event: React.PointerEvent<HTMLButtonElement>) => {
        onPointerLeave?.(event);
        mark(false);
      }}
      onFocus={(event: React.FocusEvent<HTMLButtonElement>) => {
        onFocus?.(event);
        mark(true);
      }}
      onBlur={(event: React.FocusEvent<HTMLButtonElement>) => {
        onBlur?.(event);
        mark(false);
      }}
    />
  );
}

function TooltipContent(props: Parts.ContentProps) {
  const Content = tips.useModule()?.Content;
  return Content ? <Content {...props} /> : null;
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
