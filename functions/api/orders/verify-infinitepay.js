import { ApiError, requireUser } from "../_lib/auth.js";
import { handle, json, readJson } from "../_lib/http.js";
import { confirmFromProvider, identifier } from "../_lib/infinitepay.js";
import { findOrder, isValidOrderId, orderPayment } from "../_lib/orders.js";
import { ProviderError } from "../_lib/payments.js";

export const onRequestPost = handle(async ({ request, env }) => {
  const user = await requireUser(env, request);
  const body = await readJson(request, 2048);
  if (!isValidOrderId(body.orderId)) throw new ApiError(400, "Pedido inválido.");
  const orderId = Number(body.orderId);
  const { row } = await orderPayment(env.DB, user.id, orderId);
  if (row.payment_method !== "infinitepay") throw new ApiError(409, "Este pedido não foi iniciado com cartão ou Pix InfinitePay.");
  let paid = row.status === "paid";
  let checked = false;
  if (row.status === "awaiting_payment") {
    const transactionNsu = identifier(body.transactionNsu);
    const slug = identifier(body.slug);
    if (transactionNsu && slug) {
      try {
        paid = (await confirmFromProvider({ db: env.DB, env, orderId, transactionNsu, slug })).paid;
        checked = true;
      } catch (error) {
        if (!(error instanceof ProviderError)) throw error;
        throw new ApiError(502, "Não foi possível confirmar o pagamento agora. Aguarde alguns instantes e atualize esta página.");
      }
    }
  } else checked = true;
  return json({ order: await findOrder(env.DB, user.id, orderId), paid, checked });
});
