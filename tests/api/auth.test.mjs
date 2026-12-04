import test from "node:test";
import assert from "node:assert/strict";
import * as auth from "../../functions/api/_lib/auth.js";
import { SECRET, cpfFrom, get, member, pickCookie, post, put, sessionOf, setup } from "../helpers/harness.mjs";

const register = await member("../../functions/api/auth/register.js");
const login = await member("../../functions/api/auth/login.js");
const me = await member("../../functions/api/auth/me.js");
const logout = await member("../../functions/api/auth/logout.js");
const profile = await member("../../functions/api/auth/profile.js");
const config = await member("../../functions/api/auth/config.js");

const attempt = async (env, seed, overrides = {}, headers = {}) => {
  const body = { name: "Maria da Silva", email: `user${seed}@example.com`, cpf: cpfFrom(seed), password: "senha-forte-123", ...overrides };
  const response = await register({ request: post("/api/auth/register", body, { headers }), env });
  return { response, body, data: response.status === 201 ? await response.json() : null, error: response.status === 201 ? "" : (await response.json()).error };
};
const loginAs = (env, body, headers = {}) => login({ request: post("/api/auth/login", body, { headers }), env });
const users = async (env) => (await env.DB.prepare("SELECT COUNT(*) AS total FROM users").first()).total;

test("CPF: aceita válidos e recusa inválidos", () => {
  for (const value of ["529.982.247-25", "111.444.777-35", "123.456.789-09", cpfFrom(42)]) {
    assert.equal(auth.isValidCpf(value), true, value);
  }
  for (const value of ["529.982.247-52", "111.111.111-11", "123.456.789-00", "", "abc", "529982247", "529982247251", null]) {
    assert.equal(auth.isValidCpf(value), false, String(value));
  }
  assert.equal(cpfFrom(7).length, 11);
});

test("cadastro cria a conta, inicia a sessão e não expõe o hash", async () => {
  const env = setup();
  const { response, data } = await attempt(env, 1);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const session = pickCookie(response, "mm_session");
  assert.match(session, /^mm_session=[\w-]+\.[\w-]+\.[\w-]+; Path=\/; Max-Age=2592000; SameSite=Lax; Secure; HttpOnly$/);
  assert.match(pickCookie(response, "mm_ui"), /^mm_ui=1; Path=\/; Max-Age=2592000; SameSite=Lax; Secure$/);
  assert.equal(data.user.email, "user1@example.com");
  assert.equal(data.user.name, "Maria da Silva");
  assert.equal(data.user.cpf, cpfFrom(1));
  assert.match(data.user.referral_code, /^[a-hjkmnp-z2-9]{8}$/);
  assert.equal("password_hash" in data.user, false);
  assert.deepEqual(data.user.address, {});
  const row = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(data.user.id).first();
  assert.match(row.password_hash, /^pbkdf2-sha256\$100000\$[\w-]+\$[\w-]+$/);
  assert.equal(row.cpf, cpfFrom(1));
  assert.equal(row.token_version, 0);
  const local = await register({
    env: setup(),
    request: new Request("http://127.0.0.1:8788/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://127.0.0.1:8788" },
      body: JSON.stringify({ name: "Local Host", email: "local@example.com", cpf: cpfFrom(3), password: "senha-forte-123" }),
    }),
  });
  assert.equal(local.status, 201);
  assert.doesNotMatch(pickCookie(local, "mm_session"), /Secure/);
});

test("cadastro valida os campos e não grava nada quando falha", async () => {
  const env = setup();
  const invalid = [
    [{ email: "maria.sem-arroba" }, "Informe um e-mail válido."],
    [{ cpf: "111.111.111-11" }, "Informe um CPF válido."],
    [{ password: "123" }, "A senha precisa ter entre 8 e 128 caracteres."],
    [{ password: " senha-forte" }, "espaço"],
    [{ name: "A" }, "Informe seu nome completo."],
  ];
  for (const [overrides, message] of invalid) {
    const result = await attempt(env, 10, overrides);
    assert.equal(result.response.status, 400, JSON.stringify(overrides));
    assert.ok(result.error.includes(message), `${result.error} ~ ${message}`);
  }
  assert.equal(await users(env), 0);
  const ok = await attempt(env, 11, { email: "  Maria@Exemplo.com.br " });
  assert.equal(ok.response.status, 201);
  assert.equal(ok.data.user.email, "maria@exemplo.com.br");
  const plain = await register({
    request: new Request("https://mellimax.shop/api/auth/register", { method: "POST", headers: { "Content-Type": "text/plain" }, body: "x" }),
    env,
  });
  assert.equal(plain.status, 415);
  const broken = await register({
    request: new Request("https://mellimax.shop/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: "[1,2]" }),
    env,
  });
  assert.equal(broken.status, 400);
  assert.equal(await users(env), 1);
});

test("cadastro rejeita e-mail e CPF repetidos", async () => {
  const env = setup();
  await attempt(env, 20);
  const sameEmail = await attempt(env, 21, { email: "USER20@example.com" });
  assert.equal(sameEmail.response.status, 409);
  assert.match(sameEmail.error, /e-mail/);
  const sameCpf = await attempt(env, 22, { cpf: cpfFrom(20) });
  assert.equal(sameCpf.response.status, 409);
  assert.match(sameCpf.error, /CPF/);
  assert.equal(await users(env), 1);
});

test("sessão: anônimo não consulta o banco; cookie válido carrega o usuário; adulterado é recusado", async () => {
  const env = setup();
  const anonymous = await me({ request: get("/api/auth/me"), env });
  assert.equal(anonymous.status, 401);
  assert.match(pickCookie(anonymous, "mm_session"), /Max-Age=0/);
  assert.equal(env.DB.queries, 0);

  const { response, data } = await attempt(env, 30);
  const cookie = sessionOf(response);
  const before = env.DB.queries;
  const ok = await me({ request: get("/api/auth/me", { cookie }), env });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).user.id, data.user.id);
  assert.equal(env.DB.queries, before + 1);

  const [header, payload, signature] = cookie.split("=")[1].split(".");
  const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
  claims.sub = data.user.id + 1000;
  const tampered = `mm_session=${header}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.${signature}`;
  assert.equal((await me({ request: get("/api/auth/me", { cookie: tampered }), env })).status, 401);
  assert.equal((await me({ request: get("/api/auth/me", { cookie: "mm_session=lixo" }), env })).status, 401);

  await env.DB.prepare("UPDATE users SET token_version = 1 WHERE id = ?").bind(data.user.id).run();
  assert.equal((await me({ request: get("/api/auth/me", { cookie }), env })).status, 401);
});

test("login: senha certa entra; senha errada e e-mail desconhecido dão a mesma resposta; conta Google orienta", async () => {
  const env = setup();
  const { body, data } = await attempt(env, 40);
  const wrong = await loginAs(env, { email: body.email, password: "errou-errou" });
  const unknown = await loginAs(env, { email: "ninguem@example.com", password: body.password });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal((await wrong.json()).error, "E-mail ou senha incorretos.");
  assert.equal((await unknown.json()).error, "E-mail ou senha incorretos.");

  const ok = await loginAs(env, { email: ` ${body.email.toUpperCase()} `, password: body.password });
  assert.equal(ok.status, 200);
  assert.ok(sessionOf(ok));
  assert.equal((await ok.json()).user.id, data.user.id);

  await env.DB.prepare("INSERT INTO users (email, name, google_id, referral_code) VALUES ('google@example.com', 'Ana Google', 'g-1', 'codgoog1')").run();
  const google = await loginAs(env, { email: "google@example.com", password: "qualquer-senha" });
  assert.equal(google.status, 401);
  assert.match((await google.json()).error, /Google/);
});

test("limite de tentativas bloqueia força bruta e não trava outro IP", async () => {
  const env = setup();
  const { body } = await attempt(env, 50);
  const headers = { "CF-Connecting-IP": "203.0.113.10" };
  for (let i = 0; i < 10; i++) {
    assert.equal((await loginAs(env, { email: body.email, password: `tentativa-${i}` }, headers)).status, 401);
  }
  const blocked = await loginAs(env, { email: body.email, password: body.password }, headers);
  assert.equal(blocked.status, 429);
  const elsewhere = await loginAs(env, { email: body.email, password: body.password }, { "CF-Connecting-IP": "203.0.113.11" });
  assert.equal(elsewhere.status, 200);
  assert.equal(env.DB.queries > 0, true);
});

test("cadastro em massa é limitado por IP", async () => {
  const env = setup();
  const headers = { "CF-Connecting-IP": "203.0.113.20" };
  for (let i = 0; i < 10; i++) {
    assert.equal((await attempt(env, 60 + i, { email: `lote${i}@example.com` }, headers)).response.status, 201);
  }
  const flood = await attempt(env, 99, { email: "lote99@example.com" }, headers);
  assert.equal(flood.response.status, 429);
  assert.equal((await attempt(env, 100, { email: "outro@example.com" }, { "CF-Connecting-IP": "203.0.113.21" })).response.status, 201);
  assert.equal(await users(env), 11);
});

test("origem cruzada é rejeitada nas rotas que alteram dados", async () => {
  const env = setup();
  const body = { name: "Cross Site", email: "cross@example.com", cpf: cpfFrom(70), password: "senha-forte-123" };
  assert.equal((await register({ request: post("/api/auth/register", body, { headers: { Origin: "https://evil.example" } }), env })).status, 403);
  const same = await register({ request: post("/api/auth/register", body), env });
  assert.equal(same.status, 201);
  assert.equal((await me({ request: get("/api/auth/me", { cookie: sessionOf(same), headers: { Origin: "https://evil.example" } }), env })).status, 200);
});

test("perfil: atualiza dados e endereço, valida campos e protege o CPF", async () => {
  const env = setup();
  const ana = await attempt(env, 80);
  const bia = await attempt(env, 81);
  const cookie = sessionOf(ana.response);

  const saved = await profile({
    request: put("/api/auth/profile", {
      phone: "(11) 98888-7777",
      birth_date: "1990-05-12",
      address: { cep: "01310-000", street: "Avenida Paulista", number: "1000", complement: "apto 12", neighborhood: "Bela Vista", city: "São Paulo", state: "sp" },
    }, { cookie }),
    env,
  });
  assert.equal(saved.status, 200);
  const user = (await saved.json()).user;
  assert.equal(user.phone, "11988887777");
  assert.equal(user.birth_date, "1990-05-12");
  assert.deepEqual(user.address, { cep: "01310000", street: "Avenida Paulista", number: "1000", complement: "apto 12", neighborhood: "Bela Vista", city: "São Paulo", state: "SP" });
  assert.deepEqual((await (await me({ request: get("/api/auth/me", { cookie }), env })).json()).user.address, user.address);

  const invalid = [
    [{ phone: "1234" }, 400],
    [{ birth_date: "2030-01-01" }, 400],
    [{ birth_date: "1990-02-31" }, 400],
    [{ address: { cep: "01310000", city: "São Paulo", state: "SP" } }, 400],
    [{}, 400],
  ];
  for (const [body, status] of invalid) {
    assert.equal((await profile({ request: put("/api/auth/profile", body, { cookie }), env })).status, status, JSON.stringify(body));
  }
  assert.equal((await profile({ request: put("/api/auth/profile", { name: "Sem Login" }), env })).status, 401);

  const taken = await profile({ request: put("/api/auth/profile", { cpf: cpfFrom(81) }, { cookie }), env });
  assert.equal(taken.status, 409);
  const changed = await profile({ request: put("/api/auth/profile", { cpf: cpfFrom(180), name: "Maria da Silva Souza" }, { cookie }), env });
  const changedUser = (await changed.json()).user;
  assert.equal(changedUser.cpf, cpfFrom(180));
  assert.equal(changedUser.name, "Maria da Silva Souza");
  assert.equal((await profile({ request: put("/api/auth/profile", { cpf: cpfFrom(81) }, { cookie: sessionOf(bia.response) }), env })).status, 200);
});

test("logout apaga os cookies", async () => {
  const env = setup();
  const { response } = await attempt(env, 90);
  const out = await logout({ request: post("/api/auth/logout", {}, { cookie: sessionOf(response) }), env });
  assert.equal(out.status, 200);
  assert.match(pickCookie(out, "mm_session"), /^mm_session=; Path=\/; Max-Age=0; SameSite=Lax; Secure; HttpOnly$/);
  assert.match(pickCookie(out, "mm_ui"), /Max-Age=0/);
});

test("sem AUTH_SECRET o login falha fechado", async () => {
  const short = setup({ AUTH_SECRET: "curta" });
  assert.equal((await attempt(short, 95)).response.status, 500);
  assert.equal(await users(short), 0);
  assert.equal((await login({ request: post("/api/auth/login", { email: "a@b.com", password: "senha-forte" }), env: { DB: short.DB } })).status, 500);
});

test("hash de senha: confirma a senha certa e recusa as demais", async () => {
  const hash = await auth.hashPassword(SECRET, "minha-senha", 2000);
  assert.match(hash, /^pbkdf2-sha256\$2000\$/);
  assert.equal(await auth.verifyPassword(SECRET, "minha-senha", hash), true);
  assert.equal(await auth.verifyPassword(SECRET, "minha-senha!", hash), false);
  assert.equal(await auth.verifyPassword(SECRET, "minha-senha", "lixo"), false);
  assert.equal(await auth.verifyPassword("outra-chave-0123456789abcdef0123456789abcdef", "minha-senha", hash), false);
  assert.notEqual(hash, await auth.hashPassword(SECRET, "minha-senha", 2000));
});

test("config informa se o login Google está ativo", async () => {
  const run = async (extra) => (await config({ env: setup(extra) })).json();
  assert.deepEqual(await run({}), { google: false });
  assert.deepEqual(await run({ GOOGLE_CLIENT_ID: "id" }), { google: false });
  assert.deepEqual(await run({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "segredo" }), { google: true });
});
