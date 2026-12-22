import { afterUpdate } from "../../../_lib/admin.js";
import { ApiError } from "../../../_lib/auth.js";
import { handle, json } from "../../../_lib/http.js";
import { notifyOrderCancelled } from "../../../_lib/mail.js";
import { cancelPendingOrder, isValidOrderId } from "../../../_lib/orders.js";

export const onRequestPost = handle(async (context) => {
  const { env, params, request } = context;
  if (!isValidOrderId(params.id)) throw new ApiError(404, "Pedido não encontrado.");
  const orderId = Number(params.id);
  const updated = await cancelPendingOrder(env.DB, orderId);
  const order = await afterUpdate(env.DB, orderId, updated, "Este pedido não está aguardando pagamento.", () => "Somente pedidos aguardando pagamento podem ser cancelados.");
  await notifyOrderCancelled(context, env, orderId, request);
  return json({ order });
});
