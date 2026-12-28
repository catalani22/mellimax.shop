import { ApiError } from "../../../_lib/auth.js";
import { handle, json, readJson } from "../../../_lib/http.js";
import { reviewStatus } from "../../../_lib/reviews.js";

export const onRequestPost = handle(async ({ request, env, params }) => {
  const { status } = await readJson(request, 256);
  if (status !== "published" && status !== "hidden") throw new ApiError(400, "Situação inválida.");
  return json(await reviewStatus(env.DB, params.id, status));
});
