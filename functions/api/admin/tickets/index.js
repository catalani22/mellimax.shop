import { ApiError } from "../../_lib/auth.js";
import { listTickets } from "../../_lib/admin.js";
import { handle, json } from "../../_lib/http.js";

export const onRequestGet = handle(async ({ request, env }) => {
  const status = new URL(request.url).searchParams.get("status") ?? "";
  if (status && !["open", "closed"].includes(status)) throw new ApiError(400, "Filtro de status inválido.");
  return json({ tickets: await listTickets(env.DB, { status }) });
});
