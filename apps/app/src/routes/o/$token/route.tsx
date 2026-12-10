import {
  createFileRoute,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import OfferError from "@/pages/o/$token/error";

/** An Ofertă's link, which the firm's client opens without an account. */
export const Route = createFileRoute("/o/$token")({
  errorComponent: OfferRouteError,
});

function OfferRouteError({ reset }: ErrorComponentProps) {
  return <OfferError reset={reset} />;
}
