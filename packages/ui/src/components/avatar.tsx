import * as React from "react";

import { cn } from "../utils";
import { composeRefs } from "../utils/slot";

// A person's picture, with their initials until it has loaded or when it
// can't. Our own few lines, as Radix's avatar was: UI-SDK's would ship its
// whole core (about 13 kB) with every page, since the frame shows one
// (ADR 0060).

type Status = "idle" | "loading" | "loaded" | "error";

const AvatarContext = React.createContext<{
  status: Status;
  setStatus: (status: Status) => void;
} | null>(null);

function useAvatar(part: string) {
  const avatar = React.use(AvatarContext);
  if (!avatar) throw new Error(`${part} must be inside an Avatar`);
  return avatar;
}

function Avatar({ className, ...props }: React.ComponentProps<"span">) {
  const [status, setStatus] = React.useState<Status>("idle");
  return (
    <AvatarContext value={{ status, setStatus }}>
      <span
        className={cn(
          "relative flex size-8 shrink-0 overflow-hidden rounded-full",
          className,
        )}
        {...props}
      />
    </AvatarContext>
  );
}

// Shown once the picture has loaded; until then, and if it fails, the
// fallback shows.
function AvatarImage({
  className,
  src,
  // Empty by default: a picture beside the person's name adds nothing.
  alt = "",
  onLoad,
  onError,
  ref,
  ...props
}: React.ComponentProps<"img">) {
  const { status, setStatus } = useAvatar("AvatarImage");
  const own = React.useRef<HTMLImageElement>(null);
  React.useLayoutEffect(() => {
    const image = own.current;
    // A picture the browser already has may have loaded before React
    // listened for it.
    if (image?.complete && image.naturalWidth > 0) setStatus("loaded");
    else setStatus(src ? "loading" : "error");
    return () => setStatus("idle");
  }, [src, setStatus]);
  if (!src) return null;
  return (
    <img
      ref={composeRefs(ref, own)}
      src={src}
      alt={alt}
      hidden={status !== "loaded"}
      className={cn("aspect-square size-full object-cover", className)}
      onLoad={(event) => {
        onLoad?.(event);
        setStatus("loaded");
      }}
      onError={(event) => {
        onError?.(event);
        setStatus("error");
      }}
      {...props}
    />
  );
}

function AvatarFallback({ className, ...props }: React.ComponentProps<"span">) {
  const { status } = useAvatar("AvatarFallback");
  if (status === "loaded") return null;
  return (
    <span
      className={cn(
        "flex size-full items-center justify-center rounded-full bg-muted text-[12px] font-semibold tracking-[0.02em] text-ink-2",
        className,
      )}
      {...props}
    />
  );
}

export { Avatar, AvatarFallback, AvatarImage };
