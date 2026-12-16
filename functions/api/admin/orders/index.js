import { ApiError } from "../../_lib/auth.js";
import { ORDER_STATUSES, listAdminOrders } from "../../_lib/admin.js";
import { handle, json } from "../../_lib/http.js";
import { PAYMENT_METHODS } from "../../_lib/payments.js";

export const onRequestGet = handle(async ({ request, env }) => {
  const params = new URL(request.url).searchParams;
  const status = params.get("status") ?? "";
  if (status && !ORDER_STATUSES.includes(status)) throw new ApiError(400, "Filtro de status inválido.");
  const method = params.get("method") ?? "";
  if (method && !PAYMENT_METHODS.includes(method)) throw new ApiError(400, "Filtro de forma de pagamento inválido.");
  return json({ orders: await listAdminOrders(env.DB, { status, method, query: params.get("q") ?? "" }) });
});
