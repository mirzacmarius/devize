import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useEffect, useRef } from "react";

// How long the words must stay as they are before the search counts: a
// search, not each letter typed.
const SETTLED_MS = 1500;
const MIN_LENGTH = 3;

/**
 * Tells the Agentul de producători (ADR 0058) that a firm searched the
 * catalog and found no producer's norm, so a Producător whose name or brand
 * the words hold rises in its priority. The server keeps only a monthly
 * count per Producător, never the words. Each search counts once per page.
 */
export function useSearchDemand(
  organizationId: Id<"organizations">,
  text: string,
  // The norms the search shows; undefined while it loads.
  results: readonly { source: string }[] | undefined,
) {
  const noteSearch = useMutation(api.producerAgent.demand.noteSearch);
  const counted = useRef(new Set<string>());
  const words = text.trim().toLowerCase();
  const missing =
    results !== undefined &&
    !results.some((norm) => norm.source === "manufacturer");

  useEffect(() => {
    if (!missing || words.length < MIN_LENGTH || counted.current.has(words)) {
      return;
    }
    const timer = setTimeout(() => {
      counted.current.add(words);
      // Demand is a hint to the agent: a failed count changes nothing a
      // person sees.
      noteSearch({ organizationId, text: words }).catch(() => undefined);
    }, SETTLED_MS);
    return () => clearTimeout(timer);
  }, [missing, words, organizationId, noteSearch]);
}
