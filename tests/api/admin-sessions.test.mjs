import test from "node:test";
import assert from "node:assert/strict";
import { readAdminSession } from "../../functions/api/_lib/auth.js";
import { adminLogin, adminLogout } from "../../functions/api/_lib/admin.js";
import { onRequest as middleware } from "../../functions/api/admin/_middleware.js";
import * as kpisRoute from "../../functions/api/admin/kpis.js";
import * as loginRoute from "../../functions/api/admin/login.js";
import * as logoutRoute from "../../functions/api/admin/logout.js";
import { get, post, setup } from "../helpers/harness.mjs";

const TOKEN = "chave-admin-dos-testes-0123456789abcdef";
const env = () => setup({ ADMIN_SECRET_TOKEN: TOKEN });
const rows = (db) => db.prepare("SELECT jti, expires_at, revoked_at FROM admin_sessions ORDER BY rowid").all();
const login = async (db, request = post("/api/admin/login", { token: TOKEN })) => {
  const response = await loginRoute.onRequestPost({ request, env: db });
  assert.equal(response.status, 200, await response.clone().text());
  return response.headers.getSetCookie().find((value) => value.startsWith("mx_admin=")).split(";")[0];
};
const kpis = (db, cookie) => middleware({ request: get("/api/admin/kpis", { cookie }), env: db, next: async () => kpisRoute.onRequestGet({ request: get("/api/admin/kpis", { cookie }), env: db }) });
const logout = (db, cookie) => logoutRoute.onRequestPost({ request: post("/api/admin/logout", {}, { cookie }), env: db });

test("painel: sair revoga a sessão no servidor e o cookie antigo deixa de valer", async () => {
  const db = env();
  const cookie = await login(db);
  const jti = (await readAdminSession(db.AUTH_SECRET, cookie.slice("mx_admin=".length))).jti;
  const [row] = (await rows(db.DB)).results;
  assert.equal(row.jti, jti);
  assert.equal(row.revoked_at, null);
  assert.ok(Math.abs(Date.parse(`${row.expires_at.replace(" ", "T")}Z`) - Date.now() - 8 * 3600000) < 5000, row.expires_at);
  assert.equal((await kpis(db, cookie)).status, 200);

  const left = await logout(db, cookie);
  assert.equal(left.status, 200);
  assert.match(left.headers.get("set-cookie"), /^mx_admin=; Path=\/api\/admin; Max-Age=0;/);
  assert.ok((await rows(db.DB)).results[0].revoked_at);

  const replay = await kpis(db, cookie);
  assert.equal(replay.status, 401);
  assert.match(replay.headers.get("set-cookie"), /^mx_admin=; Path=\/api\/admin; Max-Age=0;/);
  assert.equal((await middleware({ request: get("/api/admin/orders", { cookie }), env: db, next: async () => new Response("ok") })).status, 401);
  assert.equal((await logout(db, cookie)).status, 200);
});

test("painel: cada login é uma sessão própria e sair em uma não derruba a outra", async () => {
  const db = env();
  const first = await login(db);
  const second = await login(db);
  assert.notEqual(first, second);
  assert.equal((await rows(db.DB)).results.length, 2);
  await logout(db, first);
  assert.equal((await kpis(db, first)).status, 401);
  assert.equal((await kpis(db, second)).status, 200);
  const again = await login(db);
  assert.equal((await kpis(db, first)).status, 401);
  assert.equal((await kpis(db, again)).status, 200);
  assert.equal((await rows(db.DB)).results.length, 3);
});

test("painel: sessão fora do registro, revogada ou expirada é recusada mesmo com assinatura válida", async () => {
  const db = env();
  const cookie = await login(db);
  const token = cookie.slice("mx_admin=".length);
  await db.DB.prepare("DELETE FROM admin_sessions").run();
  assert.equal((await kpis(db, cookie)).status, 401);

  const fresh = await login(db);
  const jti = (await readAdminSession(db.AUTH_SECRET, fresh.slice("mx_admin=".length))).jti;
  await db.DB.prepare("UPDATE admin_sessions SET expires_at = datetime('now', '-1 second') WHERE jti = ?").bind(jti).run();
  assert.equal((await kpis(db, fresh)).status, 401);

  const noDb = { AUTH_SECRET: db.AUTH_SECRET, ADMIN_SECRET_TOKEN: TOKEN };
  const live = await login(db);
  assert.equal((await middleware({ request: get("/api/admin/kpis", { cookie: live }), env: noDb, next: async () => new Response("ok") })).status, 401);
  assert.match((await readAdminSession(db.AUTH_SECRET, token)).jti, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(await readAdminSession("outra-chave-de-assinatura-0123456789abcdef", token), null);
  assert.equal(await readAdminSession(db.AUTH_SECRET, `${token.slice(0, -3)}abc`), null);
});

test("painel: sair sem cookie, com cookie inválido ou de outra assinatura não revoga ninguém e limpa o cookie", async () => {
  const db = env();
  const cookie = await login(db);
  const foreign = await login({ ...db, AUTH_SECRET: "outra-chave-de-assinatura-0123456789abcdef" });
  for (const [label, sent] of [
    ["sem cookie", ""],
    ["cookie inválido", "mx_admin=a.b.c"],
    ["outra assinatura", foreign],
  ]) {
    const response = await logout(db, sent);
    assert.equal(response.status, 200, label);
    assert.match(response.headers.get("set-cookie"), /^mx_admin=; Path=\/api\/admin; Max-Age=0;/);
    assert.equal((await kpis(db, cookie)).status, 200, label);
  }
  assert.equal((await rows(db.DB)).results[0].revoked_at, null);
});

test("painel: login e sair apagam sessões expiradas do registro", async () => {
  const db = env();
  await db.DB.prepare("INSERT INTO admin_sessions (jti, expires_at) VALUES ('expirada-0000000000000000000000', datetime('now', '-1 hour')), ('viva-000000000000000000000000', datetime('now', '+1 hour'))").run();
  await login(db);
  assert.deepEqual((await rows(db.DB)).results.map((row) => row.jti).includes("expirada-0000000000000000000000"), false);
  await db.DB.prepare("INSERT INTO admin_sessions (jti, expires_at) VALUES ('expirada-1111111111111111111111', datetime('now', '-1 second'))").run();
  const cookie = await login(db);
  await logout(db, cookie);
  const left = (await rows(db.DB)).results;
  assert.equal(left.some((row) => row.jti.startsWith("expirada")), false);
  assert.equal(left.length, 3);
  assert.equal(left.filter((row) => row.revoked_at).length, 1);
});
