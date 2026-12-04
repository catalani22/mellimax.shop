import {
  ApiError,
  LIMITS,
  hashPassword,
  isThrottled,
  limitKey,
  loadUser,
  pruneAttempts,
  recordAttempt,
  requireCpf,
  requireEmail,
  requirePassword,
  requireSecret,
  uniqueReferralCode,
} from "../_lib/auth.js";
import { attachReferrer } from "../_lib/genius.js";
import { authed, handle, readJson, textField } from "../_lib/http.js";

export const onRequestPost = handle(async ({ request, env }) => {
  const secret = requireSecret(env);
  const body = await readJson(request);
  const name = textField(body.name, { min: 2, max: 120, label: "Informe seu nome completo." });
  const email = requireEmail(body.email);
  const cpf = requireCpf(body.cpf);
  const password = requirePassword(body.password);

  const key = await limitKey(secret, request, "register");
  if (await isThrottled(env.DB, key, LIMITS.REGISTER_WINDOW_MINUTES, LIMITS.REGISTER_MAX_PER_WINDOW)) {
    throw new ApiError(429, "Muitas contas criadas em pouco tempo. Aguarde 1 hora e tente novamente.");
  }
  if (await env.DB.prepare("SELECT 1 AS taken FROM users WHERE email = ?").bind(email).first()) {
    throw new ApiError(409, "Este e-mail já tem conta. Faça login.");
  }
  if (await env.DB.prepare("SELECT 1 AS taken FROM users WHERE cpf = ?").bind(cpf).first()) {
    throw new ApiError(409, "Este CPF já tem conta. Faça login.");
  }

  const passwordHash = await hashPassword(secret, password);
  let result;
  try {
    result = await env.DB.prepare("INSERT INTO users (email, name, cpf, password_hash, referral_code) VALUES (?, ?, ?, ?, ?)")
      .bind(email, name, cpf, passwordHash, await uniqueReferralCode(env.DB))
      .run();
  } catch (error) {
    if (/UNIQUE constraint failed: users\.email/.test(error?.message ?? "")) throw new ApiError(409, "Este e-mail já tem conta. Faça login.");
    if (/UNIQUE constraint failed: users\.cpf/.test(error?.message ?? "")) throw new ApiError(409, "Este CPF já tem conta. Faça login.");
    throw error;
  }
  const userId = result.meta.last_row_id;
  if (body.ref) await attachReferrer(env.DB, userId, body.ref);
  await env.DB.batch([recordAttempt(env.DB, key), pruneAttempts(env.DB)]);

  return authed(request, secret, await loadUser(env.DB, userId), 201);
});
