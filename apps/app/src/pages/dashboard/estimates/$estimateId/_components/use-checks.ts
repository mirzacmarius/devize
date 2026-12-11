import { api } from "@devize/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { useScopedI18n } from "@/locales/client";
import { runChecks } from "./checks";
import type { Estimate, Updates } from "./types";

/**
 * The checks a Deviz should pass before it goes to a client, and how far it
 * got, said the same in the rail, in the links above the Articole and when
 * it's marked sent.
 */
export function useChecks(estimate: Estimate, updates: Updates | undefined) {
  const t = useScopedI18n("estimate");
  const omissions = useQuery(api.proposals.omissions.latest, {
    estimateId: estimate._id,
  });
  const details = useQuery(api.accounts.organizations.get, {
    organizationId: estimate.organizationId,
  });
  const checks = runChecks({
    lineItems: estimate.lineItems,
    tender: estimate.kind === "tender",
    omissions,
    client: estimate.client,
    vat: estimate.markups.vat,
    vatPayer: details?.vatPayer,
    updates,
  });
  const passed = checks.filter((check) => check.state === "passed").length;
  const score =
    passed === checks.length
      ? t("checks.score", { passed, total: checks.length })
      : checks.length - passed === 1
        ? t("checks.leftOne", { total: checks.length })
        : t("checks.left", {
            left: checks.length - passed,
            total: checks.length,
          });
  return { checks, score };
}
