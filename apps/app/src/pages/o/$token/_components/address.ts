import { useEffect, useState } from "react";

let asked: Promise<string | undefined> | undefined;

/**
 * Which address this browser comes from, as Cloudflare saw it: the Worker
 * answers /api/client-address (worker/index.ts). Asked once per page; a
 * failure asks again next time.
 */
function clientAddress(): Promise<string | undefined> {
  asked ??= fetch("/api/client-address", {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  })
    .then((response) => (response.ok ? response.json() : {}))
    .then((answer: { address?: unknown }) =>
      typeof answer.address === "string" ? answer.address : undefined,
    )
    .catch(() => {
      asked = undefined;
      return undefined;
    });
  return asked;
}

/**
 * The address the client signs from, kept with the signature as evidence
 * (ADR 0038). Asked when the accept form opens, so it's known by the time
 * they sign; undefined where nothing answers, as on a laptop.
 */
export function useAddress(): string | undefined {
  const [address, setAddress] = useState<string>();
  useEffect(() => {
    let mounted = true;
    void clientAddress().then((value) => {
      if (mounted) setAddress(value);
    });
    return () => {
      mounted = false;
    };
  }, []);
  return address;
}
