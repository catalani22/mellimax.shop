import { ApiError, SESSION_COOKIE, isThrottled, limitKey, parseCookies, readSession, requireSecret } from "../_lib/auth.js";
import { normalizeReferral } from "../_lib/genius.js";
import { handle, json, readJson } from "../_lib/http.js";

const CLICKS_PER_IP_DAY = 50;

export const onRequestPost = handle(async ({ request, env }) => {
  const secret = requireSecret(env);
  const body = await readJson(request);
  const code = normalizeReferral(body.code);
  if (!code) return json({ ok: true });
  const deviceId = typeof body.deviceId === "string" && /^[a-f0-9]{16,64}$/.test(body.deviceId) ? body.deviceId : "";
  const productId = Number.isInteger(body.productId) && body.productId > 0 ? body.productId : 0;

  const session = await readSession(secret, parseCookies(request.headers.get("cookie"))[SESSION_COOKIE]);
  const owner = await env.DB.prepare("SELECT id FROM users WHERE referral_code = ?").bind(code).first();
  if (!owner || session?.userId === owner.id) return json({ ok: true });

  const clickKey = await limitKey(secret, request, "click", `${code}|${deviceId || "ip"}`);
  const ipKey = await limitKey(secret, request, "click-ip");
  const inserted = await env.DB.prepare(
    `INSERT INTO referral_clicks (click_key, ip_key, owner_user_id)
     SELECT ?1, ?2, ?3
     WHERE NOT EXISTS (SELECT 1 FROM referral_clicks WHERE click_key = ?1 AND created_at > datetime('now', '-1 day'))
       AND (SELECT COUNT(*) FROM referral_clicks WHERE ip_key = ?2 AND created_at > datetime('now', '-1 day')) < ${CLICKS_PER_IP_DAY}`,
  )
    .bind(clickKey, ipKey, owner.id)
    .run();

  if (Number(inserted.meta?.changes) === 1) {
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET referral_clicks = referral_clicks + 1 WHERE id = ?").bind(owner.id),
      ...(productId ? [env.DB.prepare("UPDATE shares SET clicks = clicks + 1 WHERE user_id = ? AND product_id = ?").bind(owner.id, productId)] : []),
      env.DB.prepare("DELETE FROM referral_clicks WHERE created_at < datetime('now', '-2 days')"),
    ]);
  }
  return json({ ok: true });
});
