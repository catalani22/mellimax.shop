import { requireUser } from "../_lib/auth.js";
import { DISCOUNTS, couponView, nextLevel, syncGenius } from "../_lib/genius.js";
import { handle, json } from "../_lib/http.js";

export const onRequestGet = handle(async ({ request, env }) => {
  const user = await requireUser(env, request);
  const { stats, level, coupons, active } = await syncGenius(env.DB, user.id);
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
    discountPercent: DISCOUNTS[level] ?? 0,
    shares: stats.shares,
    purchases: stats.purchases,
    referrals: { registered: stats.referralsRegistered, converted: stats.referralsConverted },
    clicks: stats.clicks,
    referral: { code: user.referral_code, url: `${new URL(request.url).origin}/?ref=${user.referral_code}` },
    coupon: active ? couponView(active) : null,
    next: nextLevel(level, stats),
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
