import { QuestionsCard } from "./questions-card";
import { RightsCard } from "./rights-card";
import type { Choice, OpenOfferView } from "./types";

/**
 * Under the price: a consumer's right to withdraw, and the questions the
 * client asks the firm about the Ofertă.
 */
export function RightsAndQuestions({
  token,
  offer,
  choice,
}: {
  token: string;
  offer: OpenOfferView;
  choice: Choice;
}) {
  return (
    <>
      {offer.consumer && <RightsCard token={token} offer={offer} />}
      <QuestionsCard token={token} offer={offer} choice={choice} />
    </>
  );
}
