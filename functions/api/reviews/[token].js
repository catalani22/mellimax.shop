import { ApiError, isThrottled, limitKey, pruneAttempts, recordAttempt } from "../_lib/auth.js";
import { handle, json, readJson } from "../_lib/http.js";
import { MIN_FORM_SECONDS, REVIEW_LIMIT, findReviewRequest, orderProducts, reviewName, reviewsPaused, saveReviews, validateReview } from "../_lib/reviews.js";

const WINDOW_MINUTES = 10;
const MAX_PER_WINDOW = 6;
const MAX_FORM_MINUTES = 30;
const firstName = (value) => (String(value ?? "").trim().split(/\s+/)[0] ?? "");
const stampOf = (value) => Date.parse(`${String(value ?? "").replace(" ", "T")}Z`);
const active = (row, now) => row && row.sent_at && !row.used_at && stampOf(row.expires_at) > now.getTime() && Number.isInteger(Number(row.id));

export const onRequestGet = handle(async ({ env, params }) => {
  const row = await findReviewRequest(env.DB, env.AUTH_SECRET, params.token);
  if (!active(row, new Date())) throw new ApiError(404, "Este link de avaliação não existe mais. Se você comprou este produto, procure o e-mail de avaliação ou fale com a gente.");
  if (!row.opened_at) await env.DB.prepare("UPDATE review_requests SET opened_at = datetime('now') WHERE id = ? AND opened_at IS NULL").bind(row.id).run();
  const [items, user, fresh] = await Promise.all([
    orderProducts(env.DB, row.order_id),
    env.DB.prepare("SELECT name FROM users WHERE id = (SELECT user_id FROM orders WHERE id = ?)").bind(row.order_id).first(),
    env.DB.prepare("SELECT opened_at FROM review_requests WHERE id = ?").bind(row.id).first(),
  ]);
  return json(
    {
      review: {
        orderId: Number(row.order_id),
        expiresAt: row.expires_at,
        openedAt: fresh?.opened_at ?? row.opened_at,
        name: firstName(user?.name),
        items: items.map(({ productId, slug, title, image, qty, variantLabel, reviewed }) => ({ productId, slug, title, image, qty, variantLabel, reviewed })),
      },
    },
    200,
    { "Cache-Control": "no-store" },
  );
});

export const onRequestPost = handle(async ({ request, env, params }) => {
  const now = new Date();
  const key = await limitKey(env.AUTH_SECRET, request, "review");
  if (await isThrottled(env.DB, key, WINDOW_MINUTES, MAX_PER_WINDOW)) throw new ApiError(429, "Muitas tentativas em pouco tempo. Aguarde alguns minutos.");
  await env.DB.batch([recordAttempt(env.DB, key), pruneAttempts(env.DB)]);
  const row = await findReviewRequest(env.DB, env.AUTH_SECRET, params.token);
  if (!active(row, now)) throw new ApiError(404, "Este link de avaliação não existe mais.");
  const body = await readJson(request, 16384);
  if (typeof body.website === "string" && body.website.trim()) return json({ ok: true, status: "published" }, 201);

  const opened = stampOf(row.opened_at);
  if (!Number.isFinite(opened) || now.getTime() - opened < MIN_FORM_SECONDS * 1000 || now.getTime() - opened > MAX_FORM_MINUTES * 60000) {
    throw new ApiError(400, "Abra a página de avaliação e preencha com calma antes de enviar.");
  }
  const allowed = (await orderProducts(env.DB, row.order_id)).filter((item) => !item.reviewed);
  const list = Array.isArray(body.reviews) ? body.reviews : [];
  if (!list.length) throw new ApiError(400, "Escolha ao menos uma nota de 1 a 5 estrelas.");
  if (list.length > REVIEW_LIMIT) throw new ApiError(400, `Avalie no máximo ${REVIEW_LIMIT} produtos por vez.`);
  const seen = new Set();
  const reviews = [];
  for (const entry of list) {
    const review = validateReview(entry, allowed);
    if (seen.has(review.productId)) continue;
    seen.add(review.productId);
    reviews.push(review);
  }
  const order = await env.DB.prepare("SELECT o.user_id, u.name FROM orders o LEFT JOIN users u ON u.id = o.user_id WHERE o.id = ?").bind(row.order_id).first();
  const name = reviewName(body.name, firstName(order?.name));
  const status = await saveReviews(env.DB, row, { reviews, name, userId: order?.user_id ?? null, now, paused: await reviewsPaused(env.DB) });
  return json({ ok: true, status }, 201);
});
