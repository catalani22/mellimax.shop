import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as loginRoute from "../../functions/api/auth/login.js";
import * as meRoute from "../../functions/api/auth/me.js";
import * as passwordRoute from "../../functions/api/auth/password.js";
import * as forgotRoute from "../../functions/api/auth/forgot-password.js";
import * as registerRoute from "../../functions/api/auth/register.js";
import * as resetRoute from "../../functions/api/auth/reset-password.js";
import { cpfFrom, get, post, sessionOf, setup } from "../helpers/harness.mjs";
import { providerFetch } from "../helpers/payments.mjs";

const RESEND = "re-chave-de-teste-000000000000000000";
const GENERIC = "Se existir uma conta com este e-mail, enviaremos o link para criar uma nova senha. Confira também a caixa de spam.";
const EXPIRED = "Link inválido ou expirado. Peça um novo link para redefinir a senha.";
const PASSWORD = "senha-forte-123";
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const UNKNOWN = /^[A-Za-z0-9_-]{43}$/;

const mailbox = () => {
  const out = providerFetch(() => ({ status: 200, body: { id: "entregue" } }));
  return { calls: out.calls, fetchImpl: out.fetchImpl };
};
const world = () => {
  const mail = mailbox();
  return { env: setup({ RESEND_API_KEY: RESEND, MAIL_FETCH: mail.fetchImpl }), mail: mail.calls };
};
const signup = async (env, seed, password = PASSWORD) => {
  const response = await registerRoute.onRequestPost({ request: post("/api/auth/register", { name: `Cliente ${seed}`, email: `cliente${seed}@example.com`, cpf: cpfFrom(seed), password }), env });
  assert.equal(response.status, 201);
  return { id: (await response.json()).user.id, cookie: sessionOf(response), email: `cliente${seed}@example.com`, cpf: cpfFrom(seed) };
};
const googleUser = (env, seed) =>
  env.DB.prepare("INSERT INTO users (email, name, google_id, referral_code) VALUES (?, ?, ?, ?)").bind(`google${seed}@example.com`, `Ana Google ${seed}`, `google-id-${seed}`, `GOG${seed}AAAA`).run();
const forgot = (env, email, headers) => forgotRoute.onRequestPost({ request: post("/api/auth/forgot-password", email === undefined ? {} : { email }, { headers }), env });
const reset = (env, body, cookie) => resetRoute.onRequestPost({ request: post("/api/auth/reset-password", body, { cookie }), env });
const change = (env, body, cookie) => passwordRoute.onRequestPut({ request: put("/api/auth/password", body, { cookie }), env });
const login = async (env, email, password) => {
  const response = await loginRoute.onRequestPost({ request: post("/api/auth/login", { email, password }), env });
  return { status: response.status, cookie: sessionOf(response) ?? "" };
};
const me = async (env, cookie) => {
  const response = await meRoute.onRequestGet({ request: get("/api/auth/me", { cookie }), env });
  return { status: response.status, body: await response.json() };
};
const tokenFrom = (call) => decodeURIComponent(/redefinir-senha\?token=([A-Za-z0-9_-]+)/.exec(call.body.html)[1]);
const resets = (env, userId) => env.DB.prepare("SELECT * FROM password_resets WHERE user_id = ? ORDER BY id").bind(userId).all();
const put = (path, body, options) =>
  new Request(`https://mellimax.shop${path}`, { method: "PUT", headers: { "Content-Type": "application/json", Origin: "https://mellimax.shop", ...(options?.cookie ? { Cookie: options.cookie } : {}) }, body: JSON.stringify(body) });

test("senha: esqueci minha senha responde igual com ou sem conta e só envia link para contas com senha", async () => {
  const { env, mail } = world();
  const user = await signup(env, 31);
  await googleUser(env, 31);
  assert.equal(mail.length, 1);
  mail.length = 0;

  const nobody = await forgot(env, "ninguem@example.com");
  assert.equal(nobody.status, 200);
  const generic = await nobody.json();
  assert.deepEqual(generic, { ok: true, message: GENERIC });
  assert.equal(mail.length, 0);

  const sent = await forgot(env, "  Cliente31@Example.com ");
  assert.equal(sent.status, 200);
  assert.deepEqual(await sent.json(), generic);
  assert.equal(sent.headers.get("cache-control"), "no-store");
  assert.equal(mail.length, 1);
  assert.equal(mail[0].url, "https://api.resend.com/emails");
  assert.equal(mail[0].body.to[0], "cliente31@example.com");
  assert.match(mail[0].body.subject, /Crie uma nova senha para sua conta MeLLi Max Shop/);
  assert.match(mail[0].body.html, /Olá, Cliente\. Recebemos um pedido para trocar a senha/);
  assert.match(mail[0].body.html, /expira em 30 minutos e pode ser usado uma única vez/);
  assert.match(mail[0].body.html, /Ao salvar a nova senha, os outros dispositivos são desconectados/);
  assert.match(mail[0].body.html, /Se o botão não funcionar, copie e cole o link no navegador/);
  const token = tokenFrom(mail[0]);
  assert.match(token, UNKNOWN);
  assert.ok(mail[0].body.html.includes(`https://mellimax.shop/redefinir-senha?token=${token}`));

  const rows = (await resets(env, user.id)).results;
  assert.equal(rows.length, 1);
  assert.match(rows[0].token_hash, /^[a-f0-9]{64}$/);
  assert.equal(rows[0].token_hash, sha256(token));
  assert.equal(rows[0].used_at, null);
  const minutes = (new Date(rows[0].expires_at.replace(" ", "T") + "Z") - Date.now()) / 60000;
  assert.ok(minutes > 28 && minutes <= 30.01, `expira em ${minutes} minutos`);

  const google = await forgot(env, "google31@example.com");
  assert.equal(google.status, 200);
  assert.deepEqual(await google.json(), generic);
  assert.equal(mail.length, 1);
  assert.equal((await resets(env, user.id)).results.length, 1);

  const invalid = await forgot(env, "sem-arroba");
  assert.equal(invalid.status, 400);
  assert.equal(mail.length, 1);
});

test("senha: pedir o link de novo invalida o link anterior e o limite por IP e por e-mail segura o envio", async () => {
  const { env, mail } = world();
  const user = await signup(env, 32);
  mail.length = 0;
  await forgot(env, user.email);
  await forgot(env, user.email);
  const rows = (await resets(env, user.id)).results;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].used_at !== null, true);
  assert.equal(rows[1].used_at, null);

  const otherIp = await forgot(env, user.email, { "CF-Connecting-IP": "203.0.113.9" });
  assert.equal(otherIp.status, 200);
  const flooded = await forgot(env, user.email, { "CF-Connecting-IP": "203.0.113.9" });
  assert.equal(flooded.status, 429);
  assert.match((await flooded.json()).error, /Muitas tentativas/);
  assert.equal((await resets(env, user.id)).results.length, 3);

  let limited = 0;
  for (let attempt = 0; attempt < 8 && !limited; attempt++) {
    limited = (await forgot(env, `naoexiste${attempt}@example.com`, { "CF-Connecting-IP": "198.51.100.7" })).status === 429 ? 429 : 0;
  }
  assert.equal(limited, 429);
  assert.equal(mail.length, 3);
});

test("senha: reset com link válido troca a senha, invalida sessões antigas e o link deixa de valer", async () => {
  const { env, mail } = world();
  const user = await signup(env, 33);
  await forgot(env, user.email);
  const token = tokenFrom(mail[1]);
  mail.length = 0;

  assert.equal((await reset(env, { token: "curto", password: "nova-senha-456" })).status, 400);
  assert.equal((await reset(env, { token: "A".repeat(43), password: "nova-senha-456" })).status, 400);
  const malformed = await reset(env, { token: `${token}<x>`, password: "nova-senha-456" });
  assert.equal(malformed.status, 400);
  assert.equal((await reset(env, { token, password: "curta" })).status, 400);
  const repeated = await reset(env, { token, password: PASSWORD });
  assert.equal(repeated.status, 400);
  assert.match((await repeated.json()).error, /diferente da atual/);
  assert.equal((await resets(env, user.id)).results[0].used_at, null);
  assert.equal(mail.length, 0);

  assert.equal((await me(env, user.cookie)).status, 200);
  const done = await reset(env, { token, password: "nova-senha-456" });
  assert.equal(done.status, 200, await done.clone().text());
  const body = await done.json();
  assert.equal(body.user.email, user.email);
  assert.equal(body.user.hasPassword, true);
  const cookie = sessionOf(done);
  assert.match(cookie, /^mm_session=/);
  assert.ok(done.headers.getSetCookie().every((line) => /HttpOnly/.test(line) || line.startsWith("mm_ui=")));

  assert.equal((await resets(env, user.id)).results[0].used_at !== null, true);
  assert.equal((await me(env, user.cookie)).status, 401);
  assert.equal((await me(env, cookie)).status, 200);
  assert.equal((await login(env, user.email, PASSWORD)).status, 401);
  assert.equal((await login(env, user.email, "nova-senha-456")).status, 200);
  const reused = await reset(env, { token, password: "outra-senha-789" });
  assert.equal(reused.status, 400);
  assert.match((await reused.json()).error, /Link inválido ou expirado/);
  assert.equal((await login(env, user.email, "outra-senha-789")).status, 401);

  assert.equal(mail.length, 1);
  assert.equal(mail[0].body.to[0], user.email);
  assert.match(mail[0].body.subject, /Sua senha MeLLi Max Shop foi redefinida/);
  assert.match(mail[0].body.html, /A senha da sua conta foi redefinida pelo link de recuperação agora/);
});

test("senha: link expirado ou de conta sem senha não serve e tentativas repetidas são limitadas", async () => {
  const { env, mail } = world();
  const user = await signup(env, 34);
  await forgot(env, user.email);
  const token = tokenFrom(mail[1]);
  await env.DB.prepare("UPDATE password_resets SET expires_at = datetime('now', '-1 second') WHERE user_id = ?").bind(user.id).run();
  const late = await reset(env, { token, password: "nova-senha-456" });
  assert.equal(late.status, 400);
  assert.match((await late.json()).error, /Link inválido ou expirado/);
  assert.equal((await login(env, user.email, PASSWORD)).status, 200);

  await env.DB.prepare("UPDATE users SET password_hash = '' WHERE id = ?").bind(user.id).run();
  const orphan = await reset(env, { token: "B".repeat(43), password: "nova-senha-456" });
  assert.equal(orphan.status, 400);

  const statuses = [];
  for (let attempt = 0; attempt < 14; attempt++) statuses.push((await reset(env, { token: `${String.fromCharCode(67 + (attempt % 20)).repeat(43)}`, password: "nova-senha-456" }, user.cookie)).status);
  const firstLimited = statuses.indexOf(429);
  assert.ok(firstLimited >= 7, statuses.join(","));
  assert.equal(statuses.slice(firstLimited).every((status) => status === 429), true);
  assert.equal(statuses.slice(0, firstLimited).every((status) => status === 400), true);
});

test("senha: trocar a senha na conta logada exige a senha atual e desconecta os outros dispositivos", async () => {
  const { env, mail } = world();
  const user = await signup(env, 35);
  const other = await login(env, user.email, PASSWORD);
  assert.equal(other.status, 200);
  mail.length = 0;

  assert.equal((await passwordRoute.onRequestPut({ request: put("/api/auth/password", { currentPassword: PASSWORD, newPassword: "nova-senha-456" }), env })).status, 401);

  const wrong = await change(env, { currentPassword: "errou-errou", newPassword: "nova-senha-456" }, user.cookie);
  assert.equal(wrong.status, 400);
  assert.match((await wrong.json()).error, /Senha atual incorreta/);
  const same = await change(env, { currentPassword: PASSWORD, newPassword: PASSWORD }, user.cookie);
  assert.equal(same.status, 400);
  assert.match((await same.json()).error, /diferente da atual/);
  const weak = await change(env, { currentPassword: PASSWORD, newPassword: "curta" }, user.cookie);
  assert.equal(weak.status, 400);
  const missing = await change(env, { newPassword: "nova-senha-456" }, user.cookie);
  assert.equal(missing.status, 400);
  assert.equal(mail.length, 0);
  assert.equal((await me(env, other.cookie)).status, 200);

  const done = await change(env, { currentPassword: PASSWORD, newPassword: "nova-senha-456" }, user.cookie);
  assert.equal(done.status, 200, await done.clone().text());
  const cookie = sessionOf(done);
  assert.match(cookie, /^mm_session=/);
  assert.equal((await me(env, user.cookie)).status, 401);
  assert.equal((await me(env, other.cookie)).status, 401);
  assert.equal((await me(env, cookie)).status, 200);
  assert.equal((await login(env, user.email, PASSWORD)).status, 401);
  assert.equal((await login(env, user.email, "nova-senha-456")).status, 200);
  assert.equal(mail.length, 1);
  assert.match(mail[0].body.subject, /Sua senha MeLLi Max Shop foi alterada/);
  assert.match(mail[0].body.html, /A senha da sua conta foi alterada agora/);
});

test("senha: trocar a senha apaga links de recuperação pendentes, limita erros e não se aplica a conta Google", async () => {
  const { env, mail } = world();
  const user = await signup(env, 36);
  await forgot(env, user.email);
  const changed = await change(env, { currentPassword: PASSWORD, newPassword: "nova-senha-456" }, user.cookie);
  assert.equal(changed.status, 200, await changed.clone().text());
  const fresh = sessionOf(changed);
  assert.equal((await resets(env, user.id)).results[0].used_at !== null, true);

  let limited = 0;
  for (let attempt = 0; attempt < 13; attempt++) if ((await change(env, { currentPassword: "tentativa-errada", newPassword: "mais-nova-789" }, fresh)).status === 429) limited++;
  assert.equal(limited, 3);
  assert.equal((await login(env, user.email, "nova-senha-456")).status, 200);

  const googleId = (await googleUser(env, 36)).meta.last_row_id;
  const cookie = `mm_session=${await (await import("../../functions/api/_lib/auth.js")).createSession(env.AUTH_SECRET, Number(googleId), 0)}`;
  const blocked = await change(env, { currentPassword: PASSWORD, newPassword: "nova-senha-456" }, cookie);
  assert.equal(blocked.status, 400);
  assert.match((await blocked.json()).error, /Google/);
  const who = await me(env, cookie);
  assert.equal(who.body.user.hasPassword, false);
  assert.equal("password_hash" in who.body.user, false);
  assert.equal((await me(env, fresh)).body.user.hasPassword, true);
});
