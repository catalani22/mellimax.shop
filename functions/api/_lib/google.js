import {
  ApiError,
  USER_COLUMNS,
  b64url,
  cookie,
  createSession,
  fromB64url,
  getKeys,
  normalizeEmail,
  parseCookies,
  publicUser,
  uniqueReferralCode,
  sessionCookies,
  timingSafeEqual,
} from "./auth.js";
import { attachReferrer, normalizeReferral } from "./genius.js";
import { textField, withHeaders } from "./http.js";

const OAUTH_COOKIE = "mm_oauth";
const OAUTH_SECONDS = 600;
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const encode = (value) => new TextEncoder().encode(value);
const decode = (value) => new TextDecoder().decode(value);
const hmac = (key, data) => crypto.subtle.sign("HMAC", key, encode(data));

export const ACCOUNT_PATH = "/minha-conta";

export const googleConfig = (env) =>
  env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
    : null;

export const safeNextPath = (value) => {
  const path = typeof value === "string" ? value : "";
  return path.startsWith("/") && !path.startsWith("//") && !/[\r\n\\]/.test(path) ? path.slice(0, 200) : ACCOUNT_PATH;
};

const callbackUrl = (request) => `${new URL(request.url).origin}/api/auth/google/callback`;

const oauthCookie = (request, value, maxAge) => cookie(request, OAUTH_COOKIE, value, maxAge, "; HttpOnly");

export async function startGoogle(secret, request, config, next, referral = "") {
  const { session } = await getKeys(secret);
  const state = b64url(crypto.getRandomValues(new Uint8Array(24)));
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", encode(verifier)));
  const ref = normalizeReferral(referral);
  const payload = b64url(encode(JSON.stringify({ state, verifier, next: safeNextPath(next), ...(ref ? { ref } : {}) })));
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: callbackUrl(request),
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return new Response(null, {
    status: 302,
    headers: withHeaders({ Location: url.toString(), "Set-Cookie": oauthCookie(request, `${payload}.${b64url(await hmac(session, payload))}`, OAUTH_SECONDS), "Cache-Control": "no-store" }),
  });
}

async function readTicket(secret, request, state) {
  const ticket = parseCookies(request.headers.get("cookie"))[OAUTH_COOKIE] ?? "";
  const [payload, signature] = ticket.split(".");
  if (!payload || !signature || !state) return null;
  const { session } = await getKeys(secret);
  if (!timingSafeEqual(new Uint8Array(await hmac(session, payload)), fromB64url(signature))) return null;
  try {
    const data = JSON.parse(decode(fromB64url(payload)));
    return data?.state === state && typeof data.verifier === "string" ? data : null;
  } catch {
    return null;
  }
}

export async function finishGoogle(secret, request, config, db, fetchImpl = fetch) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  const ticket = await readTicket(secret, request, url.searchParams.get("state") ?? "");
  if (!code || !ticket) throw new ApiError(400, "state");
  const tokenResponse = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: `${url.origin}/api/auth/google/callback`,
      grant_type: "authorization_code",
      code_verifier: ticket.verifier,
    }),
  });
  if (!tokenResponse.ok) throw new ApiError(502, "token");
  const token = await tokenResponse.json();

  const infoResponse = await fetchImpl(USERINFO_URL, { headers: { Authorization: `Bearer ${token.access_token}` } });
  if (!infoResponse.ok) throw new ApiError(502, "userinfo");
  const info = await infoResponse.json();
  if (info.email_verified !== true && info.email_verified !== "true") throw new ApiError(403, "unverified");

  const email = normalizeEmail(info.email);
  const googleId = ["string", "number"].includes(typeof info.sub) ? String(info.sub) : "";
  if (!email || !googleId) throw new ApiError(502, "userinfo");
  const local = email.split("@")[0].slice(0, 120);
  const name = typeof info.name === "string" && info.name.trim().length >= 2 ? textField(info.name, { min: 2, max: 120, label: "name" }) : local;

  let user = await db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE google_id = ?`).bind(googleId).first();
  if (!user) {
    user = await db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`).bind(email).first();
    if (user) {
      await db.prepare("UPDATE users SET google_id = ? WHERE id = ?").bind(googleId, user.id).run();
    } else {
      try {
        const created = await db
          .prepare("INSERT INTO users (email, name, google_id, referral_code) VALUES (?, ?, ?, ?)")
          .bind(email, name, googleId, await uniqueReferralCode(db))
          .run();
        if (typeof ticket.ref === "string") await attachReferrer(db, created.meta.last_row_id, ticket.ref);
        user = await db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).bind(created.meta.last_row_id).first();
      } catch (error) {
        if (!/UNIQUE constraint failed: users\.email/.test(error?.message ?? "")) throw error;
        user = await db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`).bind(email).first();
      }
    }
  }
  if (!user) throw new ApiError(502, "userinfo");
  return { user: publicUser(user), tokenVersion: user.token_version, next: ticket.next ?? ACCOUNT_PATH };
}

export async function googleSuccess(secret, request, { user, tokenVersion, next }) {
  const token = await createSession(secret, user.id, tokenVersion);
  return new Response(null, {
    status: 302,
    headers: withHeaders({ Location: safeNextPath(next), "Set-Cookie": [...sessionCookies(request, token), oauthCookie(request, "", 0)], "Cache-Control": "no-store" }),
  });
}

export const googleFailure = (request, reason) =>
  new Response(null, {
    status: 302,
    headers: withHeaders({ Location: `${ACCOUNT_PATH}?erro=google_${reason}`, "Set-Cookie": oauthCookie(request, "", 0), "Cache-Control": "no-store" }),
  });
