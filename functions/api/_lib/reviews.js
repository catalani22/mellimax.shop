import { ApiError, b64url, reviewToken, timingSafeEqual } from "./auth.js";
import { dispatchMail, loadMailOrder, mailConfigured, reviewRequestEmail } from "./mail.js";
import { requestOrigin } from "./payments.js";
import { BANNED } from "../../../src/lib/blogEngine.js";
import { STORE } from "../../../src/lib/store.js";

export const DELIVERY_DAYS = Object.freeze({ BR: 10, CN: 26 });
export const REVIEW_TOKEN_DAYS = 30;
export const REVIEW_LIMIT = 20;
const SWEEP_INTERVAL_MS = 6 * 3600 * 1000;
const SWEEP_BATCH = 20;
export const MIN_FORM_SECONDS = 2;
const COMMENT_MAX = 1000;
const NAME_MAX = 40;
const TOKEN_PARTS = /^[A-Za-z0-9_-]+$/;
const SPAM = {
  link: /\b(?:https?:\/\/|www\.)|\b[a-z0-9-]+\.(?:com|br|net|org|io|app|shop)\b/i,
  email: /[\w.+-]+@[\w-]+(\.[\w-]+)+/,
  phone: /(?:\d[ -]?){7,}\d/,
  repeat: /(.)\1{6,}/i,
  emoji: /\p{Extended_Pictographic}/gu,
};
const encode = (value) => new TextEncoder().encode(value);
const number = (value) => Number(value ?? 0);
const round1 = (value) => Math.round(number(value) * 10) / 10;

export const stampAt = (date) => date.toISOString().slice(0, 19).replace("T", " ");

const setting = async (db, key) => {
  const row = await db.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first();
  return row ? String(row.value ?? "") : "";
};
const setSetting = (db, key, value) =>
  db
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')")
    .bind(key, String(value))
    .run();

export const reviewsPaused = async (db) => (await setting(db, "reviews_paused")) === "1";
export const setReviewsPaused = (db, paused) => setSetting(db, "reviews_paused", paused ? "1" : "0");

export async function parseReviewToken(secret, token) {
  const text = String(token ?? "");
  const dot = text.indexOf(".");
  if (dot <= 0 || text.indexOf(".", dot + 1) >= 0) return { nonce: "", signature: "" };
  const nonce = text.slice(0, dot);
  const signature = text.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]{10,24}$/.test(nonce) || !/^[A-Za-z0-9_-]{30,60}$/.test(signature) || !TOKEN_PARTS.test(nonce) || !TOKEN_PARTS.test(signature)) return { nonce: "", signature: "" };
  return { nonce, signature };
}

export async function findReviewRequest(db, secret, token) {
  const { nonce, signature } = await parseReviewToken(secret, token);
  if (!nonce) return null;
  const row = await db.prepare("SELECT * FROM review_requests WHERE nonce = ?").bind(nonce).first();
  if (!row) return null;
  const expected = await reviewToken(secret, Number(row.order_id), row.nonce);
  return timingSafeEqual(encode(expected), encode(signature)) ? row : null;
}

export async function reviewLinkOf(db, secret, orderId, now = new Date()) {
  const row = await db.prepare("SELECT nonce, sent_at, used_at, expires_at FROM review_requests WHERE order_id = ?").bind(orderId).first();
  if (!row?.sent_at || row.used_at || !(Date.parse(`${row.expires_at.replace(" ", "T")}Z`) > now.getTime())) return null;
  return { url: `/avaliar/${row.nonce}.${await reviewToken(secret, Number(orderId), row.nonce)}`, expiresAt: row.expires_at };
}

const DELAY_DAYS_SQL = `(SELECT COALESCE(MAX(CASE WHEN COALESCE(p.origin_badge, 'CN') = 'BR' THEN ${DELIVERY_DAYS.BR} ELSE ${DELIVERY_DAYS.CN} END), ${DELIVERY_DAYS.CN}) FROM order_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.order_id = o.id)`;
export const reviewDueSql = (now = new Date()) => `datetime(o.shipped_at, '+' || ${DELAY_DAYS_SQL} || ' days') <= '${stampAt(now)}'`;

export async function sendReviewRequest(context, env, orderId, request = null, { now = new Date(), force = false } = {}) {
  if (!env?.DB || !mailConfigured(env)) return { skipped: "sem_email" };
  if (!force && (await reviewsPaused(env.DB))) return { skipped: "pausado" };
  const order = await loadMailOrder(env.DB, orderId);
  if (!order || !["shipped", "delivered"].includes(order.status)) return { skipped: "fora_de_entrega" };
  const existing = await env.DB.prepare("SELECT sent_at FROM review_requests WHERE order_id = ?").bind(orderId).first();
  if (existing?.sent_at) return { skipped: "ja_enviado" };
  const nonce = existing?.nonce ?? b64url(crypto.getRandomValues(new Uint8Array(12)));
  const expires = stampAt(new Date(now.getTime() + REVIEW_TOKEN_DAYS * 86400000));
  if (existing) await env.DB.prepare("UPDATE review_requests SET expires_at = ?, sent_at = datetime('now') WHERE order_id = ?").bind(expires, orderId).run();
  else await env.DB.prepare("INSERT INTO review_requests (order_id, nonce, sent_at, expires_at) VALUES (?, ?, datetime('now'), ?)").bind(orderId, nonce, expires).run();
  const token = `${nonce}.${await reviewToken(env.AUTH_SECRET, Number(orderId), nonce)}`;
  const origin = request ? requestOrigin(request) : STORE.url;
  const result = await dispatchMail(context, env, { ...reviewRequestEmail({ to: order.customerEmail, order, origin, token }), idempotencyKey: `avaliacao-${orderId}` });
  return { sent: true, queued: result?.queued === true };
}

export async function sweepReviewRequests(context, env, { now = new Date() } = {}) {
  if (!env?.DB || !mailConfigured(env)) return { skipped: "sem_email" };
  if (await reviewsPaused(env.DB)) return { skipped: "pausado" };
  const last = Date.parse(await setting(env.DB, "review_sweep_at"));
  if (Number.isFinite(last) && now.getTime() - last < SWEEP_INTERVAL_MS) return { skipped: "recente" };
  await setSetting(env.DB, "review_sweep_at", now.toISOString());
  const { results } = await env.DB
    .prepare(`SELECT o.id FROM orders o WHERE o.status = 'shipped' AND o.shipped_at IS NOT NULL AND ${reviewDueSql(now)} AND NOT EXISTS (SELECT 1 FROM review_requests r WHERE r.order_id = o.id) ORDER BY o.shipped_at LIMIT ?`)
    .bind(SWEEP_BATCH)
    .all();
  let sent = 0;
  for (const row of Array.isArray(results) ? results : []) if ((await sendReviewRequest(context, env, Number(row.id), null, { now })).sent) sent++;
  return { sent, checked: results?.length ?? 0 };
}

const cleanComment = (value) =>
  String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

export function spamProblem(comment) {
  if (SPAM.email.test(comment)) return "O comentário não pode ter e-mail.";
  if (SPAM.link.test(comment)) return "O comentário não pode ter links.";
  if (SPAM.phone.test(comment)) return "O comentário não pode ter telefone.";
  if (SPAM.repeat.test(comment)) return "O comentário tem texto repetido.";
  const letters = comment.match(/\p{L}/gu) ?? [];
  if (letters.length >= 20 && letters.filter((letter) => letter === letter.toUpperCase() && letter !== letter.toLowerCase()).length / letters.length > 0.7) return "Evite escrever o comentário todo em caixa alta.";
  if ((comment.match(SPAM.emoji) ?? []).length >= 5) return "O comentário tem emojis demais.";
  const counts = new Map();
  for (const word of comment.toLowerCase().match(/\p{L}{5,}/gu) ?? []) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
    if (counts.get(word) >= 8) return "O comentário repete a mesma palavra muitas vezes.";
  }
  const banned = BANNED.exec(comment.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
  if (banned) return "O comentário tem um termo que não aceitamos.";
  return "";
}

export function validateReview(entry, allowed) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new ApiError(400, "Avaliação inválida.");
  const product = allowed.find((item) => item.productId === Number(entry.productId));
  if (!product) throw new ApiError(400, "Este produto não está no pedido.");
  const rating = entry.rating;
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) throw new ApiError(400, "Escolha de 1 a 5 estrelas.");
  const comment = cleanComment(entry.comment);
  if (comment.length > COMMENT_MAX) throw new ApiError(400, `O comentário pode ter até ${COMMENT_MAX} caracteres.`);
  if (comment && comment.split(/\s+/).filter(Boolean).length < 2) throw new ApiError(400, "Escreva um comentário com pelo menos duas palavras ou deixe em branco.");
  const problem = comment ? spamProblem(comment) : "";
  if (problem) throw new ApiError(400, problem);
  return { productId: product.productId, rating, comment };
}

export function reviewName(value, fallback = "") {
  const name = String(value ?? "")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
  if (/[\d@/\\<>]/.test(name) || SPAM.link.test(name)) throw new ApiError(400, "Informe só o seu nome, sem números nem links.");
  if (name && name.split(/\s+/).length > 4) throw new ApiError(400, "Informe só o primeiro nome ou nome e sobrenome.");
  return name || fallback;
}

export async function orderProducts(db, orderId) {
  const { results } = await db
    .prepare(
      "SELECT i.product_id, i.title, i.qty, i.variant_label, json_extract(p.images_json, '$[0]') AS image, p.slug, (SELECT status FROM reviews r WHERE r.order_id = i.order_id AND r.product_id = i.product_id) AS review_status FROM order_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.order_id = ? ORDER BY i.id",
    )
    .bind(orderId)
    .all();
  const grouped = new Map();
  for (const row of Array.isArray(results) ? results : []) {
    const productId = number(row.product_id);
    if (!productId) continue;
    const current = grouped.get(productId) ?? { productId, qty: 0, title: row.title ?? "", variantLabel: row.variant_label ?? "", image: /^https?:\/\//.test(String(row.image ?? "")) ? row.image : "", slug: row.slug ?? "", reviewed: Boolean(row.review_status) };
    current.qty += number(row.qty);
    grouped.set(productId, current);
  }
  return [...grouped.values()];
}

export async function saveReviews(db, request, { reviews, name, userId, now = new Date(), paused = false }) {
  const status = paused ? "hidden" : "published";
  const stamp = stampAt(now);
  await db.batch([
    ...reviews.map((review) =>
      db
        .prepare("INSERT INTO reviews (order_id, user_id, product_id, rating, name, comment, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(order_id, product_id) DO NOTHING")
        .bind(request.order_id, userId, review.productId, review.rating, name, review.comment, status, stamp, stamp),
    ),
    db.prepare("UPDATE review_requests SET used_at = ? WHERE id = ?").bind(stamp, request.id),
  ]);
  return status;
}

const publicView = (row) => ({ id: number(row.id), rating: number(row.rating), name: row.name ?? "", comment: row.comment ?? "", date: String(row.created_at ?? "").slice(0, 10) });

export async function reviewsOf(db, productId) {
  if (!/^\d{1,9}$/.test(String(productId ?? ""))) return { summary: { count: 0, average: 0, distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } }, reviews: [] };
  const [summary, rows] = await Promise.all([
    db
      .prepare("SELECT COUNT(*) AS total, COALESCE(AVG(rating), 0) AS average, COALESCE(SUM(rating = 5), 0) AS five, COALESCE(SUM(rating = 4), 0) AS four, COALESCE(SUM(rating = 3), 0) AS three, COALESCE(SUM(rating = 2), 0) AS two, COALESCE(SUM(rating = 1), 0) AS one FROM reviews WHERE product_id = ? AND status = 'published'")
      .bind(Number(productId))
      .first(),
    db.prepare("SELECT id, rating, name, comment, created_at FROM reviews WHERE product_id = ? AND status = 'published' ORDER BY id DESC LIMIT 100").bind(Number(productId)).all(),
  ]);
  const count = number(summary?.total);
  return {
    summary: {
      count,
      average: count ? round1(summary.average) : 0,
      distribution: { 5: number(summary?.five), 4: number(summary?.four), 3: number(summary?.three), 2: number(summary?.two), 1: number(summary?.one) },
    },
    reviews: (Array.isArray(rows?.results) ? rows.results : []).map(publicView),
  };
}

export async function adminReviews(db) {
  const [summary, paused, rows] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS total, COALESCE(AVG(rating), 0) AS average, COALESCE(SUM(status = 'published'), 0) AS published, COALESCE(SUM(status = 'hidden'), 0) AS hidden FROM reviews").first(),
    reviewsPaused(db),
    db
      .prepare(
        "SELECT r.id, r.order_id, r.product_id, r.rating, r.name, r.comment, r.status, r.created_at, r.updated_at, p.title AS product_title, p.slug AS product_slug, json_extract(p.images_json, '$[0]') AS image FROM reviews r LEFT JOIN products p ON p.id = r.product_id ORDER BY r.id DESC LIMIT 100",
      )
      .all(),
  ]);
  return {
    paused,
    stats: { total: number(summary?.total), average: number(summary?.total) ? round1(summary.average) : 0, published: number(summary?.published), hidden: number(summary?.hidden) },
    reviews: (Array.isArray(rows?.results) ? rows.results : []).map((row) => ({
      ...publicView(row),
      orderId: number(row.order_id),
      productId: number(row.product_id),
      status: row.status,
      updatedAt: row.updated_at,
      productTitle: row.product_title ?? "",
      productSlug: row.product_slug ?? "",
      image: /^https?:\/\//.test(String(row.image ?? "")) ? row.image : "",
    })),
  };
}

export async function reviewStatus(db, reviewId, status) {
  if (!/^\d{1,9}$/.test(String(reviewId ?? ""))) throw new ApiError(404, "Avaliação não encontrada.");
  const result = await db.prepare("UPDATE reviews SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, Number(reviewId)).run();
  if (number(result.meta?.changes) !== 1) throw new ApiError(404, "Avaliação não encontrada.");
  return adminReviews(db);
}
