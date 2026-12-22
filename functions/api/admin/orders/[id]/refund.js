import { afterUpdate } from "../../../_lib/admin.js";
import { ApiError } from "../../../_lib/auth.js";
import { handle, json } from "../../../_lib/http.js";
import { notifyOrderRefunded } from "../../../_lib/mail.js";
import { isValidOrderId } from "../../../_lib/orders.js";
import { refundOrder } from "../../../_lib/payments.js";

export const onRequestPost = handle(async (context) => {
  const { env, params, request } = context;
  if (!isValidOrderId(params.id)) throw new ApiError(404, "Pedido não encontrado.");
  const orderId = Number(params.id);
  const updated = await refundOrder(env.DB, orderId);
  const message = (status) =>
    status === "cancelled" ? "Este pedido já foi cancelado ou estornado." : "Somente pedidos com pagamento confirmado podem ser estornados.";
  const order = await afterUpdate(env.DB, orderId, updated, "Este pedido ainda não foi pago: cancele o pedido em vez de estornar.", message);
  await notifyOrderRefunded(context, env, orderId, request);
  return json({ order });
});
