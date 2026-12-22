import { ApiError, isThrottled, limitKey, pruneAttempts, recordAttempt, requireUser } from "../../_lib/auth.js";
import { handle, json, readJson } from "../../_lib/http.js";
import { isValidOrderId, setOrderSource } from "../../_lib/orders.js";

const WINDOW_MINUTES = 15;
const MAX_PER_WINDOW = 40;

export const onRequestPost = handle(async (context) => {
  const { request, env, params } = context;
  const user = await requireUser(env, request);
  if (!isValidOrderId(params.id)) throw new ApiError(404, "Pedido não encontrado.");
  const key = await limitKey(env.AUTH_SECRET, request, "order-source");
  if (await isThrottled(env.DB, key, WINDOW_MINUTES, MAX_PER_WINDOW)) throw new ApiError(429, "Muitas respostas em pouco tempo. Aguarde alguns minutos.");
  await env.DB.batch([recordAttempt(env.DB, key), pruneAttempts(env.DB)]);
  const body = await readJson(request, 512);
  return json({ order: await setOrderSource(env.DB, user.id, Number(params.id), body.source) });
});
