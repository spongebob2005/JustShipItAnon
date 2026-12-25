import { offerInTerms } from "@/lib/offer";
import { PRO_PRICE } from "@/lib/plans";

/** The offer's conditions, for the terms and refund pages. Nothing once nobody can still be on it. */
export function OfferTerms() {
  const offer = offerInTerms();
  if (!offer) return null;
  return (
    <p className="mt-3">
      {offer.name}: developers who upgrade by {offer.lastDay} {offer.lastYear} (UTC) pay {offer.price} a month plus any tax for
      their first {offer.months} months, then {PRO_PRICE} a month. It can be used once per person.
    </p>
  );
}
