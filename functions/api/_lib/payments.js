import { ApiError } from "./auth.js";
import { burnCoupon, syncGenius } from "./genius.js";

export const PAYMENT_METHODS = ["pix_cora", "infinitepay", "crypto_nowpayments"];
export const STORE_ORIGIN = "https://mellimax.shop";
export const MAX_PAYMENT_EVENTS = 30;
export const PAYMENT_STATUSES = new Set(["awaiting", "waiting", "confirming", "partially_paid", "sending", "paid", "failed", "expired", "refunded"]);
export const FINAL_STATUSES = new Set(["failed", "expired", "refunded"]);
const number = (value) => Number(value ?? 0);
const text = (value) => (typeof value === "string" ? value.trim() : "");

export class ProviderError extends Error {
  constructor(status, code) {
    super(code || "erro");
    this.providerStatus = status;
    this.code = code || "erro";
  }
}

export const configured = (value) => Boolean(text(value));

export const providerFetch = (env) => (typeof env?.PAYMENT_FETCH === "function" ? env.PAYMENT_FETCH : fetch);

export const paymentAvailability = (env) => ({
  pix_cora: configured(env?.CORA_PIX_KEY),
  infinitepay: configured(env?.INFINITEPAY_HANDLE),
  crypto_nowpayments: configured(env?.NOWPAYMENTS_API_KEY),
});

export const requestOrigin = (request) => {
  try {
    const url = new URL(request.url);
    const allowed = url.protocol === "https:" && (url.hostname === "mellimax.shop" || url.hostname.endsWith(".mellimax.shop") || url.hostname.endsWith(".pages.dev"));
    const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
    return allowed || local ? url.origin : STORE_ORIGIN;
  } catch {
    return STORE_ORIGIN;
  }
};

export const providerBase = (env, name, official) => {
  const override = text(env?.[name]);
  if (override && env?.ENVIRONMENT !== "production") {
    try {
      const url = new URL(override);
      if ((url.protocol === "http:" || url.protocol === "https:") && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return url.origin;
    } catch {
      return official;
    }
  }
  return official;
};

export const readProvider = async (response) => {
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { ok: response.ok, status: response.status, data: data && typeof data === "object" ? data : {} };
};

const parsePayload = (value) => {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

export function appendEvent(payloadText, event) {
  const payload = parsePayload(payloadText);
  const events = Array.isArray(payload.events) ? payload.events : [];
  const previous = events[events.length - 1];
  const same = (left, right) => (left ?? null) === (right ?? null);
  if (previous && previous.status === event.status && same(previous.providerId, event.providerId) && same(previous.paymentId, event.paymentId)) return { payload, appended: false };
  events.push(event);
  return { payload: { ...payload, events: events.slice(-MAX_PAYMENT_EVENTS) }, appended: true };
}

const safe = (step, label, orderId) => step.catch((error) => console.error(`pos-pagamento ${label} do pedido ${orderId}:`, error?.message ?? error));

export async function afterPayment(db, orderId) {
  const order = await db.prepare("SELECT user_id, coupon_code FROM orders WHERE id = ?").bind(orderId).first();
  if (!order) return;
  if (order.coupon_code) await safe(burnCoupon(db, order.coupon_code, order.user_id, orderId), "cupom", orderId);
  await safe(syncGenius(db, order.user_id), "genius", orderId);
  const user = await db.prepare("SELECT referred_by_user_id FROM users WHERE id = ?").bind(order.user_id).first();
  if (user?.referred_by_user_id) await safe(syncGenius(db, user.referred_by_user_id), "genius-indicacao", orderId);
}

export const eventStamp = () => new Date().toISOString().replace("T", " ").slice(0, 19);

export async function markOrderPaid(db, orderId, { providerId = null, event = {} } = {}) {
  const current = await db.prepare("SELECT payment_payload FROM orders WHERE id = ?").bind(orderId).first();
  if (!current) return false;
  const { payload } = appendEvent(current.payment_payload, { status: "paid", providerId: providerId ?? null, at: eventStamp(), ...event });
  const result = await db
    .prepare(
      "UPDATE orders SET status = 'paid', payment_status = 'paid', payment_provider_id = COALESCE(?, payment_provider_id), payment_payload = ?, paid_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status = 'awaiting_payment'",
    )
    .bind(providerId, JSON.stringify(payload), orderId)
    .run();
  if (number(result.meta?.changes) !== 1) return false;
  await afterPayment(db, orderId);
  return true;
}

export async function recordPaymentStatus(db, orderId, paymentStatus, event) {
  const current = await db.prepare("SELECT status, payment_status, payment_payload FROM orders WHERE id = ?").bind(orderId).first();
  if (!current) return null;
  if (!PAYMENT_STATUSES.has(paymentStatus)) return { status: current.status, paymentStatus: current.payment_status, changed: false };
  const settledPaid = current.status === "paid" || current.payment_status === "refunded";
  if (settledPaid && paymentStatus !== "refunded") return { status: current.status, paymentStatus: current.payment_status, changed: false };
  const settled = FINAL_STATUSES.has(current.payment_status) && !FINAL_STATUSES.has(paymentStatus);
  const next = current.status === "paid" ? "refunded" : settled ? current.payment_status : paymentStatus;
  const { payload } = appendEvent(current.payment_payload, { status: paymentStatus, at: eventStamp(), ...event });
  const refunded = next === "refunded" && current.payment_status !== "refunded";
  const status = next === "refunded" ? "cancelled" : current.status;
  await db.prepare("UPDATE orders SET status = ?, payment_status = ?, payment_payload = ?, updated_at = datetime('now') WHERE id = ?").bind(status, next, JSON.stringify(payload), orderId).run();
  return { status, paymentStatus: next, changed: true, refunded };
}

export const REFUNDABLE_STATUSES = new Set(["paid", "shipped", "delivered"]);

export async function refundOrder(db, orderId, event = { source: "manual" }) {
  const current = await db.prepare("SELECT status, payment_payload FROM orders WHERE id = ?").bind(orderId).first();
  if (!current || !REFUNDABLE_STATUSES.has(current.status)) return false;
  const { payload } = appendEvent(current.payment_payload, { status: "refunded", at: eventStamp(), ...event });
  const result = await db
    .prepare("UPDATE orders SET status = 'cancelled', payment_status = 'refunded', payment_payload = ?, updated_at = datetime('now') WHERE id = ? AND status IN ('paid', 'shipped', 'delivered')")
    .bind(JSON.stringify(payload), orderId)
    .run();
  return number(result.meta?.changes) === 1;
}

export async function deliverOrder(db, orderId) {
  const result = await db.prepare("UPDATE orders SET status = 'delivered', updated_at = datetime('now') WHERE id = ? AND status = 'shipped'").bind(orderId).run();
  return number(result.meta?.changes) === 1;
}

export async function confirmOrderPaid(db, orderId) {
  const current = await db.prepare("SELECT payment_payload FROM orders WHERE id = ?").bind(orderId).first();
  if (!current) return false;
  const { payload } = appendEvent(current.payment_payload, { status: "paid", source: "manual", at: eventStamp() });
  const result = await db
    .prepare("UPDATE orders SET status = 'paid', payment_status = 'paid', payment_payload = ?, paid_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status = 'awaiting_payment'")
    .bind(JSON.stringify(payload), orderId)
    .run();
  if (number(result.meta?.changes) !== 1) return false;
  await afterPayment(db, orderId);
  return true;
}

export const cancelPendingOrder = async (db, orderId) =>
  number(
    (
      await db
        .prepare("UPDATE orders SET status = 'cancelled', payment_status = CASE WHEN payment_status = 'paid' THEN payment_status ELSE 'cancelled' END, updated_at = datetime('now') WHERE id = ? AND status = 'awaiting_payment'")
        .bind(orderId)
        .run()
    ).meta?.changes,
  ) === 1;

export const requireMethod = (env, method, availability = paymentAvailability(env)) => {
  if (!PAYMENT_METHODS.includes(method)) throw new ApiError(400, "Forma de pagamento inválida.");
  if (!availability[method]) throw new ApiError(503, "Esta forma de pagamento está temporariamente indisponível. Escolha outra forma para concluir o pedido.");
  return method;
};
