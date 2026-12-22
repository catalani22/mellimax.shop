import test from "node:test";
import assert from "node:assert/strict";
import { adminKpis } from "../../functions/api/_lib/admin.js";
import * as ordersRoute from "../../functions/api/orders/index.js";
import * as orderRoute from "../../functions/api/orders/[id].js";
import * as sourceRoute from "../../functions/api/orders/[id]/source.js";
import { ATTRIBUTION_OPTIONS, NO_ANSWER, attributionLabel, isAttributionSource, shareOf } from "../../src/lib/attribution.js";
import { cpfFrom, get, member, post, sessionOf, setup } from "../helpers/harness.mjs";
import { PAY_ENV, happyProviders } from "../helpers/payments.mjs";

const registerRoute = await member("../../functions/api/auth/register.js");
const CPF = "52998224725";

const product = (env, id, price = 100) =>
  env.DB.prepare("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, cost_brl, price_brl, pix_price_brl, supplier_url, active) VALUES (?, ?, ?, ?, ?, 30, ?, ?, ?, 1)")
    .bind(id, `SKU-${id}`, `AE-${id}`, `produto-${id}`, `Produto ${id}`, price, Math.round(price * 95) / 100, `https://supplier.example/${id}`)
    .run();

const signup = async (env, seed) => {
  const response = await registerRoute({ request: post("/api/auth/register", { name: `Cliente ${seed}`, email: `fonte${seed}@example.com`, cpf: cpfFrom(seed), password: "senha-forte-123" }), env });
  assert.equal(response.status, 201);
  const data = await response.json();
  return { id: data.user.id, cookie: sessionOf(response), cpf: cpfFrom(seed) };
};

const shipping = {
  fullName: "Maria da Silva",
  cpf: "529.982.247-25",
  birthDate: "1990-05-12",
  phone: "(11) 98888-7777",
  cep: "01310-000",
  street: "Avenida Paulista",
  number: "1000",
  complement: "",
  neighborhood: "Bela Vista",
  city: "São Paulo",
  state: "SP",
};
const place = (env, user) =>
  ordersRoute.onRequestPost({ request: post("/api/orders", { items: [{ productId: 1, qty: 1 }], paymentMethod: "pix_cora", shipping: { ...shipping, cpf: user.cpf } }, { cookie: user.cookie }), env });
const answer = (env, user, id, source) => sourceRoute.onRequestPost({ request: post(`/api/orders/${id}/source`, { source }, { cookie: user?.cookie }), env, params: { id: String(id) } });
const detail = (env, user, id) => orderRoute.onRequestGet({ request: get(`/api/orders/${id}`, { cookie: user.cookie }), env, params: { id: String(id) } });
const paidOrder = (env, userId, total, source, status = "paid") =>
  env.DB
    .prepare("INSERT INTO orders (user_id, cpf, status, payment_method, payment_status, subtotal_brl, total_brl, paid_at, attribution_source) VALUES (?, ?, ?, 'pix_cora', 'paid', ?, ?, datetime('now'), ?)")
    .bind(userId, CPF, status, total, total, source)
    .run();

test("attribuicao: opcoes da spec, rotulo e percentual", () => {
  assert.deepEqual([...ATTRIBUTION_OPTIONS], ["Google", "ChatGPT / IA", "Instagram", "Facebook", "TikTok", "Búzios FM", "Indicação", "Outro"]);
  assert.equal(isAttributionSource("Google"), true);
  assert.equal(isAttributionSource(" Google "), true);
  assert.equal(isAttributionSource("Bing"), false);
  assert.equal(isAttributionSource(""), false);
  assert.equal(isAttributionSource(null), false);
  assert.equal(attributionLabel(""), NO_ANSWER);
  assert.equal(attributionLabel("TikTok"), "TikTok");
  assert.equal(shareOf(1, 3), 33);
  assert.equal(shareOf(0, 0), 0);
});

test("attribuicao: salvar a resposta exige login, aceita so as opcoes e vale uma unica vez", async () => {
  const env = setup({ ...PAY_ENV, PAYMENT_FETCH: happyProviders() });
  await product(env, 1);
  const user = await signup(env, 1);
  const other = await signup(env, 2);
  const created = await (await place(env, user)).json();
  assert.equal(created.status, "awaiting_payment");
  assert.equal((await detail(env, user, created.orderId)).status, 200);
  assert.equal(((await (await detail(env, user, created.orderId)).json()).order).attributionSource, "");

  assert.equal((await answer(env, null, created.orderId, "Google")).status, 401);
  for (const bad of ["", "Bing", null, 12, "<script>"]) {
    const response = await answer(env, user, created.orderId, bad);
    assert.equal(response.status, 400, String(bad));
    assert.deepEqual(await response.json(), { error: "Resposta inválida. Escolha uma das opções." });
  }
  assert.equal((await answer(env, user, "12", "Google")).status, 404);
  assert.equal((await answer(env, user, "abc", "Google")).status, 404);
  assert.equal((await answer(env, other, created.orderId, "Google")).status, 404);
  assert.equal(((await (await detail(env, user, created.orderId)).json()).order).attributionSource, "");

  const saved = await answer(env, user, created.orderId, " ChatGPT / IA ");
  assert.equal(saved.status, 200, await saved.clone().text());
  assert.deepEqual(await saved.json(), { order: { id: created.orderId, attributionSource: "ChatGPT / IA" } });
  assert.equal(((await (await detail(env, user, created.orderId)).json()).order).attributionSource, "ChatGPT / IA");
  assert.equal((await env.DB.prepare("SELECT attribution_source FROM orders WHERE id = ?").bind(created.orderId).first()).attribution_source, "ChatGPT / IA");

  const again = await answer(env, user, created.orderId, "Outro");
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), { order: { id: created.orderId, attributionSource: "ChatGPT / IA" } });
});

test("attribuicao: indicadores do painel contam so pedidos pagos, com rotulo para quem nao respondeu e receita arredondada", async () => {
  const env = setup();
  await env.DB.prepare("INSERT INTO users (id, email, name, cpf, referral_code) VALUES (1, 'cliente@example.com', 'Cliente', ?, 'REFAAAAA1')").bind(CPF).run();
  await paidOrder(env, 1, 100.004, "Google");
  await paidOrder(env, 1, 79.9, "Google");
  await paidOrder(env, 1, 200, "TikTok", "shipped");
  await paidOrder(env, 1, 50, "Indicação", "delivered");
  await paidOrder(env, 1, 500, "Google", "awaiting_payment");
  await paidOrder(env, 1, 500, "Facebook", "cancelled");
  await paidOrder(env, 1, 300, "");
  const kpis = await adminKpis(env.DB);
  assert.deepEqual(kpis.attribution, [
    { source: "Google", orders: 2, revenue: 179.9 },
    { source: "Indicação", orders: 1, revenue: 50 },
    { source: "TikTok", orders: 1, revenue: 200 },
    { source: NO_ANSWER, orders: 1, revenue: 300 },
  ]);
  assert.equal("attribution" in (await adminKpis(setup().DB)), true);
  assert.deepEqual((await adminKpis(setup().DB)).attribution, []);
});
