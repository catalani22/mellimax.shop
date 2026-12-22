import { afterUpdate } from "../../../_lib/admin.js";
import { ApiError } from "../../../_lib/auth.js";
import { handle, json } from "../../../_lib/http.js";
import { isValidOrderId } from "../../../_lib/orders.js";
import { deliverOrder } from "../../../_lib/payments.js";

export const onRequestPost = handle(async ({ env, params }) => {
  if (!isValidOrderId(params.id)) throw new ApiError(404, "Pedido não encontrado.");
  const orderId = Number(params.id);
  const updated = await deliverOrder(env.DB, orderId);
  const message = (status) =>
    status === "cancelled" ? "Pedido cancelado não pode ser marcado como entregue." : status === "delivered" ? "Este pedido já está marcado como entregue." : "Salve o envio com o código de rastreio antes de marcar a entrega.";
  return json({ order: await afterUpdate(env.DB, orderId, updated, "Este pedido ainda não foi pago.", message) });
});
