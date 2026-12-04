import { ApiError, requireSecret } from "../../_lib/auth.js";
import { finishGoogle, googleConfig, googleFailure, googleSuccess } from "../../_lib/google.js";

export const onRequestGet = async ({ request, env }) => {
  const config = googleConfig(env);
  let secret;
  try {
    secret = requireSecret(env);
  } catch {
    return googleFailure(request, "indisponivel");
  }
  if (!config) return googleFailure(request, "indisponivel");
  try {
    return await googleSuccess(secret, request, await finishGoogle(secret, request, config, env.DB));
  } catch (error) {
    const reason = error instanceof ApiError && error.status < 500 ? error.message : "falha";
    if (!(error instanceof ApiError)) console.error(error?.stack || error);
    return googleFailure(request, reason);
  }
};
