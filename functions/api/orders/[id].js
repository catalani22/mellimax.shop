import { ApiError, requireUser } from "../_lib/auth.js";
import { handle, json } from "../_lib/http.js";
import { findOrder, isValidOrderId } from "../_lib/orders.js";
import { reviewLinkOf } from "../_lib/reviews.js";

export const onRequestGet = handle(async ({ request, env, params }) => {
  const user = await requireUser(env, request);
  if (!isValidOrderId(params.id)) throw new ApiError(404, "Pedido não encontrado.");
  const order = await findOrder(env.DB, user.id, Number(params.id));
  const review = order.status === "delivered" || order.status === "shipped" ? await reviewLinkOf(env.DB, env.AUTH_SECRET, order.id).catch(() => null) : null;
  return json({ order: review ? { ...order, review } : order });
});
