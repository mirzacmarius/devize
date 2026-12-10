"use client";

import * as React from "react";

import { cn } from "../utils";

interface SwitchProps
  extends Omit<
    React.ComponentProps<"button">,
    "onChange" | "value" | "defaultValue"
  > {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

/**
 * An on/off switch: a button with the switch role, as Radix's was, in a few
 * lines of our own. UI-SDK's switch would ship its whole core (about 17 kB)
 * with every page that shows one (ADR 0060).
 */
function Switch({
  checked: checkedProp,
  defaultChecked = false,
  onCheckedChange,
  className,
  onClick,
  ...props
}: SwitchProps) {
  const [uncontrolled, setUncontrolled] = React.useState(defaultChecked);
  const checked = checkedProp ?? uncontrolled;
  const state = checked ? "checked" : "unchecked";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-state={state}
      className={cn(
        "peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input",
        className,
      )}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        setUncontrolled(!checked);
        onCheckedChange?.(!checked);
      }}
    >
      <span
        data-state={state}
        className="pointer-events-none block h-4 w-4 rounded-full bg-background ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0"
      />
    </button>
  );
}

export { Switch, type SwitchProps };
