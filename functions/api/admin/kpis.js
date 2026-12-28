import { adminKpis } from "../_lib/admin.js";
import { handle, json } from "../_lib/http.js";
import { sweepReviewRequests } from "../_lib/reviews.js";

export const onRequestGet = handle(async (context) => {
  const { env } = context;
  if (typeof context.waitUntil === "function" && env?.DB) {
    context.waitUntil(sweepReviewRequests(context, env).catch((error) => console.error(`avaliações: varredura falhou: ${error?.message ?? error}`)));
  }
  return json({ kpis: await adminKpis(env.DB) });
});
