import { json } from "../_lib/http.js";
import { notifyOrderPaid } from "../_lib/mail.js";
import { handleIpn } from "../_lib/nowpayments.js";

const MAX_BODY_BYTES = 32768;

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) return json({ ok: false, error: "Aviso grande demais." }, 413);
    const result = await handleIpn({ db: env.DB, env, rawBody, signature: request.headers.get("x-nowpayments-sig") });
    if (result.body?.changed) await notifyOrderPaid(context, env, Number(JSON.parse(rawBody).order_id), request);
    return json(result.body, result.status);
  } catch (error) {
    console.error(`webhook nowpayments: ${error?.message ?? error}`);
    return json({ ok: false, error: "Erro ao processar o aviso." }, 400);
  }
}
