import { afterUpdate } from "../../../_lib/admin.js";
import { ApiError } from "../../../_lib/auth.js";
import { handle, json } from "../../../_lib/http.js";
import { confirmOrderPaid, isValidOrderId } from "../../../_lib/orders.js";

export const onRequestPost = handle(async ({ env, params }) => {
  if (!isValidOrderId(params.id)) throw new ApiError(404, "Pedido não encontrado.");
  const orderId = Number(params.id);
  const updated = await confirmOrderPaid(env.DB, orderId);
  const message = (status) => (status === "cancelled" ? "Pedido cancelado não pode ter o pagamento confirmado." : "O pagamento deste pedido já foi confirmado.");
  return json({ order: await afterUpdate(env.DB, orderId, updated, "Este pedido não está aguardando pagamento.", message) });
});
