"use client";

import * as React from "react";
import { composeRefs, Slot } from "./slot";

/**
 * What a popup's trigger saw before the popup's behavior was loaded
 * (load-on-intent.ts). The trigger that replaces it reads this once.
 */
export interface TriggerIntent {
  // Pressed with a pointer or an opening key: the popup opens on arrival.
  intent: React.RefObject<"pointer" | "keyboard" | null>;
  // Had the focus: the loaded trigger takes it back.
  hadFocus: React.RefObject<boolean>;
  trigger: React.RefObject<HTMLElement | null>;
}

export function useTriggerIntent(): TriggerIntent {
  const intent = React.useRef<"pointer" | "keyboard" | null>(null);
  const hadFocus = React.useRef(false);
  const trigger = React.useRef<HTMLElement | null>(null);
  return { intent, hadFocus, trigger };
}

const openKeys = new Set(["Enter", " ", "ArrowDown", "ArrowUp"]);

interface PendingTriggerProps extends React.ComponentProps<"button"> {
  asChild?: boolean;
  state: TriggerIntent;
  // Starts loading the popup's behavior.
  warm: () => void;
  popup: "menu" | "listbox";
}

/**
 * A popup's trigger before its behavior is here: a button that looks the
 * same, loads the behavior on intent, and remembers a press or an opening
 * key so the popup opens as soon as it arrives.
 */
export function PendingTrigger({
  asChild,
  state,
  warm,
  popup,
  ref,
  onPointerEnter,
  onFocus,
  onPointerDown,
  onClick,
  onKeyDown,
  ...props
}: PendingTriggerProps) {
  const own = React.useRef<HTMLButtonElement | null>(null);
  const { hadFocus } = state;
  React.useLayoutEffect(() => {
    const element = own.current;
    return () => {
      if (element && element === document.activeElement) {
        hadFocus.current = true;
      }
    };
  }, [hadFocus]);
  const intend = (kind: "pointer" | "keyboard") => {
    state.intent.current = kind;
    warm();
  };
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      type={asChild ? undefined : "button"}
      aria-haspopup={popup}
      aria-expanded={false}
      data-state="closed"
      {...props}
      ref={composeRefs(ref, own, state.trigger)}
      onPointerEnter={(event: React.PointerEvent<HTMLButtonElement>) => {
        onPointerEnter?.(event);
        warm();
      }}
      onFocus={(event: React.FocusEvent<HTMLButtonElement>) => {
        onFocus?.(event);
        warm();
      }}
      onPointerDown={(event: React.PointerEvent<HTMLButtonElement>) => {
        onPointerDown?.(event);
        if (event.button === 0 && event.pointerType === "mouse") {
          intend("pointer");
        }
      }}
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!state.intent.current) intend("pointer");
      }}
      onKeyDown={(event: React.KeyboardEvent<HTMLButtonElement>) => {
        onKeyDown?.(event);
        if (!event.defaultPrevented && openKeys.has(event.key)) {
          event.preventDefault();
          intend("keyboard");
        }
      }}
    />
  );
}
