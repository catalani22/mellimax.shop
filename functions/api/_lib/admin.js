import { ApiError, createAdminSession, isLoopback, isThrottled, limitKey, parseCookies, readAdminSession, recordAttempt, secretMatches } from "./auth.js";
import { textField } from "./http.js";
import { PAYMENT_METHODS } from "./payments.js";
import { NO_ANSWER, attributionLabel } from "../../../src/lib/attribution.js";

export const ADMIN_COOKIE = "mx_admin";
export const ADMIN_SECONDS = 8 * 3600;
export const ORDER_STATUSES = ["awaiting_payment", "paid", "shipped", "delivered", "cancelled"];
const TOKEN_MIN_LENGTH = 32;
const LOGIN_WINDOW_MINUTES = 15;
const LOGIN_MAX_FAILURES = 5;
const BEARER_MAX_FAILURES = 30;
const LIST_LIMIT = 100;
const PAID_STATUSES = "('paid', 'shipped', 'delivered')";
const TRACKING_PATTERN = /^[A-Z0-9][A-Z0-9 -]{2,59}$/;
const THROTTLE_MESSAGE = "Muitas tentativas. Aguarde 15 minutos e tente novamente.";
const BRASILIA_OFFSET_MS = 3 * 3600 * 1000;
const ORDER_COLUMNS =
  "o.id, o.user_id, o.cpf, o.status, o.payment_method, o.payment_status, o.payment_txid, o.payment_url, o.payment_provider_id, o.subtotal_brl, o.discount_genius_brl, o.discount_pix_brl, o.total_brl, o.coupon_code, o.attribution_source, o.paid_at, o.shipped_at, o.tracking_code, o.carrier, o.created_at, o.updated_at, o.shipping_address_json, u.email AS user_email";
const SHIPPING_FIELDS = ["fullName", "cpf", "birthDate", "phone", "cep", "street", "number", "complement", "neighborhood", "city", "state"];

const number = (value) => Number(value ?? 0);
const round = (value) => Math.round(number(value) * 100) / 100;

export const adminToken = (env) => {
  const token = typeof env?.ADMIN_SECRET_TOKEN === "string" ? env.ADMIN_SECRET_TOKEN.trim() : "";
  return token.length >= TOKEN_MIN_LENGTH ? token : "";
};

export function requireAdminToken(env) {
  if (!adminToken(env) || typeof env?.AUTH_SECRET !== "string" || env.AUTH_SECRET.length < 32) throw new ApiError(503, "Painel indisponível no momento.");
}

const adminCookie = (request, value, maxAge) =>
  `${ADMIN_COOKIE}=${value}; Path=/api/admin; Max-Age=${maxAge}; SameSite=Strict; HttpOnly${isLoopback(request) ? "" : "; Secure"}`;

export const sessionCookie = (request, token) => adminCookie(request, token, ADMIN_SECONDS);
export const clearCookie = (request) => adminCookie(request, "", 0);

const throttled = (db, key, limit) => (db ? isThrottled(db, key, LOGIN_WINDOW_MINUTES, limit) : false);
const record = (db, key) => (db ? recordAttempt(db, key).run() : undefined);

const sessionActive = (db, jti) => db.prepare("SELECT 1 AS active FROM admin_sessions WHERE jti = ? AND revoked_at IS NULL AND expires_at > datetime('now')").bind(jti).first();
const revokeSession = (db, jti) => db.prepare("UPDATE admin_sessions SET revoked_at = datetime('now') WHERE jti = ? AND revoked_at IS NULL").bind(jti).run();
const pruneSessions = (db) => db.prepare("DELETE FROM admin_sessions WHERE expires_at <= datetime('now')").run();

export async function requireAdmin(env, request) {
  requireAdminToken(env);
  const bearer = /^Bearer\s+(\S{1,512})$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  if (bearer) {
    const key = await limitKey(env.AUTH_SECRET, request, "admin-bearer");
    if (await throttled(env.DB, key, BEARER_MAX_FAILURES)) throw new ApiError(429, THROTTLE_MESSAGE);
    if (await secretMatches(bearer.trim(), adminToken(env))) return "token";
    await record(env.DB, key);
    throw new ApiError(401, "Acesso restrito.", { "WWW-Authenticate": "Bearer" });
  }
  const current = parseCookies(request.headers.get("cookie"))[ADMIN_COOKIE];
  const session = current ? await readAdminSession(env.AUTH_SECRET, current) : null;
  if (!session || !env.DB || !(await sessionActive(env.DB, session.jti))) {
    throw new ApiError(401, "Acesso restrito.", current ? { "Set-Cookie": clearCookie(request) } : undefined);
  }
  return "cookie";
}

export async function adminLogin(env, request, payload) {
  requireAdminToken(env);
  const key = await limitKey(env.AUTH_SECRET, request, "admin-login");
  if (await throttled(env.DB, key, LOGIN_MAX_FAILURES)) throw new ApiError(429, THROTTLE_MESSAGE);
  const candidate = typeof payload?.token === "string" ? payload.token.trim() : "";
  if (!candidate || candidate.length > 512 || !(await secretMatches(candidate, adminToken(env)))) {
    await record(env.DB, key);
    throw new ApiError(401, "Chave de acesso incorreta.");
  }
  if (!env.DB) throw new ApiError(503, "Painel indisponível no momento.");
  await env.DB.prepare("DELETE FROM auth_attempts WHERE key = ? OR created_at < datetime('now', '-1 day')").bind(key).run();
  const token = await createAdminSession(env.AUTH_SECRET, ADMIN_SECONDS);
  const session = await readAdminSession(env.AUTH_SECRET, token);
  await pruneSessions(env.DB);
  await env.DB.prepare("INSERT INTO admin_sessions (jti, expires_at) VALUES (?, ?)").bind(session.jti, utcStamp(new Date(session.exp * 1000))).run();
  return { cookie: sessionCookie(request, token), jti: session.jti };
}

export async function adminLogout(env, request) {
  const current = parseCookies(request.headers.get("cookie"))[ADMIN_COOKIE];
  const session = current ? await readAdminSession(env.AUTH_SECRET, current) : null;
  if (session && env.DB) {
    await revokeSession(env.DB, session.jti);
    await pruneSessions(env.DB);
  }
  return clearCookie(request);
}

export function dayStart(now = new Date()) {
  const local = new Date(now.getTime() - BRASILIA_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + BRASILIA_OFFSET_MS);
}

export function monthStart(now = new Date()) {
  const local = new Date(now.getTime() - BRASILIA_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + BRASILIA_OFFSET_MS);
}

const utcStamp = (date) => date.toISOString().slice(0, 19).replace("T", " ");

async function revenueSince(db, from) {
  const row = await db
    .prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(total_brl), 0) AS revenue FROM orders WHERE status IN ${PAID_STATUSES} AND COALESCE(paid_at, created_at) >= ?`)
    .bind(utcStamp(from))
    .first();
  return { orders: number(row?.orders), revenue: number(row?.revenue) };
}

const attributionView = (rows) =>
  [...rows]
    .map((row) => ({ source: attributionLabel(row.source), orders: number(row.orders), revenue: round(row.revenue) }))
    .sort((left, right) => Number(left.source === NO_ANSWER) - Number(right.source === NO_ANSWER) || right.orders - left.orders || left.source.localeCompare(right.source));

export async function adminKpis(db, now = new Date()) {
  const [statusRows, today, month, tickets, methodRows, sourceRows] = await Promise.all([
    db.prepare("SELECT status, COUNT(*) AS total FROM orders GROUP BY status").all(),
    revenueSince(db, dayStart(now)),
    revenueSince(db, monthStart(now)),
    db.prepare("SELECT COUNT(*) AS total FROM tickets WHERE status = 'open'").first(),
    db.prepare("SELECT payment_method, COUNT(*) AS total FROM orders WHERE status = 'awaiting_payment' GROUP BY payment_method").all(),
    db.prepare(`SELECT attribution_source AS source, COUNT(*) AS orders, COALESCE(SUM(total_brl), 0) AS revenue FROM orders WHERE status IN ${PAID_STATUSES} GROUP BY attribution_source`).all(),
  ]);
  const byStatus = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]));
  for (const row of statusRows.results ?? []) {
    const status = row.status === "canceled" ? "cancelled" : String(row.status);
    byStatus[status] = number(byStatus[status]) + number(row.total);
  }
  const awaitingByMethod = Object.fromEntries(PAYMENT_METHODS.map((method) => [method, 0]));
  for (const row of methodRows.results ?? []) awaitingByMethod[row.payment_method] = number(awaitingByMethod[row.payment_method]) + number(row.total);
  return {
    revenueToday: round(today.revenue),
    ordersToday: today.orders,
    revenueMonth: round(month.revenue),
    ordersMonth: month.orders,
    averageTicket: month.orders ? round(month.revenue / month.orders) : 0,
    byStatus,
    awaitingByMethod,
    openTickets: number(tickets?.total),
    attribution: attributionView(sourceRows.results ?? []),
  };
}

const escapeLike = (value) => value.replace(/[\\%_]/g, "\\$&");

const customerView = (row) => {
  let stored = {};
  try {
    stored = JSON.parse(row.shipping_address_json || "{}") ?? {};
  } catch {
    stored = {};
  }
  const customer = { email: row.user_email ?? "" };
  for (const field of SHIPPING_FIELDS) customer[field] = typeof stored[field] === "string" ? stored[field] : "";
  return customer;
};

const orderView = (row, items) => ({
  id: number(row.id),
  status: row.status,
  paymentMethod: row.payment_method,
  paymentStatus: row.payment_status ?? "",
  paymentTxid: row.payment_txid ?? "",
  paymentUrl: row.payment_url ?? "",
  paymentProviderId: row.payment_provider_id ?? "",
  subtotal: number(row.subtotal_brl),
  couponDiscount: number(row.discount_genius_brl),
  paymentDiscount: number(row.discount_pix_brl),
  total: number(row.total_brl),
  couponCode: row.coupon_code,
  attributionSource: row.attribution_source ?? "",
  createdAt: row.created_at,
  paidAt: row.paid_at ?? null,
  shippedAt: row.shipped_at ?? null,
  trackingCode: row.tracking_code ?? "",
  carrier: row.carrier ?? "",
  customer: customerView(row),
  items,
});

async function loadItems(db, ids) {
  const grouped = new Map();
  if (!ids.length) return grouped;
  const rows = (
    await db
      .prepare(
        `SELECT i.order_id, i.product_id, i.sku, i.title, i.qty, i.unit_price_brl, i.supplier_url, i.variant_label, i.variant_sku, p.supplier_url AS product_supplier_url, p.origin_badge AS product_origin, json_extract(p.images_json, '$[0]') AS image
         FROM order_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.order_id IN (${ids.map(() => "?").join(", ")}) ORDER BY i.id`,
      )
      .bind(...ids)
      .all()
  ).results ?? [];
  for (const row of rows) {
    const unit = number(row.unit_price_brl);
    const qty = number(row.qty);
    const list = grouped.get(number(row.order_id)) ?? [];
    list.push({
      productId: number(row.product_id),
      sku: row.sku,
      title: row.title,
      qty,
      unitPrice: unit,
      variantLabel: row.variant_label ?? "",
      variantSku: row.variant_sku ?? "",
      total: (Math.round(unit * 100) * qty) / 100,
      supplierUrl: row.product_supplier_url || row.supplier_url || "",
      image: row.image ?? "",
      origin: row.product_origin ?? "",
    });
    grouped.set(number(row.order_id), list);
  }
  return grouped;
}

export async function listAdminOrders(db, { status = "", query = "", method = "", limit = LIST_LIMIT } = {}) {
  const where = [];
  const args = [];
  if (status) {
    where.push("o.status = ?");
    args.push(status);
  }
  if (method) {
    where.push("o.payment_method = ?");
    args.push(method);
  }
  const text = String(query ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 60);
  if (text) {
    const pattern = `%${escapeLike(text)}%`;
    const clauses = ["json_extract(o.shipping_address_json, '$.fullName') LIKE ? ESCAPE '\\'", "u.email LIKE ? ESCAPE '\\'", "u.name LIKE ? ESCAPE '\\'"];
    args.push(pattern, pattern, pattern);
    const digits = text.replace(/\D/g, "");
    if (digits.length >= 3) {
      clauses.push("o.cpf LIKE ? ESCAPE '\\'");
      args.push(`%${digits}%`);
    }
    if (/^\d{1,9}$/.test(text)) {
      clauses.push("o.id = ?");
      args.push(Number(text));
    }
    where.push(`(${clauses.join(" OR ")})`);
  }
  const rows = (
    await db
      .prepare(`SELECT ${ORDER_COLUMNS} FROM orders o LEFT JOIN users u ON u.id = o.user_id ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY o.id ${status === "paid" ? "ASC" : "DESC"} LIMIT ?`)
      .bind(...args, limit)
      .all()
  ).results ?? [];
  const items = await loadItems(db, rows.map((row) => number(row.id)));
  return rows.map((row) => orderView(row, items.get(number(row.id)) ?? []));
}

export async function findAdminOrder(db, orderId) {
  const row = await db.prepare(`SELECT ${ORDER_COLUMNS} FROM orders o LEFT JOIN users u ON u.id = o.user_id WHERE o.id = ?`).bind(orderId).first();
  return row ? orderView(row, (await loadItems(db, [orderId])).get(orderId) ?? []) : null;
}

export const afterUpdate = async (db, orderId, updated, pendingMessage, closedMessage) => {
  if (updated) return findAdminOrder(db, orderId);
  const row = await db.prepare("SELECT status FROM orders WHERE id = ?").bind(orderId).first();
  if (!row) throw new ApiError(404, "Pedido não encontrado.");
  throw new ApiError(409, row.status === "awaiting_payment" ? pendingMessage : closedMessage(row.status));
};

export async function shipOrder(db, orderId, payload) {
  const trackingCode = String(payload?.trackingCode ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
  if (!TRACKING_PATTERN.test(trackingCode)) throw new ApiError(400, "Informe um código de rastreio válido, com 3 a 60 letras e números.");
  const carrier = textField(payload?.carrier, { min: 2, max: 40, label: "Informe a transportadora." });
  const result = await db
    .prepare("UPDATE orders SET status = 'shipped', tracking_code = ?, carrier = ?, shipped_at = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status = 'paid'")
    .bind(trackingCode, carrier, orderId)
    .run();
  return afterUpdate(db, orderId, number(result.meta?.changes) === 1, "Confirme o pagamento antes de enviar o pedido.", (status) => (status === "cancelled" ? "Pedido cancelado não pode ser enviado." : "Este pedido já foi enviado."));
}

const TICKET_COLUMNS = "t.id, t.order_id, t.user_id, t.subject, t.message, t.status, t.admin_reply, t.created_at, t.updated_at, u.name AS user_name, u.email AS user_email";
const TICKET_FROM = "FROM tickets t LEFT JOIN users u ON u.id = t.user_id";

const ticketView = (row) => ({
  id: number(row.id),
  orderId: row.order_id == null ? null : number(row.order_id),
  userId: number(row.user_id),
  subject: row.subject,
  message: row.message,
  status: row.status,
  adminReply: row.admin_reply ?? "",
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  customer: { name: row.user_name ?? "", email: row.user_email ?? "" },
});

export async function listTickets(db, { status = "", limit = LIST_LIMIT } = {}) {
  const rows = (
    await db
      .prepare(`SELECT ${TICKET_COLUMNS} ${TICKET_FROM} ${status ? "WHERE t.status = ?" : ""} ORDER BY CASE t.status WHEN 'open' THEN 0 ELSE 1 END, t.id DESC LIMIT ?`)
      .bind(...(status ? [status] : []), limit)
      .all()
  ).results ?? [];
  return rows.map(ticketView);
}

export async function replyTicket(db, ticketId, payload) {
  const reply = typeof payload?.reply === "string" ? payload.reply.trim() : "";
  const close = payload?.close === true;
  if (!reply && !close) throw new ApiError(400, "Escreva a resposta ou marque para encerrar o chamado.");
  if (reply.length > 2000) throw new ApiError(400, "A resposta é longa demais (máximo de 2.000 caracteres).");
  const ticket = await db.prepare("SELECT status FROM tickets WHERE id = ?").bind(ticketId).first();
  if (!ticket) throw new ApiError(404, "Chamado não encontrado.");
  if (ticket.status !== "open") throw new ApiError(409, "Este chamado já foi encerrado.");
  await db
    .prepare("UPDATE tickets SET admin_reply = CASE WHEN ? = '' THEN admin_reply ELSE ? END, status = CASE WHEN ? THEN 'closed' ELSE status END, updated_at = datetime('now') WHERE id = ? AND status = 'open'")
    .bind(reply, reply, close ? 1 : 0, ticketId)
    .run();
  return ticketView(await db.prepare(`SELECT ${TICKET_COLUMNS} ${TICKET_FROM} WHERE t.id = ?`).bind(ticketId).first());
}
