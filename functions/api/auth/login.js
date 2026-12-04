import {
  ApiError,
  LIMITS,
  clearAttempts,
  hashPassword,
  isThrottled,
  limitKey,
  loadUser,
  normalizeEmail,
  pruneAttempts,
  recordAttempt,
  requireEmail,
  requireSecret,
  verifyPassword,
} from "../_lib/auth.js";
import { authed, handle, readJson } from "../_lib/http.js";

export const onRequestPost = handle(async ({ request, env }) => {
  const secret = requireSecret(env);
  const body = await readJson(request);
  const email = normalizeEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const ipKey = await limitKey(secret, request, "login-ip");
  const emailKey = email ? await limitKey(secret, request, "login-email", email) : "";

  if (
    (await isThrottled(env.DB, ipKey, LIMITS.LOGIN_WINDOW_MINUTES, LIMITS.LOGIN_MAX_FAILURES)) ||
    (emailKey && (await isThrottled(env.DB, emailKey, LIMITS.LOGIN_WINDOW_MINUTES, LIMITS.LOGIN_MAX_FAILURES)))
  ) {
    throw new ApiError(429, "Muitas tentativas. Aguarde 15 minutos e tente novamente.");
  }

  const row = email ? await env.DB.prepare("SELECT id, password_hash FROM users WHERE email = ?").bind(email).first() : null;
  if (row && !row.password_hash) throw new ApiError(401, "Esta conta usa login pelo Google. Entre com o botão do Google.");

  const valid = row?.password_hash ? await verifyPassword(secret, password, row.password_hash) : (await hashPassword(secret, password), false);
  if (!valid) {
    const writes = [recordAttempt(env.DB, ipKey), ...(emailKey ? [recordAttempt(env.DB, emailKey)] : []), pruneAttempts(env.DB)];
    await env.DB.batch(writes);
    throw new ApiError(401, "E-mail ou senha incorretos.");
  }

  await clearAttempts(env.DB, emailKey).run();
  return authed(request, secret, await loadUser(env.DB, row.id));
});
