import { ProviderError, markOrderPaid, providerBase, providerFetch, readProvider, STORE_ORIGIN } from "./payments.js";

const API = "https://api.checkout.infinitepay.io";
const WEBHOOK_URL = `${STORE_ORIGIN}/api/webhooks/infinitepay`;
const HOST = /(^|\.)infinitepay\.io$/i;
const URL_KEYS = ["url", "checkout_url", "payment_url", "link_url", "link", "short_url"];
const LINK_DAYS = 7;
const PIX_DISCOUNT = 5;

const safeCode = (value) => String(value ?? "").replace(/[^\w .:-]/g, "").slice(0, 90);
const number = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

export const identifier = (value) => (typeof value === "string" && /^[\w.-]{1,80}$/.test(value) ? value : "");

export function providerUrl(value) {
  try {
    const url = new URL(String(value ?? ""));
    return url.protocol === "https:" && HOST.test(url.hostname) ? url.toString() : "";
  } catch {
    return "";
  }
}

export function checkoutUrl(data, depth = 0) {
  for (const key of URL_KEYS) {
    const url = providerUrl(data?.[key]);
    if (url) return url;
  }
  if (depth < 2 && data?.data && typeof data.data === "object") return checkoutUrl(data.data, depth + 1);
  return "";
}

const label = (value) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 180);
export const infiniteHandle = (env) => String(env?.INFINITEPAY_HANDLE ?? "").trim().replace(/^\$+/, "");

export function checkoutItems(lines, discountCents = 0) {
  const subtotal = lines.reduce((sum, line) => sum + line.unitPriceCents * line.qty, 0);
  const total = subtotal - Math.max(0, Math.min(discountCents, subtotal - 1));
  if (total === subtotal) return lines.map((line) => ({ description: label(line.title), quantity: line.qty, price: line.unitPriceCents }));
  let shared = 0;
  const items = lines.map((line, index) => {
    const share = index === lines.length - 1 ? total - shared : Math.round((total * line.unitPriceCents * line.qty) / subtotal);
    shared += share;
    return { description: label(`${line.qty} ${line.qty === 1 ? "unidade" : "unidades"} de ${line.title}`), quantity: 1, price: share };
  });
  if (items.some((item) => !(item.price > 0))) return [{ description: `Pedido MeLLi Max Shop com ${lines.length} ${lines.length === 1 ? "item" : "itens"}`, quantity: 1, price: total }];
  return items;
}

const headers = (env) => {
  const apiKey = String(env?.INFINITEPAY_API_KEY ?? "").trim();
  return { "Content-Type": "application/json", ...(apiKey ? { "X-Api-Key": apiKey } : {}) };
};

const call = async (env, path, payload, fetchImpl) => {
  try {
    const response = await fetchImpl(`${providerBase(env, "INFINITEPAY_API_BASE", API)}${path}`, {
      method: "POST",
      headers: headers(env),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
    return await readProvider(response);
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError(0, "sem_resposta");
  }
};

export async function createCheckoutLink(env, { orderId, lines, discountCents, customer, origin }, { fetchImpl = fetch } = {}) {
  const body = {
    handle: infiniteHandle(env),
    order_nsu: String(orderId),
    items: checkoutItems(lines, discountCents),
    redirect_url: `${origin}/pedido/confirmacao?order=${orderId}`,
    webhook_url: WEBHOOK_URL,
    customer: { name: label(customer.name), email: String(customer.email ?? "").trim(), phone_number: `+55${String(customer.phone ?? "").replace(/\D/g, "")}` },
    options: {
      single_payment: true,
      require_delivery_address: false,
      payment_methods_enabled: ["credit_card", "pix"],
      discounts: { pix: PIX_DISCOUNT },
      valid_until: new Date(Date.now() + LINK_DAYS * 86400000).toISOString(),
    },
  };
  const { ok, status, data } = await call(env, "/links", body, fetchImpl);
  const url = checkoutUrl(data);
  if (!ok || !url) throw new ProviderError(status, safeCode(data.error ?? data.message ?? "resposta_invalida"));
  return {
    providerId: identifier(data.slug) || identifier(data.invoice_slug) || null,
    url,
    payload: { provider: "infinitepay", slug: identifier(data.slug) || identifier(data.invoice_slug) || null, url, amount: data.amount ?? null, keys: Object.keys(data).sort() },
  };
}

export async function checkPayment(env, { orderNsu, transactionNsu, slug }, { fetchImpl = fetch } = {}) {
  const base = { order_nsu: String(orderNsu), transaction_nsu: transactionNsu, slug };
  let result = await call(env, "/payment_check", { handle: infiniteHandle(env), ...base }, fetchImpl);
  if (result.status === 403) result = await call(env, "/payment_check", base, fetchImpl);
  const { ok, status, data } = result;
  if (!ok && status !== 404) throw new ProviderError(status, safeCode(data.error ?? data.message ?? "erro"));
  return {
    paid: data?.paid === true && data?.success !== false,
    amount: number(data?.amount),
    paidAmount: number(data?.paid_amount),
    installments: number(data?.installments),
    captureMethod: typeof data?.capture_method === "string" ? data.capture_method : "",
    transactionNsu: identifier(data?.transaction_nsu) || transactionNsu,
    slug: identifier(data?.slug) || slug,
  };
}

const applyPixDiscount = async (db, orderId, check) => {
  const order = await db.prepare("SELECT total_brl, discount_brl, discount_pix_brl FROM orders WHERE id = ?").bind(orderId).first();
  if (!order) return false;
  const expected = Math.round(number(order.total_brl) * 100);
  const paid = Math.round(check.paidAmount);
  if (paid <= 0 || paid >= expected || Math.abs(paid - Math.round((expected * (100 - PIX_DISCOUNT)) / 100)) > 1) return false;
  const difference = (expected - paid) / 100;
  const result = await db
    .prepare("UPDATE orders SET total_brl = ?, discount_brl = ROUND(discount_brl + ?, 2), discount_pix_brl = ROUND(discount_pix_brl + ?, 2), updated_at = datetime('now') WHERE id = ? AND status = 'paid'")
    .bind(paid / 100, difference, difference, orderId)
    .run();
  return Number(result.meta?.changes) === 1;
};

export async function confirmFromProvider({ db, env, orderId, transactionNsu, slug, fetchImpl = providerFetch(env) }) {
  const order = await db.prepare("SELECT status, payment_method FROM orders WHERE id = ?").bind(orderId).first();
  if (!order || order.payment_method !== "infinitepay") return { found: false };
  if (order.status !== "awaiting_payment") return { found: true, paid: order.status === "paid", changed: false };
  const check = await checkPayment(env, { orderNsu: orderId, transactionNsu, slug }, { fetchImpl });
  if (!check.paid) return { found: true, paid: false, changed: false };
  const changed = await markOrderPaid(db, orderId, {
    providerId: check.transactionNsu,
    event: { slug: check.slug, captureMethod: check.captureMethod, amount: check.amount, paidAmount: check.paidAmount, installments: check.installments },
  });
  if (changed && check.captureMethod === "pix") await applyPixDiscount(db, orderId, check);
  return { found: true, paid: true, changed };
}

export async function handleWebhook({ db, env, payload, fetchImpl = providerFetch(env) }) {
  const orderNsu = String(payload?.order_nsu ?? "");
  if (!/^\d{1,9}$/.test(orderNsu)) return { status: 400, body: { ok: false, error: "Pedido inválido." } };
  const transactionNsu = identifier(payload?.transaction_nsu);
  const slug = identifier(payload?.slug ?? payload?.invoice_slug);
  if (!transactionNsu || !slug) return { status: 400, body: { ok: false, error: "Pagamento inválido." } };
  const orderId = Number(orderNsu);
  const order = await db.prepare("SELECT status, payment_method FROM orders WHERE id = ?").bind(orderId).first();
  if (!order || order.payment_method !== "infinitepay") return { status: 200, body: { ok: false, reason: "pedido" } };
  if (order.status !== "awaiting_payment") return { status: 200, body: { ok: true, paid: order.status === "paid", changed: false } };
  const result = await confirmFromProvider({ db, env, orderId, transactionNsu, slug, fetchImpl });
  if (!result.paid) return { status: 400, body: { ok: false, reason: "nao_confirmado" } };
  return { status: 200, body: { ok: true, paid: true, changed: result.changed } };
}
