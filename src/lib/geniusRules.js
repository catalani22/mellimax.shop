export const RULES = {
  sharesRequired: 3,
  purchases: { 1: 1, 2: 2, 3: 5 },
  referrals: { 1: 0, 2: 1, 3: 3 },
};

export const REACH = {
  1: { purchases: 1, shares: 3, sharesAlone: true, purchasesNeedShares: false, referrals: 0 },
  2: { purchases: 2, shares: 3, sharesAlone: false, purchasesNeedShares: true, referrals: 1 },
  3: { purchases: 5, shares: 3, sharesAlone: false, purchasesNeedShares: true, referrals: 3 },
};

export const KEEP = {
  1: { purchases: 1, shares: 1, sharesAlone: true, purchasesNeedShares: false, referrals: 0 },
  2: { purchases: 1, shares: 1, sharesAlone: false, purchasesNeedShares: true, referrals: 1 },
  3: { purchases: 2, shares: 1, sharesAlone: false, purchasesNeedShares: true, referrals: 2 },
};

export const LEVEL_VALIDITY_MONTHS = 12;
export const SHARE_MIN_SECONDS = 12;
export const SHARE_MAX_HOURS = 24;

export const DISCOUNTS = { 1: 10, 2: 15, 3: 20 };
export const PAYMENT_METHODS = ["pix_cora", "infinitepay", "crypto_nowpayments"];
export const PAYMENT_DISCOUNTS = { pix_cora: 5, infinitepay: 0, crypto_nowpayments: 5 };
export const GENIUS_NETWORKS = ["whatsapp", "facebook", "x", "telegram", "share"];
export const REFERRAL_PATTERN = /^[a-hjkmnp-z2-9]{8}$/;

export function meets(rule, { shares = 0, purchases = 0, referrals = 0 } = {}) {
  if (rule.referrals > 0 && referrals >= rule.referrals) return true;
  if (rule.sharesAlone && shares >= rule.shares) return true;
  if (purchases < rule.purchases) return false;
  return !rule.purchasesNeedShares || shares >= rule.shares;
}

export function geniusLevel(stats) {
  for (const level of [3, 2, 1]) if (meets(REACH[level], stats)) return level;
  return 0;
}

export const keepLevel = (level, stats) => level > 0 && meets(KEEP[level], stats);

const progress = (rule, stats) => ({
  shares: { have: stats.shares, need: rule.shares },
  purchases: { have: stats.purchases, need: rule.purchases, needsShares: rule.purchasesNeedShares },
  referrals: { have: stats.referrals, need: rule.referrals },
});

export function nextLevel(level, stats) {
  const current = level ?? 0;
  if (current >= 3) return null;
  const target = current + 1;
  return { level: target, discount: DISCOUNTS[target], ...progress(REACH[target], stats) };
}

export function keepProgress(level, stats) {
  return level > 0 ? { level, ...progress(KEEP[level], stats) } : null;
}

const toCents = (value) => Math.round((Number(value) || 0) * 100);
const clampPercent = (value) => Math.min(Math.max(Number(value) || 0, 0), 100);

export function priceBreakdown(subtotal, { couponPercent = 0, method = "infinitepay" } = {}) {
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

export const pixPrice = (price) => priceBreakdown(price, { method: "pix_cora" }).total;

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
