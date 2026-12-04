import { requireSecret } from "../../_lib/auth.js";
import { ACCOUNT_PATH, googleConfig, googleFailure, startGoogle } from "../../_lib/google.js";

export const onRequestGet = async ({ request, env }) => {
  const config = googleConfig(env);
  const secret = typeof env.AUTH_SECRET === "string" ? env.AUTH_SECRET : "";
  if (!config || secret.length < 32) return googleFailure(request, "indisponivel");
  const params = new URL(request.url).searchParams;
  return startGoogle(secret, request, config, params.get("next"), params.get("ref"));
};
