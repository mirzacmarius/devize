import type { api } from "@devize/backend/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
} from "react";
import { useRouter } from "@/lib/navigation";

export type Firm = FunctionReturnType<
  typeof api.accounts.organizations.listMine
>[number];

const FirmContext = createContext<{ firm: Firm; firms: Firm[] } | null>(null);

/**
 * The Firmă the user works in: the one they used last. Every page in the
 * dashboard reads it with `useFirm()` and passes its id to the backend.
 */
export function FirmProvider({
  firms,
  children,
}: {
  firms: Firm[];
  children: ReactNode;
}) {
  const router = useRouter();
  const firm = firms[0];
  const value = useMemo(() => (firm ? { firm, firms } : null), [firm, firms]);

  // Someone who leaves their last firm starts again from the firm step.
  useEffect(() => {
    if (!firm) {
      router.replace("/onboarding/firm");
    }
  }, [firm, router]);

  if (!value) {
    return null;
  }
  return <FirmContext.Provider value={value}>{children}</FirmContext.Provider>;
}

export function useFirm() {
  const value = useContext(FirmContext);
  if (!value) {
    throw new Error("useFirm() needs a FirmProvider above it");
  }
  return value;
}
