import { requireUser } from "../_lib/auth.js";
import { couponView, geniusTotals, nextLevel, syncGenius } from "../_lib/genius.js";
import { keepProgress } from "../../../src/lib/geniusRules.js";
import { handle, json } from "../_lib/http.js";

export const onRequestGet = handle(async ({ request, env }) => {
  const user = await requireUser(env, request);
  const { stats, keepStats, level, expiresAt, since, clicks, coupons, active } = await syncGenius(env.DB, user.id);
  const totals = await geniusTotals(env.DB, user.id);
  const shared = await env.DB
    .prepare(
      `SELECT s.product_id, s.networks, s.validated, s.clicks, p.slug, p.title
       FROM shares s JOIN products p ON p.id = s.product_id
       WHERE s.user_id = ? ORDER BY s.last_shared_at DESC, s.id DESC LIMIT 50`,
    )
    .bind(user.id)
    .all();
  return json({
    level,
    discountPercent: active ? Number(active.discount_pct) : 0,
    validUntil: expiresAt,
    since,
    shares: stats.shares,
    purchases: stats.purchases,
    referrals: { registered: totals.referralsRegistered, converted: totals.referralsConverted },
    cycle: { shares: stats.shares, purchases: stats.purchases, referralsConverted: stats.referralsConverted },
    clicks,
    referral: { code: user.referral_code, url: `${new URL(request.url).origin}/?ref=${user.referral_code}` },
    coupon: active ? couponView(active) : null,
    next: nextLevel(level, stats),
    keep: keepProgress(level, keepStats),
    coupons: coupons.map(couponView),
    shared: (shared.results ?? []).map((row) => ({
      productId: row.product_id,
      slug: row.slug,
      title: row.title,
      networks: row.networks ? row.networks.split(",") : [],
      validated: Number(row.validated),
      clicks: Number(row.clicks),
    })),
  });
});
