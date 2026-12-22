import { ApiError } from "../../../_lib/auth.js";
import { isValidOrderId } from "../../../_lib/orders.js";
import { shipOrder } from "../../../_lib/admin.js";
import { handle, json, readJson } from "../../../_lib/http.js";
import { notifyOrderShipped } from "../../../_lib/mail.js";

export const onRequestPost = handle(async (context) => {
  const { env, params, request } = context;
  if (!isValidOrderId(params.id)) throw new ApiError(404, "Pedido não encontrado.");
  const orderId = Number(params.id);
  const order = await shipOrder(env.DB, orderId, await readJson(request, 2048));
  await notifyOrderShipped(context, env, orderId, request);
  return json({ order });
});
