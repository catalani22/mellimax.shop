import { adminReviews, setReviewsPaused } from "../_lib/reviews.js";
import { ApiError } from "../_lib/auth.js";
import { handle, json, readJson } from "../_lib/http.js";

export const onRequestGet = handle(async ({ env }) => json(await adminReviews(env.DB)));

export const onRequestPost = handle(async ({ request, env }) => {
  const { paused } = await readJson(request, 256);
  if (typeof paused !== "boolean") throw new ApiError(400, "Informe se a coleta fica pausada ou ativa.");
  await setReviewsPaused(env.DB, paused);
  return json(await adminReviews(env.DB));
});
