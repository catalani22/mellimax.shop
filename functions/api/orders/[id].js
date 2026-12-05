import { ApiError, requireUser } from "../_lib/auth.js";
import { findOrder, isValidOrderId } from "../_lib/orders.js";
import { handle, json } from "../_lib/http.js";

export const onRequestGet = handle(async ({ request, env, params }) => {
  const user = await requireUser(env, request);
  if (!isValidOrderId(params.id)) throw new ApiError(404, "Pedido não encontrado.");
  return json({ order: await findOrder(env.DB, user.id, Number(params.id)) });
});
