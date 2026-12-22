import { ApiError, b64url, hashPassword, isThrottled, limitKey, loadUser, pruneAttempts, recordAttempt, requirePassword, subjectKey, verifyPassword } from "./auth.js";
import { RESET_MINUTES } from "./mail.js";

export const RESET_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const FORGOT_WINDOW_MINUTES = 15;
const FORGOT_MAX_PER_IP = 5;
const FORGOT_MAX_PER_EMAIL = 3;
const RESET_WINDOW_MINUTES = 15;
const RESET_MAX_PER_IP = 10;
const CHANGE_WINDOW_MINUTES = 15;
const CHANGE_MAX_FAILURES = 10;
const EXPIRED_MESSAGE = "Link inválido ou expirado. Peça um novo link para redefinir a senha.";
const BUSY_MESSAGE = "Muitas tentativas. Aguarde 15 minutos e tente novamente.";

const digest = async (value) => {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

const stamp = (date) => date.toISOString().slice(0, 19).replace("T", " ");

export async function requestPasswordReset(db, secret, request, email) {
  const ipKey = await limitKey(secret, request, "reset-ip");
  const emailKey = email ? await subjectKey(secret, "reset-email", email) : "";
  if ((await isThrottled(db, ipKey, FORGOT_WINDOW_MINUTES, FORGOT_MAX_PER_IP)) || (emailKey && (await isThrottled(db, emailKey, FORGOT_WINDOW_MINUTES, FORGOT_MAX_PER_EMAIL)))) {
    throw new ApiError(429, BUSY_MESSAGE);
  }
  const user = email ? await db.prepare("SELECT id, name FROM users WHERE email = ? AND password_hash <> ''").bind(email).first() : null;
  await db.batch([recordAttempt(db, ipKey), ...(emailKey ? [recordAttempt(db, emailKey)] : []), pruneAttempts(db)]);
  if (!user) return null;
  await db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL").bind(user.id).run();
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await db
    .prepare("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)")
    .bind(user.id, await digest(token), stamp(new Date(Date.now() + RESET_MINUTES * 60000)))
    .run();
  return { token, name: user.name ?? "" };
}

export async function resetPasswordWithToken(db, secret, request, { token, password }) {
  const ipKey = await limitKey(secret, request, "reset-token");
  if (await isThrottled(db, ipKey, RESET_WINDOW_MINUTES, RESET_MAX_PER_IP)) throw new ApiError(429, BUSY_MESSAGE);
  let user = null;
  if (RESET_TOKEN_PATTERN.test(String(token ?? ""))) {
    const reset = await db
      .prepare("SELECT id, user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now')")
      .bind(await digest(token))
      .first();
    if (reset) user = { id: Number(reset.user_id), resetId: Number(reset.id) };
  }
  if (!user) {
    await recordAttempt(db, ipKey).run();
    throw new ApiError(400, EXPIRED_MESSAGE);
  }
  const current = await db.prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first();
  if (!current?.password_hash) throw new ApiError(400, EXPIRED_MESSAGE);
  const newPassword = requirePassword(password);
  if (await verifyPassword(secret, newPassword, current.password_hash)) throw new ApiError(400, "Escolha uma senha diferente da atual.");
  await db.batch([
    db.prepare("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?").bind(await hashPassword(secret, newPassword), user.id),
    db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL").bind(user.id),
    db.prepare("DELETE FROM auth_attempts WHERE key = ?").bind(ipKey),
    pruneAttempts(db),
  ]);
  return loadUser(db, user.id);
}

export async function changePassword(db, secret, request, user, { currentPassword, newPassword }) {
  const key = await limitKey(secret, request, "password-change", String(user.id));
  if (await isThrottled(db, key, CHANGE_WINDOW_MINUTES, CHANGE_MAX_FAILURES)) throw new ApiError(429, BUSY_MESSAGE);
  const current = await db.prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first();
  if (!current?.password_hash) throw new ApiError(400, "Esta conta entra pelo Google e não tem senha para alterar.");
  if (typeof currentPassword !== "string" || !(await verifyPassword(secret, currentPassword, current.password_hash))) {
    await recordAttempt(db, key).run();
    throw new ApiError(400, "Senha atual incorreta.");
  }
  const password = requirePassword(newPassword);
  if (password === currentPassword) throw new ApiError(400, "A nova senha precisa ser diferente da atual.");
  await db.batch([
    db.prepare("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?").bind(await hashPassword(secret, password), user.id),
    db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL").bind(user.id),
    db.prepare("DELETE FROM auth_attempts WHERE key = ?").bind(key),
    pruneAttempts(db),
  ]);
  return loadUser(db, user.id);
}
