import { ApiError, requireAddress, requireBirthDate, requireCpf, requirePhone } from "./auth.js";
import { createCheckoutLink } from "./infinitepay.js";
import { textField } from "./http.js";
import { validateCoupon } from "./genius.js";
import { createInvoice } from "./nowpayments.js";
import { cancelPendingOrder, confirmOrderPaid, PAYMENT_METHODS, paymentAvailability, ProviderError, providerFetch, requestOrigin, requireMethod } from "./payments.js";
import { buildPixBrCode, pixTxid } from "./pix.js";
import { isAttributionSource } from "../../../src/lib/attribution.js";
import { priceBreakdown } from "../../../src/lib/geniusRules.js";
import { variantPrice } from "../../../src/lib/variants.js";

export { cancelPendingOrder, confirmOrderPaid, PAYMENT_METHODS };

const MAX_ITEMS = 20;
const MAX_QTY = 10;
const ORDERS_PER_HOUR = 20;
const ORDER_COLUMNS = "id, status, payment_method, payment_status, payment_txid, payment_url, payment_payload, subtotal_brl, discount_genius_brl, discount_pix_brl, total_brl, coupon_code, attribution_source, created_at, paid_at, shipped_at, tracking_code, carrier";

const number = (value) => Number(value ?? 0);

export const isValidOrderId = (value) => /^\d{1,9}$/.test(String(value ?? ""));

const MAX_VARIANT_LABEL = 80;
const VARIANT_SKU = /^[A-Za-z0-9._#-]{1,40}$/;
export const cleanVariantLabel = (value) => (typeof value === "string" ? value.replace(/<[^>]*>/g, " ").replace(/[\u0000-\u001f<>"]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_VARIANT_LABEL) : "");
export const cleanVariantSku = (value) => (typeof value === "string" && VARIANT_SKU.test(value.trim()) ? value.trim() : "");

const parseVariants = (value) => {
  try {
    const parsed = JSON.parse(value || "null");
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
};

export function normalizeItems(input) {
  if (!Array.isArray(input) || !input.length) throw new ApiError(400, "Seu carrinho está vazio.");
  const merged = new Map();
  for (const entry of input.slice(0, 100)) {
    if (!entry || typeof entry !== "object" || !Number.isInteger(entry.productId) || entry.productId <= 0 || !Number.isInteger(entry.qty) || entry.qty <= 0) {
      throw new ApiError(400, "Carrinho inválido. Recarregue a página e tente novamente.");
    }
    const variantSku = cleanVariantSku(entry.variantSku);
    const variantLabel = cleanVariantLabel(entry.variantLabel);
    const key = JSON.stringify([entry.productId, variantSku, variantLabel]);
    merged.set(key, Math.min((merged.get(key) ?? 0) + entry.qty, MAX_QTY));
  }
  if (merged.size > MAX_ITEMS) throw new ApiError(400, `O pedido pode ter no máximo ${MAX_ITEMS} produtos diferentes.`);
  return [...merged].map(([key, qty]) => {
    const [productId, variantSku, variantLabel] = JSON.parse(key);
    return { productId, qty, variantSku, variantLabel };
  });
}

export async function priceItems(db, items) {
  const rows = await db
    .prepare(`SELECT id, sku, title, price_brl, supplier_url, active, variants_json FROM products WHERE id IN (${items.map(() => "?").join(", ")})`)
    .bind(...items.map((item) => item.productId))
    .all();
  const found = new Map((rows.results ?? []).map((row) => [number(row.id), row]));
  const unavailable = items.filter((item) => Number(found.get(item.productId)?.active) !== 1).map((item) => item.productId);
  if (unavailable.length) throw new ApiError(409, "Alguns produtos do carrinho não estão mais disponíveis.", undefined, { unavailable });
  return items.map(({ productId, qty, variantSku = "", variantLabel = "" }) => {
    const row = found.get(productId);
    const unitPriceCents = Math.round((variantPrice(parseVariants(row.variants_json), { sku: variantSku, label: variantLabel }) || number(row.price_brl)) * 100);
    return { productId, qty, sku: row.sku, title: row.title, supplierUrl: row.supplier_url ?? "", unitPriceCents, unitPrice: unitPriceCents / 100, variantSku, variantLabel };
  });
}

export function requireShipping(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ApiError(400, "Informe os dados de entrega.");
  const address = requireAddress(value);
  if (!address.cep) throw new ApiError(400, "Informe o endereço de entrega completo.");
  const birthDate = requireBirthDate(value.birthDate);
  if (!birthDate) throw new ApiError(400, "Informe sua data de nascimento.");
  const phone = requirePhone(value.phone);
  if (!phone) throw new ApiError(400, "Informe um telefone com DDD.");
  return {
    fullName: textField(value.fullName, { min: 3, max: 120, label: "Informe o nome completo de quem recebe." }),
    cpf: requireCpf(value.cpf),
    birthDate,
    phone,
    ...address,
    complement: address.complement || "Sem complemento",
  };
}

const itemView = (row) => {
  const qty = number(row.qty);
  const unitPrice = number(row.unit_price_brl);
  return { productId: number(row.product_id), sku: row.sku, title: row.title, qty, unitPrice, total: (Math.round(unitPrice * 100) * qty) / 100, variantLabel: row.variant_label ?? "", variantSku: row.variant_sku ?? "" };
};

const paymentView = (row) => {
  if (!row.payment_method) return null;
  let stored = {};
  try {
    stored = JSON.parse(row.payment_payload || "{}") ?? {};
  } catch {
    stored = {};
  }
  const awaiting = row.status === "awaiting_payment";
  return {
    method: row.payment_method,
    status: awaiting ? row.payment_status || "awaiting" : row.payment_status === "refunded" ? "refunded" : "paid",
    txid: row.payment_txid || null,
    brCode: row.payment_method === "pix_cora" && awaiting ? stored.brCode ?? null : null,
    url: awaiting && row.payment_method !== "pix_cora" && row.payment_url ? row.payment_url : null,
  };
};

export const orderView = (row, items, shipping = null, payment = undefined) => ({
  id: number(row.id),
  status: row.status,
  paymentMethod: row.payment_method,
  subtotal: number(row.subtotal_brl),
  couponDiscount: number(row.discount_genius_brl),
  paymentDiscount: number(row.discount_pix_brl),
  total: number(row.total_brl),
  couponCode: row.coupon_code,
  attributionSource: row.attribution_source ?? "",
  createdAt: row.created_at,
  paidAt: row.paid_at ?? null,
  trackingCode: row.tracking_code ?? "",
  carrier: row.carrier ?? "",
  shippedAt: row.shipped_at ?? null,
  items,
  shipping,
  ...(payment ? { payment } : {}),
});

const startPayment = async ({ db, env, request, method, orderId, lines, couponCents, total, customer }) => {
  if (method === "pix_cora") {
    const txid = pixTxid(orderId);
    const brCode = buildPixBrCode({ key: env.CORA_PIX_KEY, amount: total, txid });
    await db.prepare("UPDATE orders SET payment_txid = ?, payment_payload = ? WHERE id = ?").bind(txid, JSON.stringify({ provider: "cora", txid, brCode }), orderId).run();
    return { method, status: "awaiting", txid, brCode };
  }
  const origin = requestOrigin(request);
  const options = { fetchImpl: providerFetch(env) };
  const started = method === "infinitepay" ? await createCheckoutLink(env, { orderId, lines, discountCents: couponCents, customer, origin }, options) : await createInvoice(env, { orderId, amount: total, origin }, options);
  await db.prepare("UPDATE orders SET payment_url = ?, payment_provider_id = ?, payment_payload = ? WHERE id = ?").bind(started.url, started.providerId, JSON.stringify(started.payload), orderId).run();
  return { method, status: "awaiting", redirectUrl: started.url };
};

const discardOrder = async (db, orderId) => {
  await db.prepare("DELETE FROM order_items WHERE order_id = ?").bind(orderId).run();
  await db.prepare("DELETE FROM orders WHERE id = ?").bind(orderId).run();
};

export async function createOrder(db, user, payload, env = {}, request = null) {
  const items = normalizeItems(payload.items);
  const method = requireMethod(env, payload.paymentMethod);
  const shipping = requireShipping(payload.shipping);
  const recent = await db.prepare("SELECT COUNT(*) AS total FROM orders WHERE user_id = ? AND created_at > datetime('now', '-1 hour')").bind(user.id).first();
  if (number(recent?.total) >= ORDERS_PER_HOUR) throw new ApiError(429, "Muitos pedidos em pouco tempo. Aguarde alguns minutos e tente novamente.");

  const lines = await priceItems(db, items);
  const subtotalCents = lines.reduce((sum, line) => sum + line.unitPriceCents * line.qty, 0);
  const expected = payload.expectedSubtotal == null ? null : Number(payload.expectedSubtotal);
  if (expected != null && (!Number.isFinite(expected) || Math.round(expected * 100) !== subtotalCents)) {
    throw new ApiError(409, "O preço de um produto do carrinho mudou. Confira os novos valores e confirme o pedido.", undefined, {
      priceChanged: true,
      subtotal: subtotalCents / 100,
      items: lines.map(({ productId, unitPrice, variantSku, variantLabel }) => ({ productId, unitPrice, variantSku, variantLabel })),
    });
  }

  let coupon = null;
  const couponCode = typeof payload.couponCode === "string" ? payload.couponCode.trim() : "";
  if (couponCode) {
    coupon = await validateCoupon(db, user, { code: couponCode, cpf: user.cpf });
    if (!coupon.valid) throw new ApiError(422, coupon.reason);
    if (shipping.cpf !== String(user.cpf ?? "").replace(/\D/g, "")) throw new ApiError(422, "Para usar o cupom Genius, informe o CPF da sua conta no pedido.");
  }

  const totals = priceBreakdown(subtotalCents / 100, { couponPercent: coupon?.discountPercent ?? 0, method });
  const inserted = await db
    .prepare(
      "INSERT INTO orders (user_id, cpf, status, payment_method, payment_status, subtotal_brl, discount_genius_brl, coupon_code, discount_pix_brl, discount_brl, total_brl, shipping_address_json) VALUES (?, ?, 'awaiting_payment', ?, 'awaiting', ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(user.id, shipping.cpf, method, totals.subtotal, totals.coupon, coupon?.code ?? "", totals.payment, totals.payment, totals.total, JSON.stringify(shipping))
    .run();
  const orderId = number(inserted.meta?.last_row_id);
  const values = lines.flatMap((line) => [orderId, line.productId, line.sku, line.title, line.qty, line.unitPrice, line.supplierUrl, line.variantLabel, line.variantSku]);
  try {
    await db
      .prepare(`INSERT INTO order_items (order_id, product_id, sku, title, qty, unit_price_brl, supplier_url, variant_label, variant_sku) VALUES ${lines.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ")}`)
      .bind(...values)
      .run();
  } catch (error) {
    await discardOrder(db, orderId);
    throw error;
  }
  let payment;
  try {
    payment = await startPayment({
      db,
      env,
      request,
      method,
      orderId,
      lines: lines.map((line) => (line.variantLabel ? { ...line, title: `${line.title} (${line.variantLabel})`.slice(0, 170) } : line)),
      couponCents: Math.round(totals.coupon * 100),
      total: totals.total,
      customer: { name: shipping.fullName, email: user.email, phone: shipping.phone },
    });
  } catch (error) {
    await discardOrder(db, orderId);
    if (error instanceof ApiError) throw error;
    if (error instanceof ProviderError) {
      console.error(`inicio do pagamento ${method} do pedido ${orderId}: ${error.providerStatus} ${error.code}`);
      throw new ApiError(502, "Não foi possível iniciar esta forma de pagamento agora. Escolha outra forma ou tente novamente em alguns minutos.");
    }
    throw error;
  }
  return {
    orderId,
    status: "awaiting_payment",
    subtotal: totals.subtotal,
    couponDiscount: totals.coupon,
    paymentDiscount: totals.payment,
    total: totals.total,
    paymentMethod: method,
    payment,
  };
}

export async function findOrders(db, userId) {
  const orders = (await db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 50`).bind(userId).all()).results ?? [];
  if (!orders.length) return [];
  const items = (
    await db
      .prepare(`SELECT order_id, product_id, sku, title, qty, unit_price_brl, variant_label, variant_sku FROM order_items WHERE order_id IN (${orders.map(() => "?").join(", ")}) ORDER BY id`)
      .bind(...orders.map((row) => row.id))
      .all()
  ).results ?? [];
  const grouped = new Map();
  for (const row of items) {
    const list = grouped.get(number(row.order_id)) ?? [];
    list.push(itemView(row));
    grouped.set(number(row.order_id), list);
  }
  return orders.map((row) => orderView(row, grouped.get(number(row.id)) ?? []));
}

export async function findOrder(db, userId, orderId) {
  const row = await db.prepare(`SELECT ${ORDER_COLUMNS}, shipping_address_json FROM orders WHERE id = ? AND user_id = ?`).bind(orderId, userId).first();
  if (!row) throw new ApiError(404, "Pedido não encontrado.");
  const items = (await db.prepare("SELECT product_id, sku, title, qty, unit_price_brl, variant_label, variant_sku FROM order_items WHERE order_id = ? ORDER BY id").bind(orderId).all()).results ?? [];
  return orderView(row, items.map(itemView), JSON.parse(row.shipping_address_json || "{}"), paymentView(row));
}

export const orderPayment = async (db, userId, orderId) => {
  const row = await db.prepare(`SELECT ${ORDER_COLUMNS}, user_id FROM orders WHERE id = ?`).bind(orderId).first();
  if (!row || number(row.user_id) !== number(userId)) throw new ApiError(404, "Pedido não encontrado.");
  return { row, payment: paymentView(row) };
};

export async function setOrderSource(db, userId, orderId, source) {
  if (!isAttributionSource(source)) throw new ApiError(400, "Resposta inválida. Escolha uma das opções.");
  const value = source.trim();
  const own = () => db.prepare("SELECT attribution_source FROM orders WHERE id = ? AND user_id = ?").bind(orderId, userId).first();
  const current = await own();
  if (!current) throw new ApiError(404, "Pedido não encontrado.");
  if (!current.attribution_source) {
    await db.prepare("UPDATE orders SET attribution_source = ? WHERE id = ? AND user_id = ? AND attribution_source = ''").bind(value, orderId, userId).run();
  }
  return { id: number(orderId), attributionSource: (await own())?.attribution_source ?? "" };
}
