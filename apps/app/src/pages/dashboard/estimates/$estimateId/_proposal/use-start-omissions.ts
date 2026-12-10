import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { toast } from "@devize/ui/sonner";
import { useMutation } from "convex/react";
import { useState } from "react";
import { useProposalError } from "./use-proposal-error";

/** Starts an omissions check, and says why when it can't. */
export function useStartOmissions(estimateId: Id<"estimates">) {
  const start = useMutation(api.proposals.omissions.start);
  const proposalError = useProposalError();
  const [starting, setStarting] = useState(false);
  const run = async () => {
    setStarting(true);
    try {
      await start({ estimateId });
      return true;
    } catch (error) {
      toast.error(proposalError(error));
      return false;
    } finally {
      setStarting(false);
    }
  };
  return { start: run, starting };
}
