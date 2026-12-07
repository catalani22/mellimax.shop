import { ApiError } from "../../../_lib/auth.js";
import { isValidOrderId } from "../../../_lib/orders.js";
import { shipOrder } from "../../../_lib/admin.js";
import { handle, json, readJson } from "../../../_lib/http.js";

export const onRequestPost = handle(async ({ request, env, params }) => {
  if (!isValidOrderId(params.id)) throw new ApiError(404, "Pedido não encontrado.");
  return json({ order: await shipOrder(env.DB, Number(params.id), await readJson(request, 2048)) });
});
