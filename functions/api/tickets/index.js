import { ApiError, isThrottled, limitKey, pruneAttempts, recordAttempt, requireUser } from "../_lib/auth.js";
import { handle, json, readJson, textField } from "../_lib/http.js";
import { notifyTicketCreated } from "../_lib/mail.js";

const WINDOW_MINUTES = 60;
const MAX_PER_WINDOW = 10;
const MAX_OPEN = 5;
const TICKET_COLUMNS = "t.id, t.order_id, t.subject, t.message, t.status, t.admin_reply, t.created_at, t.updated_at";
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const view = (row) => ({
  id: Number(row.id),
  orderId: row.order_id == null ? null : Number(row.order_id),
  subject: row.subject,
  message: row.message,
  status: row.status,
  adminReply: row.admin_reply ?? "",
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const onRequestGet = handle(async ({ request, env }) => {
  const user = await requireUser(env, request);
  const rows = (await env.DB.prepare(`SELECT ${TICKET_COLUMNS} FROM tickets t WHERE t.user_id = ? ORDER BY CASE t.status WHEN 'open' THEN 0 ELSE 1 END, t.id DESC LIMIT 50`).bind(user.id).all()).results ?? [];
  return json({ tickets: rows.map(view) });
});

export const onRequestPost = handle(async (context) => {
  const { request, env } = context;
  const user = await requireUser(env, request);
  const key = await limitKey(env.AUTH_SECRET, request, "ticket");
  if (await isThrottled(env.DB, key, WINDOW_MINUTES, MAX_PER_WINDOW)) throw new ApiError(429, "Muitos chamados em pouco tempo. Aguarde alguns minutos.");
  const body = await readJson(request, 8192);
  const subject = textField(body.subject, { min: 3, max: 120, label: "Informe um assunto de 3 a 120 caracteres." });
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length < 10 || message.length > 2000) throw new ApiError(400, "Descreva sua dúvida em 10 a 2.000 caracteres.");
  if (CONTROL.test(message)) throw new ApiError(400, "A mensagem tem caracteres que não podem ser enviados.");

  let orderId = null;
  if (body.orderId != null && body.orderId !== "") {
    if (!/^\d{1,9}$/.test(String(body.orderId))) throw new ApiError(400, "Pedido inválido.");
    const own = await env.DB.prepare("SELECT 1 AS own FROM orders WHERE id = ? AND user_id = ?").bind(Number(body.orderId), user.id).first();
    if (!own) throw new ApiError(404, "Pedido não encontrado.");
    orderId = Number(body.orderId);
  }

  const open = await env.DB.prepare("SELECT COUNT(*) AS total FROM tickets WHERE user_id = ? AND status = 'open'").bind(user.id).first();
  if (Number(open?.total) >= MAX_OPEN) throw new ApiError(409, `Você já tem ${MAX_OPEN} chamados abertos. Aguarde a resposta da nossa equipe ou envie tudo no mesmo chamado.`);

  await env.DB.batch([recordAttempt(env.DB, key), pruneAttempts(env.DB)]);
  const inserted = await env.DB.prepare("INSERT INTO tickets (order_id, user_id, subject, message) VALUES (?, ?, ?, ?)").bind(orderId, user.id, subject, message).run();
  const ticket = view(await env.DB.prepare(`SELECT ${TICKET_COLUMNS} FROM tickets t WHERE t.id = ?`).bind(Number(inserted.meta?.last_row_id)).first());
  await notifyTicketCreated(context, env, ticket.id);
  return json({ ticket }, 201);
});
