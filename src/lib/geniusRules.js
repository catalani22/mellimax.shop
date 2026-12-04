export const RULES = {
  sharesRequired: 3,
  purchases: { 1: 1, 2: 2, 3: 5 },
  referrals: { 1: 0, 2: 1, 3: 3 },
};

export const DISCOUNTS = { 1: 10, 2: 15, 3: 20 };
export const PAYMENT_DISCOUNTS = { card: 0, pix: 5, crypto: 5 };
export const GENIUS_NETWORKS = ["whatsapp", "facebook", "x", "telegram", "share"];
export const REFERRAL_PATTERN = /^[a-hjkmnp-z2-9]{8}$/;
export const COUPON_VALIDITY = "+10 years";

export function geniusLevel({ shares = 0, purchases = 0, referrals = 0 } = {}) {
  const shared = shares >= RULES.sharesRequired;
  if (referrals >= RULES.referrals[3] || (shared && purchases >= RULES.purchases[3])) return 3;
  if (referrals >= RULES.referrals[2] || (shared && purchases >= RULES.purchases[2])) return 2;
  if (purchases >= RULES.purchases[1] || shared) return 1;
  return 0;
}

export function nextLevel(level, stats) {
  const current = level ?? 0;
  if (current >= 3) return null;
  const target = current + 1;
  return {
    level: target,
    discount: DISCOUNTS[target],
    shares: { have: stats.shares, need: RULES.sharesRequired },
    purchases: { have: stats.purchases, need: RULES.purchases[target] },
    referrals: { have: stats.referrals, need: RULES.referrals[target] },
  };
}

const toCents = (value) => Math.round((Number(value) || 0) * 100);
const clampPercent = (value) => Math.min(Math.max(Number(value) || 0, 0), 100);

export function priceBreakdown(subtotal, { couponPercent = 0, method = "card" } = {}) {
  const subtotalCents = toCents(subtotal);
  const couponCents = Math.round((subtotalCents * clampPercent(couponPercent)) / 100);
  const afterCoupon = subtotalCents - couponCents;
  const paymentCents = Math.round((afterCoupon * (PAYMENT_DISCOUNTS[method] ?? 0)) / 100);
  const reais = (cents) => cents / 100;
  return {
    subtotal: reais(subtotalCents),
    coupon: reais(couponCents),
    afterCoupon: reais(afterCoupon),
    payment: reais(paymentCents),
    total: reais(afterCoupon - paymentCents),
  };
}

export function normalizeReferral(value) {
  const code = typeof value === "string" ? value.trim().toLowerCase() : "";
  return REFERRAL_PATTERN.test(code) ? code : "";
}

export function normalizeCoupon(value) {
  const text = typeof value === "string" ? value.trim().toUpperCase().replace(/\s+/g, " ") : "";
  const match = /^GENIUS[- ]?([A-HJ-KM-NP-Z2-9]{8})$/.exec(text);
  return match ? `GENIUS-${match[1]}` : "";
}

export const levelOfDiscount = (percent) => ({ 10: 1, 15: 2, 20: 3 })[Number(percent)] ?? 0;
