"use client";

import { ChevronsUpDown } from "lucide-react";
import * as React from "react";
import { cn } from "../utils";
import { loadOnIntent } from "../utils/load-on-intent";
import {
  PendingTrigger,
  type TriggerIntent,
  useTriggerIntent,
} from "../utils/pending-trigger";
import { composeRefs } from "../utils/slot";
import type * as Parts from "./overlays/select-parts";

// A choice of one value from a list. Its behavior is UI-SDK's select, which a
// page loads once a pointer or the focus reaches a trigger, or once the
// browser is idle (overlays/select-parts.tsx). Until then the trigger is a
// plain button that shows the selected item's text and remembers a press, and
// the list opens as soon as the behavior is here.
const selects = loadOnIntent(() => import("./overlays/select-parts"));

interface SelectState extends TriggerIntent {
  value: string;
  labels: ReadonlyMap<string, string>;
  disabled: boolean;
}

const SelectContext = React.createContext<SelectState | null>(null);

function useSelect(part: string): SelectState {
  const select = React.useContext(SelectContext);
  if (!select) throw new Error(`${part} must be inside a Select`);
  return select;
}

interface SelectProps {
  // "" selects nothing and shows the placeholder.
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  name?: string;
  required?: boolean;
  children?: React.ReactNode;
}

function Select({
  value: valueProp,
  defaultValue = "",
  onValueChange,
  disabled = false,
  name,
  required,
  children,
}: SelectProps) {
  const parts = selects.useModule();
  const [uncontrolled, setUncontrolled] = React.useState(defaultValue);
  const value = valueProp ?? uncontrolled;
  const { intent, hadFocus, trigger } = useTriggerIntent();
  const labels = itemLabels(children);
  const setValue = (next: string) => {
    if (next === value) return;
    setUncontrolled(next);
    onValueChange?.(next);
  };
  const state = { value, labels, disabled, intent, hadFocus, trigger };
  return (
    <SelectContext value={state}>
      {parts ? (
        <parts.Select
          value={value}
          onValueChange={setValue}
          labels={labels}
          disabled={disabled}
          name={name}
          required={required}
          intent={intent}
          hadFocus={hadFocus}
          trigger={trigger}
        >
          {children}
        </parts.Select>
      ) : (
        children
      )}
    </SelectContext>
  );
}

const triggerClass =
  "flex h-9 w-full items-center justify-between whitespace-nowrap rounded-md border border-input border-b-edge bg-field px-3 py-2 text-body text-ink transition-[border-color,box-shadow] hover:border-edge placeholder:text-ink-3 focus:outline-none focus-visible:shadow-[0_0_0_3px_hsl(var(--ring)/0.2)] disabled:cursor-not-allowed disabled:border-transparent disabled:bg-muted disabled:text-ink-3 data-[placeholder]:text-ink-3 [&>span]:line-clamp-1";

// The button that opens the list and shows the selected item.
function SelectTrigger({
  className,
  children,
  ref,
  ...props
}: React.ComponentProps<"button">) {
  const select = useSelect("SelectTrigger");
  const parts = selects.useModule();
  const content = (
    <>
      {children}
      <ChevronsUpDown aria-hidden className="h-4 w-4 shrink-0 text-ink-3" />
    </>
  );
  if (!parts) {
    return (
      <PendingTrigger
        role="combobox"
        disabled={select.disabled}
        data-placeholder={select.value === "" ? "" : undefined}
        className={cn(triggerClass, className)}
        {...props}
        ref={ref}
        state={select}
        warm={selects.warm}
        popup="listbox"
      >
        {content}
      </PendingTrigger>
    );
  }
  return (
    <parts.Trigger
      className={cn(triggerClass, className)}
      {...props}
      ref={composeRefs(ref, select.trigger)}
    >
      {content}
    </parts.Trigger>
  );
}

// The selected item's text, the placeholder, or the children given.
function SelectValue({ placeholder, children, ...props }: Parts.ValueProps) {
  const select = useSelect("SelectValue");
  const parts = selects.useModule();
  if (parts) {
    return (
      <parts.Value placeholder={placeholder} {...props}>
        {children}
      </parts.Value>
    );
  }
  const label = select.labels.get(select.value);
  return (
    <span data-placeholder={label === undefined ? "" : undefined} {...props}>
      {children ?? label ?? placeholder}
    </span>
  );
}

/**
 * A part that renders the loaded behavior's part. It's only ever inside the
 * list, which shows once the behavior is here.
 */
function loadedPart<Name extends keyof typeof Parts>(name: Name) {
  type Props = React.ComponentProps<(typeof Parts)[Name]>;
  function Part(props: Props) {
    const parts = selects.useModule();
    if (!parts) return null;
    const Loaded = parts[name] as React.ComponentType<object>;
    return <Loaded {...(props as object)} />;
  }
  return Part;
}

const SelectContent = loadedPart("Content");
const SelectItem = loadedPart("Item");
const SelectGroup = loadedPart("Group");
const SelectLabel = loadedPart("Label");
const SelectSeparator = loadedPart("Separator");

/**
 * Each item's text by its value, read from the select's children, so the
 * trigger can show the selected item before the list has ever rendered.
 */
function itemLabels(children: React.ReactNode): Map<string, string> {
  const labels = new Map<string, string>();
  const visit = (node: React.ReactNode) => {
    React.Children.forEach(node, (child) => {
      if (
        !React.isValidElement<{ value?: unknown; children?: React.ReactNode }>(
          child,
        )
      ) {
        return;
      }
      if (child.type === SelectItem && typeof child.props.value === "string") {
        labels.set(child.props.value, textOf(child.props.children).trim());
        return;
      }
      visit(child.props.children);
    });
  };
  visit(children);
  return labels;
}

function textOf(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return textOf(node.props.children);
  }
  return "";
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
