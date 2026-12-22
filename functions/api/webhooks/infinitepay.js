import { isThrottled, limitKey, recordAttempt } from "../_lib/auth.js";
import { handleWebhook } from "../_lib/infinitepay.js";
import { json } from "../_lib/http.js";
import { notifyOrderPaid } from "../_lib/mail.js";

const WEBHOOK_WINDOW_MINUTES = 1;
const WEBHOOK_MAX_PER_WINDOW = 60;

export async function onRequestPost(context) {
  const { request, env } = context;
  try {
    const payload = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json({ ok: false, error: "Corpo inválido." }, 400);
    if (env.AUTH_SECRET && env.DB) {
      const key = await limitKey(env.AUTH_SECRET, request, "webhook-infinitepay");
      if (await isThrottled(env.DB, key, WEBHOOK_WINDOW_MINUTES, WEBHOOK_MAX_PER_WINDOW)) return json({ ok: false, error: "Muitas requisições." }, 429);
      await recordAttempt(env.DB, key).run();
    }
    const result = await handleWebhook({ db: env.DB, env, payload });
    if (result.body?.changed) await notifyOrderPaid(context, env, Number(payload.order_nsu), request);
    return json(result.body, result.status);
  } catch (error) {
    console.error(`webhook infinitepay: ${error?.message ?? error}`);
    return json({ ok: false, error: "Erro ao processar o aviso." }, 400);
  }
}
