export const SESSION_COOKIE = "mm_session";
const HINT_COOKIE = "mm_ui";
const SESSION_SECONDS = 30 * 86400;
const PBKDF2_ITERATIONS = 100000;
const MAX_ITERATIONS = 100000;
const LOGIN_WINDOW_MINUTES = 15;
const LOGIN_MAX_FAILURES = 10;
const REGISTER_WINDOW_MINUTES = 60;
const REGISTER_MAX_PER_WINDOW = 10;
const REFERRAL_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const USER_COLUMNS = "id, name, email, cpf, birth_date, phone, address_json, referral_code, genius_level, token_version, password_hash <> '' AS has_password";
const encode = (value) => new TextEncoder().encode(value);
const keyRing = new Map();

export class ApiError extends Error {
  constructor(status, message, headers, details) {
    super(message);
    this.status = status;
    this.headers = headers;
    this.details = details;
  }
}

export const b64url = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const fromB64url = (value) => {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

export const timingSafeEqual = (a, b) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
};

const deriveHmac = (master, info) =>
  crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: encode("mellimax-shop"), info: encode(info) },
    master,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign"],
  );

export async function getKeys(secret) {
  let keys = keyRing.get(secret);
  if (!keys) {
    const master = await crypto.subtle.importKey("raw", encode(secret), "HKDF", false, ["deriveKey"]);
    keys = {
      session: await deriveHmac(master, "session"),
      pepper: await deriveHmac(master, "password-pepper"),
      rate: await deriveHmac(master, "rate-limit"),
      adminSession: await deriveHmac(master, "admin-session"),
      review: await deriveHmac(master, "review-token"),
    };
    if (keyRing.size > 8) keyRing.clear();
    keyRing.set(secret, keys);
  }
  return keys;
}

const hmac = (key, data) => crypto.subtle.sign("HMAC", key, typeof data === "string" ? encode(data) : data);

export const requireSecret = (env) => {
  const secret = typeof env?.AUTH_SECRET === "string" ? env.AUTH_SECRET : "";
  if (secret.length < 32) throw new ApiError(500, "Login temporariamente indisponível. Tente novamente em instantes.");
  return secret;
};

const sessionToken = async (key, claims) => {
  const payload = `${b64url(encode(JSON.stringify({ alg: "HS256", typ: "JWT" })))}.${b64url(encode(JSON.stringify(claims)))}`;
  return `${payload}.${b64url(await hmac(key, payload))}`;
};

const signedClaims = async (key, token) => {
  if (typeof token !== "string" || token.length > 1024) return null;
  const [header, payload, signature] = token.split(".");
  if (!header || !payload || !signature) return null;
  try {
    const claims = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    const given = new Uint8Array(await hmac(key, `${header}.${payload}`));
    if (!claims || !Number.isInteger(claims.exp) || claims.exp <= Date.now() / 1000) return null;
    return timingSafeEqual(given, fromB64url(signature)) ? claims : null;
  } catch {
    return null;
  }
};

export async function createSession(secret, userId, tokenVersion) {
  const now = Math.floor(Date.now() / 1000);
  return sessionToken((await getKeys(secret)).session, { sub: userId, ver: tokenVersion, iat: now, exp: now + SESSION_SECONDS });
}

export async function readSession(secret, token) {
  const claims = await signedClaims((await getKeys(secret)).session, token);
  return claims && Number.isInteger(claims.sub) && Number.isInteger(claims.ver) ? { userId: claims.sub, tokenVersion: claims.ver } : null;
}

export async function createAdminSession(secret, seconds, jti = b64url(crypto.getRandomValues(new Uint8Array(16)))) {
  const now = Math.floor(Date.now() / 1000);
  return sessionToken((await getKeys(secret)).adminSession, { scope: "admin", jti, iat: now, exp: now + seconds });
}

export async function readAdminSession(secret, token) {
  const claims = await signedClaims((await getKeys(secret)).adminSession, token);
  return claims?.scope === "admin" && typeof claims.jti === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(claims.jti) ? { jti: claims.jti, exp: claims.exp } : null;
}

export async function secretMatches(candidate, expected) {
  const digest = (value) => crypto.subtle.digest("SHA-256", encode(String(value ?? "")));
  const [left, right] = await Promise.all([digest(candidate), digest(expected)]);
  return timingSafeEqual(new Uint8Array(left), new Uint8Array(right));
}

export const parseCookies = (header) => {
  const jar = {};
  for (const part of String(header ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0) jar[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return jar;
};

export const isLoopback = (request) => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(request.url).hostname);

export const cookie = (request, name, value, maxAge, extra = "") =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax${isLoopback(request) ? "" : "; Secure"}${extra}`;

export const sessionCookies = (request, token) => [
  cookie(request, SESSION_COOKIE, token, SESSION_SECONDS, "; HttpOnly"),
  cookie(request, HINT_COOKIE, "1", SESSION_SECONDS),
];

export const clearCookies = (request) => [
  cookie(request, SESSION_COOKIE, "", 0, "; HttpOnly"),
  cookie(request, HINT_COOKIE, "", 0),
];

export const publicUser = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  cpf: row.cpf ?? "",
  birth_date: row.birth_date ?? "",
  phone: row.phone ?? "",
  address: JSON.parse(row.address_json || "{}"),
  referral_code: row.referral_code,
  genius_level: row.genius_level,
  hasPassword: Boolean(row.has_password),
});

export const loadUser = (db, id) => db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).bind(id).first();

export async function reviewToken(secret, orderId, nonce) {
  const { review } = await getKeys(secret);
  return b64url(await hmac(review, `avaliacao:${orderId}:${nonce}`));
}

export async function requireUser(env, request) {
  const secret = requireSecret(env);
  const session = await readSession(secret, parseCookies(request.headers.get("cookie"))[SESSION_COOKIE]);
  const stale = { "Set-Cookie": clearCookies(request) };
  if (!session) throw new ApiError(401, "Faça login para continuar.", stale);
  const user = await loadUser(env.DB, session.userId);
  if (!user || user.token_version !== session.tokenVersion) throw new ApiError(401, "Sessão expirada. Faça login novamente.", stale);
  return user;
}

async function pbkdf2(material, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", material, "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256));
}

export async function hashPassword(secret, password, iterations = PBKDF2_ITERATIONS) {
  const { pepper } = await getKeys(secret);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(await hmac(pepper, encode(password)), salt, iterations);
  return `pbkdf2-sha256$${iterations}$${b64url(salt)}$${b64url(hash)}`;
}

export async function verifyPassword(secret, password, stored) {
  const [scheme, iterations, salt, hash] = String(stored ?? "").split("$");
  if (scheme !== "pbkdf2-sha256" || !salt || !hash) return false;
  const { pepper } = await getKeys(secret);
  const rounds = Math.min(Math.max(Number(iterations) || PBKDF2_ITERATIONS, 1000), MAX_ITERATIONS);
  const actual = await pbkdf2(await hmac(pepper, encode(password)), fromB64url(salt), rounds);
  return timingSafeEqual(actual, fromB64url(hash));
}

export const onlyDigits = (value) => String(value ?? "").replace(/\D/g, "");

export function isValidCpf(value) {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;
  const check = (length) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i);
    return (sum * 10) % 11 % 10;
  };
  return check(9) === Number(cpf[9]) && check(10) === Number(cpf[10]);
}

export const normalizeEmail = (value) => (typeof value === "string" ? value.trim().toLowerCase() : "");

export function requireEmail(value) {
  const email = normalizeEmail(value);
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) throw new ApiError(400, "Informe um e-mail válido.");
  return email;
}

export function requireCpf(value) {
  if (!isValidCpf(value)) throw new ApiError(400, "Informe um CPF válido.");
  return onlyDigits(value);
}

export function requirePassword(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 128) {
    throw new ApiError(400, "A senha precisa ter entre 8 e 128 caracteres.");
  }
  if (value.trim() !== value) throw new ApiError(400, "A senha não pode começar nem terminar com espaço.");
  return value;
}

export function requirePhone(value) {
  if (value == null || value === "") return "";
  const phone = onlyDigits(value);
  const mobile = phone.length === 11 && /^[1-9][1-9]9\d{8}$/.test(phone);
  const landline = phone.length === 10 && /^[1-9][1-9][2-5]\d{7}$/.test(phone);
  if (!mobile && !landline) throw new ApiError(400, "Informe um telefone válido com DDD.");
  return phone;
}

export function requireBirthDate(value) {
  if (value == null || value === "") return "";
  const date = String(value);
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || parsed > new Date() || date < "1900-01-01") {
    throw new ApiError(400, "Informe uma data de nascimento válida.");
  }
  return date;
}

export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

export function requireAddress(value) {
  if (value == null || value === "") return {};
  if (typeof value !== "object" || Array.isArray(value)) throw new ApiError(400, "Endereço inválido.");
  const field = (key) => (typeof value[key] === "string" ? value[key].trim().replace(/\s+/g, " ") : "");
  const address = {
    cep: onlyDigits(value.cep),
    street: field("street"),
    number: field("number"),
    complement: field("complement"),
    neighborhood: field("neighborhood"),
    city: field("city"),
    state: field("state").toUpperCase(),
  };
  if (!Object.values(address).some(Boolean)) return {};
  const need = (ok, message) => {
    if (!ok) throw new ApiError(400, message);
  };
  need(address.cep.length === 8, "Informe um CEP válido.");
  need(address.street.length >= 3 && address.street.length <= 200, "Informe a rua ou avenida.");
  need(address.number.length >= 1 && address.number.length <= 20, 'Informe o número. Se não houver, escreva "Sem número".');
  need(address.complement.length <= 120, "O complemento é longo demais.");
  need(address.neighborhood.length >= 2 && address.neighborhood.length <= 120, "Informe o bairro.");
  need(address.city.length >= 2 && address.city.length <= 120, "Informe a cidade.");
  need(UFS.includes(address.state), "Informe o estado (UF).");
  return address;
}

export async function limitKey(secret, request, scope, subject = "") {
  const { rate } = await getKeys(secret);
  const ip = request.headers.get("CF-Connecting-IP")?.trim() || "local";
  return `${scope}:${b64url(await hmac(rate, `${ip}|${subject}`))}`;
}

export async function subjectKey(secret, scope, subject = "") {
  const { rate } = await getKeys(secret);
  return `${scope}:${b64url(await hmac(rate, `${scope}|${subject}`))}`;
}

export async function isThrottled(db, key, windowMinutes, limit) {
  const row = await db
    .prepare("SELECT COUNT(*) AS total FROM auth_attempts WHERE key = ? AND created_at > datetime('now', ?)")
    .bind(key, `-${windowMinutes} minutes`)
    .first();
  return Number(row?.total ?? 0) >= limit;
}

export const recordAttempt = (db, key) => db.prepare("INSERT INTO auth_attempts (key) VALUES (?)").bind(key);
export const clearAttempts = (db, key) => db.prepare("DELETE FROM auth_attempts WHERE key = ?").bind(key);
export const pruneAttempts = (db) => db.prepare("DELETE FROM auth_attempts WHERE created_at < datetime('now', '-1 day')");

export function referralCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let code = "";
  for (const byte of bytes) code += REFERRAL_ALPHABET[byte % REFERRAL_ALPHABET.length];
  return code;
}

export async function uniqueReferralCode(db) {
  for (let i = 0; i < 5; i++) {
    const code = referralCode();
    if (!(await db.prepare("SELECT 1 AS taken FROM users WHERE referral_code = ?").bind(code).first())) return code;
  }
  throw new ApiError(500, "Não foi possível concluir. Tente novamente.");
}

export const LIMITS = { LOGIN_WINDOW_MINUTES, LOGIN_MAX_FAILURES, REGISTER_WINDOW_MINUTES, REGISTER_MAX_PER_WINDOW };
