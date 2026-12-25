import { plansEnabled } from "./config";
import { get } from "./db";

/*
 * The Christmas offer on Pro. The discount itself is a code in Dodo (Sales → Discounts), which must
 * match: 50%, 3 subscription cycles, once per customer, Pro only. Dodo then goes back to PRO_PRICE by
 * itself. Checkout applies the code, so nobody types it. After OFFER.ends the offer leaves the site.
 */
export const OFFER = {
  name: "Christmas offer",
  code: "CHRISTMAS2026",
  price: "$4.50",
  months: 3,
  starts: Date.UTC(2026, 11, 25),
  /** The first moment it's over. */
  ends: Date.UTC(2027, 0, 4),
  lastDay: "3 January",
  lastYear: 2027,
};

/** The offer, while it can be bought. */
export const liveOffer = (now = Date.now()) => (plansEnabled() && now >= OFFER.starts && now < OFFER.ends ? OFFER : null);

/** The offer, for as long as someone may still be paying its price: the terms keep it until then. */
export const offerInTerms = (now = Date.now()) => (plansEnabled() && now >= OFFER.starts && now < Date.UTC(2027, 4, 1) ? OFFER : null);

/** Could this subscription have been bought with the offer, and still be in its cheaper months? */
export const mayHaveOffer = (boughtAt: number, now = Date.now()) => boughtAt >= OFFER.starts && boughtAt < OFFER.ends && offerInTerms(now) !== null;

/** The offer for this developer: once per person. A payment that never went through doesn't use it up. */
export async function offerFor(userId: number) {
  const offer = liveOffer();
  if (!offer) return null;
  const used = await get(
    "SELECT 1 AS ok FROM subscriptions WHERE user_id = ? AND created_at >= ? AND status NOT IN ('pending', 'failed')",
    userId, offer.starts,
  );
  return used ? null : offer;
}
