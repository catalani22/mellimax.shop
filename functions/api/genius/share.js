import { ApiError, isThrottled, limitKey, pruneAttempts, recordAttempt, requireSecret, requireUser } from "../_lib/auth.js";
import { RULES, couponView, nextLevel, recordShare, syncGenius } from "../_lib/genius.js";
import { handle, json, readJson } from "../_lib/http.js";

const SHARE_WINDOW_MINUTES = 10;
const SHARE_MAX_PER_WINDOW = 40;

export const onRequestPost = handle(async ({ request, env }) => {
  const user = await requireUser(env, request);
  const secret = requireSecret(env);
  const body = await readJson(request);
  const network = typeof body.network === "string" ? body.network.trim().toLowerCase() : "";
  const productId = body.productId;
  if (!Number.isInteger(productId) || productId <= 0) throw new ApiError(400, "Produto inválido.");

  const key = await limitKey(secret, request, "share", String(user.id));
  if (await isThrottled(env.DB, key, SHARE_WINDOW_MINUTES, SHARE_MAX_PER_WINDOW)) {
    throw new ApiError(429, "Muitas ações em pouco tempo. Aguarde alguns minutos e tente novamente.");
  }
  const counted = await recordShare(env.DB, user.id, productId, network);
  await env.DB.batch([recordAttempt(env.DB, key), pruneAttempts(env.DB)]);

  const { stats, level, active, issued } = await syncGenius(env.DB, user.id);
  return json({
    counted,
    level,
    shares: stats.shares,
    required: RULES.sharesRequired,
    coupon: active ? couponView(active) : null,
    newCoupon: issued ? couponView(issued) : null,
    next: nextLevel(level, stats),
  });
});
