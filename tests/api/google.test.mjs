import test from "node:test";
import assert from "node:assert/strict";
import { get, member, post, pickCookie, sessionOf, setup } from "../helpers/harness.mjs";

const start = await member("../../functions/api/auth/google/index.js");
const callback = await member("../../functions/api/auth/google/callback.js");
const me = await member("../../functions/api/auth/me.js");
const login = await member("../../functions/api/auth/login.js");

const GOOGLE = { GOOGLE_CLIENT_ID: "cliente-id.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "cliente-segredo" };

const startLogin = async (env, next, ref = "") => {
  const query = new URLSearchParams();
  if (next) query.set("next", next);
  if (ref) query.set("ref", ref);
  const suffix = query.toString() ? `?${query}` : "";
  const response = await start({ request: get(`/api/auth/google${suffix}`), env });
  const location = new URL(response.headers.get("location"), "https://mellimax.shop");
  return { response, location, state: location.searchParams.get("state"), ticket: pickCookie(response, "mm_oauth")?.split(";")[0] };
};

const googleFetch = ({ sub = "123456789", email = "ana@Exemplo.com", verified = true, name = "Ana Exemplo", tokenOk = true, userOk = true } = {}) => {
  const calls = [];
  const fetchMock = async (url, init = {}) => {
    calls.push({ url: String(url), body: init.body ? Object.fromEntries(init.body) : null, auth: init.headers?.Authorization ?? null });
    if (String(url).includes("oauth2.googleapis.com")) {
      return new Response(tokenOk ? JSON.stringify({ access_token: "token-abc", id_token: "id.abc" }) : JSON.stringify({ error: "invalid_grant" }), { status: tokenOk ? 200 : 400 });
    }
    return new Response(userOk ? JSON.stringify({ sub, email, email_verified: verified, name }) : "{}", { status: userOk ? 200 : 500 });
  };
  return { fetchMock, calls };
};

const finish = async (env, state, ticket, options) => {
  const { fetchMock, calls } = googleFetch(options);
  const previous = globalThis.fetch;
  globalThis.fetch = fetchMock;
  try {
    const request = get(`/api/auth/google/callback?code=codigo-123&state=${encodeURIComponent(state ?? "")}`, { cookie: ticket ?? "" });
    return { response: await callback({ request, env }), calls };
  } finally {
    globalThis.fetch = previous;
  }
};

test("sem credenciais do Google o início redireciona com aviso e não grava nada", async () => {
  const env = setup();
  const { response } = await startLogin(env);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "/minha-conta?erro=google_indisponivel");
  const missing = await finish(setup(), "x", "y", {});
  assert.equal(missing.response.headers.get("location"), "/minha-conta?erro=google_indisponivel");
  assert.equal(missing.calls.length, 0);
});

test("início monta a URL do Google com PKCE e cookie de estado HttpOnly", async () => {
  const env = setup(GOOGLE);
  const { response, location, ticket } = await startLogin(env, "//evil.example/");
  assert.equal(location.origin, "https://accounts.google.com");
  const params = Object.fromEntries(location.searchParams);
  assert.equal(params.client_id, GOOGLE.GOOGLE_CLIENT_ID);
  assert.equal(params.redirect_uri, "https://mellimax.shop/api/auth/google/callback");
  assert.equal(params.response_type, "code");
  assert.equal(params.code_challenge_method, "S256");
  assert.match(params.code_challenge, /^[\w-]{43}$/);
  assert.match(params.state, /^[\w-]{32}$/);
  assert.match(params.scope, /email/);
  const stateCookie = pickCookie(response, "mm_oauth");
  assert.match(stateCookie, /^mm_oauth=[\w-]+\.[\w-]+; .*HttpOnly/);
  assert.match(stateCookie, /SameSite=Lax; Secure/);
  assert.match(stateCookie, /Max-Age=600/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(ticket);
});

test("callback recusa estado ausente, forjado ou de outra sessão", async () => {
  const env = setup(GOOGLE);
  const { state, ticket } = await startLogin(env);
  const none = await finish(env, state, "", {});
  assert.equal(none.response.headers.get("location"), "/minha-conta?erro=google_state");
  const mismatch = await finish(env, "estado-errado", ticket, {});
  assert.equal(mismatch.response.headers.get("location"), "/minha-conta?erro=google_state");
  const [payload] = ticket.split(".");
  const forged = await finish(env, state, `${payload}.Zm9yZ2Vk`, {});
  assert.equal(forged.response.headers.get("location"), "/minha-conta?erro=google_state");
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM users").first()).total, 0);
});

test("callback cria a conta Google, inicia a sessão e volta para a página pedida", async () => {
  const env = setup(GOOGLE);
  const { state, ticket } = await startLogin(env, "/faq");
  const { response, calls } = await finish(env, state, ticket);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "/faq");
  const session = pickCookie(response, "mm_session");
  assert.match(session, /HttpOnly/);
  assert.match(pickCookie(response, "mm_oauth"), /Max-Age=0/);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://oauth2.googleapis.com/token");
  assert.equal(calls[0].body.grant_type, "authorization_code");
  assert.equal(calls[0].body.code, "codigo-123");
  assert.equal(calls[0].body.client_secret, GOOGLE.GOOGLE_CLIENT_SECRET);
  assert.ok(calls[0].body.code_verifier);
  assert.equal(calls[1].auth, "Bearer token-abc");

  const row = await env.DB.prepare("SELECT * FROM users WHERE google_id = ?").bind("123456789").first();
  assert.equal(row.email, "ana@exemplo.com");
  assert.equal(row.name, "Ana Exemplo");
  assert.equal(row.password_hash, "");
  assert.equal(row.cpf, null);
  assert.match(row.referral_code, /^[a-hjkmnp-z2-9]{8}$/);
  const user = (await (await me({ request: get("/api/auth/me", { cookie: sessionOf(response) }), env })).json()).user;
  assert.equal(user.email, "ana@exemplo.com");
  assert.equal(user.cpf, "");
  assert.deepEqual(user.address, {});
  const byPassword = await login({ request: post("/api/auth/login", { email: row.email, password: "qualquer-senha" }), env });
  assert.equal(byPassword.status, 401);
});

test("callback reutiliza a conta do mesmo Google e vincula conta por e-mail confirmado", async () => {
  const env = setup(GOOGLE);
  await env.DB.prepare("INSERT INTO users (email, name, password_hash, referral_code) VALUES ('bia@exemplo.com', 'Bia Silva', 'hash-antigo', 'codbi001')").run();
  const first = await startLogin(env);
  const one = await finish(env, first.state, first.ticket, { sub: "555", email: "bia@exemplo.com", name: "Bia" });
  assert.equal(one.response.headers.get("location"), "/minha-conta");
  const linked = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind("bia@exemplo.com").first();
  assert.equal(linked.google_id, "555");
  assert.equal(linked.password_hash, "hash-antigo");

  const second = await startLogin(env);
  const two = await finish(env, second.state, second.ticket, { sub: "555", email: "bia@exemplo.com", name: "Bia" });
  assert.equal(two.response.status, 302);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM users").first()).total, 1);
  const passwordStillWorks = await login({ request: post("/api/auth/login", { email: "bia@exemplo.com", password: "errada" }), env });
  assert.equal((await passwordStillWorks.json()).error, "E-mail ou senha incorretos.");
});

test("callback falha fechado com e-mail não confirmado ou Google indisponível", async () => {
  const env = setup(GOOGLE);
  const unverified = await startLogin(env);
  const a = await finish(env, unverified.state, unverified.ticket, { verified: false });
  assert.equal(a.response.headers.get("location"), "/minha-conta?erro=google_unverified");
  const tokenDown = await startLogin(env);
  const b = await finish(env, tokenDown.state, tokenDown.ticket, { tokenOk: false });
  assert.equal(b.response.headers.get("location"), "/minha-conta?erro=google_falha");
  const userDown = await startLogin(env);
  const c = await finish(env, userDown.state, userDown.ticket, { userOk: false });
  assert.equal(c.response.headers.get("location"), "/minha-conta?erro=google_falha");
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM users").first()).total, 0);
});

test("nome curto do Google cai para o usuário do e-mail", async () => {
  const env = setup(GOOGLE);
  const { state, ticket } = await startLogin(env);
  const { response } = await finish(env, state, ticket, { sub: "777", email: "cao@exemplo.com", name: "C" });
  assert.equal(response.status, 302);
  assert.equal((await env.DB.prepare("SELECT name FROM users WHERE google_id = ?").bind("777").first()).name, "cao");
});

test("cadastro Google aberto por um link de indicação registra quem indicou", async () => {
  const env = setup(GOOGLE);
  await env.DB.prepare("INSERT INTO users (email, name, referral_code) VALUES ('dono@exemplo.com', 'Dono da Indicação', 'abcd2345')").run();
  const owner = (await env.DB.prepare("SELECT id FROM users WHERE referral_code = 'abcd2345'").first()).id;

  const valid = await startLogin(env, "/faq", " ABCD2345 ");
  const { response } = await finish(env, valid.state, valid.ticket, { sub: "888", email: "indicado@exemplo.com", name: "Indicado" });
  assert.equal(response.headers.get("location"), "/faq");
  assert.equal((await env.DB.prepare("SELECT referred_by_user_id AS ref FROM users WHERE google_id = ?").bind("888").first()).ref, owner);

  const invalid = await startLogin(env, "/faq", "nao-existe");
  await finish(env, invalid.state, invalid.ticket, { sub: "889", email: "outro@exemplo.com", name: "Outro" });
  assert.equal((await env.DB.prepare("SELECT referred_by_user_id AS ref FROM users WHERE google_id = ?").bind("889").first()).ref, null);
});
