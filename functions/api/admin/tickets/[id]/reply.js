import { ApiError } from "../../../_lib/auth.js";
import { replyTicket } from "../../../_lib/admin.js";
import { handle, json, readJson } from "../../../_lib/http.js";

export const onRequestPost = handle(async ({ request, env, params }) => {
  const ticketId = String(params.id ?? "");
  if (!/^\d{1,9}$/.test(ticketId)) throw new ApiError(404, "Chamado não encontrado.");
  return json({ ticket: await replyTicket(env.DB, Number(ticketId), await readJson(request, 8192)) });
});
