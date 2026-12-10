import * as React from "react";

type AnyProps = Record<string, unknown>;

/**
 * Renders its only child with the props given to the Slot merged in, for the
 * `asChild` prop: class names join, styles merge, both event handlers run
 * (the child's first, the Slot's unless the child prevented the default),
 * and both refs are set. The child's other props win.
 */
function Slot({
  children,
  ...props
}: AnyProps & { children?: React.ReactNode }) {
  if (!React.isValidElement<AnyProps>(children)) return null;
  return React.cloneElement(children, mergeSlotProps(props, children.props));
}

function mergeSlotProps(slot: AnyProps, child: AnyProps): AnyProps {
  const merged: AnyProps = { ...slot };
  for (const key in child) {
    const ours = slot[key];
    const theirs = child[key];
    if (theirs === undefined) continue;
    if (
      /^on[A-Z]/.test(key) &&
      typeof ours === "function" &&
      typeof theirs === "function"
    ) {
      merged[key] = (...args: unknown[]) => {
        const result = theirs(...args);
        const event = args[0] as { defaultPrevented?: boolean } | undefined;
        if (!event?.defaultPrevented) ours(...args);
        return result;
      };
    } else if (key === "className" && ours) {
      merged.className = `${ours as string} ${theirs as string}`;
    } else if (key === "style" && ours) {
      merged.style = { ...(ours as object), ...(theirs as object) };
    } else if (key === "ref" && ours) {
      merged.ref = composeRefs(
        ours as React.Ref<unknown>,
        theirs as React.Ref<unknown>,
      );
    } else {
      merged[key] = theirs;
    }
  }
  return merged;
}

function setRef<T>(ref: React.Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") return ref(value);
  if (ref) (ref as React.RefObject<T | null>).current = value;
}

/** One ref that sets all of the given ones. */
function composeRefs<T>(...refs: (React.Ref<T> | undefined)[]) {
  return (value: T | null) => {
    const cleanups = refs.map((ref) => setRef(ref, value));
    return () => {
      cleanups.forEach((cleanup, index) => {
        if (typeof cleanup === "function") cleanup();
        else setRef(refs[index], null);
      });
    };
  };
}

export { composeRefs, Slot };
