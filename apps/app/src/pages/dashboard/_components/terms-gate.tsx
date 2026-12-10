import { TERMS_VERSION } from "@devize/backend/convex/accounts/terms";
import { Suspense } from "react";
import { useFirm } from "@/components/firm-provider";
import { onIntent } from "@/components/on-intent";

// Most firms have accepted the current terms, so the notice's code loads
// only for a firm that hasn't (byte budgets, ADR 0063).
const Notice = onIntent(() =>
  import("./terms-notice").then((module) => module.TermsNotice),
);

/** The terms notice above every page, for a Firmă that hasn't accepted them. */
export function TermsGate() {
  const { firm } = useFirm();
  if (firm.termsVersion === TERMS_VERSION) {
    return null;
  }
  return (
    <Suspense fallback={null}>
      <Notice.Component />
    </Suspense>
  );
}
