import { timingSafeEqual } from "./auth.js";
import { ProviderError, markOrderPaid, providerBase, readProvider, recordPaymentStatus, STORE_ORIGIN } from "./payments.js";

const API = "https://api.nowpayments.io/v1";
const IPN_URL = `${STORE_ORIGIN}/api/webhooks/nowpayments`;
const PAID_STATUSES = new Set(["finished", "confirmed"]);
const KNOWN_STATUSES = new Set(["waiting", "confirming", "partially_paid", "sending", "failed", "expired", "refunded"]);
const INVOICE_HOST = /(^|\.)nowpayments\.io$/i;
const encode = (value) => new TextEncoder().encode(value);
const hex = (buffer) => [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

export const sortKeys = (value) =>
  Array.isArray(value) ? value.map(sortKeys) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])])) : value;

export async function hmacSha512(message, secret) {
  const key = await crypto.subtle.importKey("raw", encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encode(message)));
}

export function signaturePayloads(rawBody) {
  let parsed;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
  const plain = JSON.stringify(sortKeys(parsed));
  const escaped = plain.replace(/[\u0080-\uffff]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`);
  return [...new Set([plain, escaped, escaped.replace(/\//g, "\\/")])];
}

export async function verifyIpnSignature(rawBody, signature, secret) {
  if (typeof signature !== "string" || !/^[0-9a-fA-F]{128}$/.test(signature)) return false;
  if (typeof secret !== "string" || secret.length < 8) return false;
  const given = signature.toLowerCase();
  for (const form of signaturePayloads(rawBody)) {
    if (timingSafeEqual(encode(await hmacSha512(form, secret)), encode(given))) return true;
  }
  return false;
}

const invoiceUrl = (data) => {
  try {
    const url = new URL(String(data?.invoice_url ?? ""));
    return url.protocol === "https:" && INVOICE_HOST.test(url.hostname) ? url.toString() : "";
  } catch {
    return "";
  }
};

const safeCode = (value) => String(value ?? "").replace(/[^\w .:-]/g, "").slice(0, 90);

export async function createInvoice(env, { orderId, amount, origin }, { fetchImpl = fetch } = {}) {
  const body = {
    price_amount: amount,
    price_currency: "brl",
    order_id: String(orderId),
    order_description: `Pedido ${orderId} - MeLLi Max Shop`,
    ipn_callback_url: IPN_URL,
    success_url: `${origin}/pedido/confirmacao?order=${orderId}&provider=nowpayments`,
    cancel_url: `${origin}/checkout?canceled=${orderId}`,
  };
  let response;
  try {
    response = await fetchImpl(`${providerBase(env, "NOWPAYMENTS_API_BASE", API)}/invoice`, {
      method: "POST",
      headers: { "x-api-key": String(env.NOWPAYMENTS_API_KEY).trim(), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new ProviderError(0, "sem_resposta");
  }
  const { ok, status, data } = await readProvider(response);
  const url = invoiceUrl(data);
  if (!ok || !url || data.id == null) throw new ProviderError(status, safeCode(data.code ?? data.message ?? "resposta_invalida"));
  return {
    providerId: String(data.id),
    url,
    payload: { provider: "nowpayments", invoice_id: String(data.id), invoice_url: url, price_amount: data.price_amount, price_currency: data.price_currency, created_at: data.created_at ?? null },
  };
}

export async function handleIpn({ db, env, rawBody, signature }) {
  if (!(await verifyIpnSignature(rawBody, signature, env?.NOWPAYMENTS_IPN_SECRET))) return { status: 401, body: { ok: false, error: "Assinatura inválida." } };
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { ok: false, error: "Corpo inválido." } };
  }
  if (!/^\d{1,9}$/.test(String(payload?.order_id ?? ""))) return { status: 400, body: { ok: false, error: "Pedido inválido." } };
  const orderId = Number(payload.order_id);
  const order = await db.prepare("SELECT status, payment_method FROM orders WHERE id = ?").bind(orderId).first();
  if (!order || order.payment_method !== "crypto_nowpayments") return { status: 200, body: { ok: false, reason: "pedido" } };
  const status = String(payload.payment_status ?? "");
  const event = { paymentId: payload.payment_id == null ? null : String(payload.payment_id), invoiceId: payload.invoice_id == null ? null : String(payload.invoice_id), paidAmount: payload.actually_paid ?? null, currency: payload.pay_currency ?? null };
  if (PAID_STATUSES.has(status)) {
    const changed = await markOrderPaid(db, orderId, { providerId: event.paymentId ?? event.invoiceId ?? "", event });
    return { status: 200, body: { ok: true, paid: true, changed } };
  }
  if (KNOWN_STATUSES.has(status)) {
    const result = await recordPaymentStatus(db, orderId, status, event);
    return { status: 200, body: { ok: true, paid: result?.status === "paid", paymentStatus: result?.paymentStatus ?? status, ...(result?.refunded ? { refunded: true } : {}) } };
  }
  return { status: 200, body: { ok: true, ignored: true } };
}
