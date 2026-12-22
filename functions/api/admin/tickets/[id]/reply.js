import { ApiError } from "../../../_lib/auth.js";
import { replyTicket } from "../../../_lib/admin.js";
import { handle, json, readJson } from "../../../_lib/http.js";
import { notifyTicketReply } from "../../../_lib/mail.js";

export const onRequestPost = handle(async (context) => {
  const { request, env, params } = context;
  const ticketId = String(params.id ?? "");
  if (!/^\d{1,9}$/.test(ticketId)) throw new ApiError(404, "Chamado não encontrado.");
  const payload = await readJson(request, 8192);
  const ticket = await replyTicket(env.DB, Number(ticketId), payload);
  if (typeof payload.reply === "string" && payload.reply.trim()) await notifyTicketReply(context, env, ticket.id);
  return json({ ticket });
});
