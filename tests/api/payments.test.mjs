import test from "node:test";
import assert from "node:assert/strict";
import { checkoutItems, checkoutUrl, infiniteHandle } from "../../functions/api/_lib/infinitepay.js";
import * as adminOrdersRoute from "../../functions/api/admin/orders/index.js";
import * as payRoute from "../../functions/api/admin/orders/[id]/pay.js";
import * as ordersRoute from "../../functions/api/orders/index.js";
import * as paymentsRoute from "../../functions/api/payments.js";
import * as verifyRoute from "../../functions/api/orders/verify-infinitepay.js";
import * as infinitepayWebhook from "../../functions/api/webhooks/infinitepay.js";
import * as nowpaymentsWebhook from "../../functions/api/webhooks/nowpayments.js";
import { cpfFrom, member, post, sessionOf, setup } from "../helpers/harness.mjs";
import { PAY_ENV, ipnSignature, providerFetch } from "../helpers/payments.mjs";

const registerRoute = await member("../../functions/api/auth/register.js");
const TOKEN = "chave-admin-dos-testes-0123456789";
const CPF = "52998224725";
const CHECK = "https://api.checkout.infinitepay.io/payment_check";
const paid = (extra = {}) => ({ status: 200, body: { success: true, paid: true, amount: 8000, paid_amount: 8000, installments: 1, capture_method: "credit_card", ...extra } });

const shipping = (overrides = {}) => ({ fullName: "Maria da Silva", cpf: CPF, birthDate: "1990-05-12", phone: "(11) 98888-7777", cep: "01310-000", street: "Avenida Paulista", number: "1000", complement: "", neighborhood: "Bela Vista", city: "São Paulo", state: "SP", ...overrides });
const product = (env, id, price = 100) =>
  env.DB
    .prepare("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, cost_brl, price_brl, pix_price_brl, supplier_url, active) VALUES (?, ?, ?, ?, ?, 30, ?, ?, ?, 1)")
    .bind(id, `SKU-${id}`, `AE-${id}`, `produto-${id}`, `Produto ${id}`, price, Math.round(price * 95) / 100, `https://supplier.example/${id}`)
    .run();
const signup = async (env, seed) => {
  const response = await registerRoute({ request: post("/api/auth/register", { name: `Cliente ${seed}`, email: `pagamento${seed}@example.com`, cpf: cpfFrom(seed), password: "senha-forte-123" }), env });
  assert.equal(response.status, 201);
  return { id: (await response.json()).user.id, cookie: sessionOf(response), cpf: cpfFrom(seed) };
};
const envWith = (handler) => {
  const providers = providerFetch(handler);
  return { env: setup({ ...PAY_ENV, ADMIN_SECRET_TOKEN: TOKEN, PAYMENT_FETCH: providers.fetchImpl }), calls: providers.calls };
};
const linkOk = () => ({ status: 200, body: { success: true, url: "https://checkout.infinitepay.io/pedido-1", slug: "SLUG-1" } });
const invoiceOk = () => ({ status: 201, body: { id: "4522625843", invoice_url: "https://nowpayments.io/payment/?iid=4522625843" } });
const place = (env, user, body) => ordersRoute.onRequestPost({ request: post("/api/orders", body, { cookie: user.cookie }), env });
const row = (env, id) => env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
const count = async (env, table) => (await env.DB.prepare(`SELECT COUNT(*) AS total FROM ${table}`).first()).total;
const webhook = (env, payload, fetchImpl) =>
  infinitepayWebhook.onRequestPost({
    request: new Request("https://mellimax.shop/api/webhooks/infinitepay", { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof payload === "string" ? payload : JSON.stringify(payload) }),
    env: { ...env, PAYMENT_FETCH: fetchImpl },
  });
const ipn = (env, payload, signature = ipnSignature(payload)) =>
  nowpaymentsWebhook.onRequestPost({
    request: new Request("https://mellimax.shop/api/webhooks/nowpayments", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(signature ? { "x-nowpayments-sig": signature } : {}) },
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    }),
    env,
  });
const adminPay = (env, id) => payRoute.onRequestPost({ request: post(`/api/admin/orders/${id}/pay`, {}, { headers: { Authorization: `Bearer ${TOKEN}` } }), env, params: { id: String(id) } });
const adminList = async (env, query) => (await adminOrdersRoute.onRequestGet({ request: new Request(`https://mellimax.shop/api/admin/orders${query}`, { headers: { Authorization: `Bearer ${TOKEN}` } }), env })).json();

async function scenario(handler = (call) => (call.url.includes("infinitepay") ? linkOk() : invoiceOk())) {
  const { env, calls } = envWith(handler);
  await product(env, 1);
  await product(env, 2, 79.9);
  env.user = await signup(env, 1);
  return { env, calls, user: env.user };
}

test("pagamentos: /api/payments informa quais formas estão configuradas sem expor nenhum segredo", async () => {
  const empty = await paymentsRoute.onRequestGet({ request: new Request("https://mellimax.shop/api/payments"), env: setup() });
  const emptyBody = await (await paymentsRoute.onRequestGet({ request: new Request("https://mellimax.shop/api/payments"), env: setup() })).json();
  assert.deepEqual(emptyBody, { methods: { pix_cora: false, infinitepay: false, crypto_nowpayments: false } });
  const full = await paymentsRoute.onRequestGet({ request: new Request("https://mellimax.shop/api/payments"), env: setup({ ...PAY_ENV }) });
  const fullText = await full.text();
  assert.deepEqual(JSON.parse(fullText), { methods: { pix_cora: true, infinitepay: true, crypto_nowpayments: true } });
  assert.equal(fullText.includes(PAY_ENV.CORA_PIX_KEY), false);
  assert.equal(full.headers.get("cache-control"), "no-store");
});

test("pix cora: pedido guarda txid e BR Code e a confirmação de 1 clique no painel marca paid com paid_at", async () => {
  const { env, user } = await scenario();
  const created = await place(env, user, { items: [{ productId: 2, qty: 1 }], paymentMethod: "pix_cora", shipping: shipping() });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).payment.txid, "MMLX00000001");
  assert.equal((await row(env, 1)).payment_txid, "MMLX00000001");
  assert.equal((await adminList(env, "?status=awaiting_payment&method=pix_cora")).orders.length, 1);

  const confirmed = await adminPay(env, 1);
  assert.equal(confirmed.status, 200, await confirmed.clone().text());
  const { order: paidOrder } = await confirmed.json();
  assert.equal(paidOrder.status, "paid");
  assert.equal(paidOrder.paymentMethod, "pix_cora");
  assert.equal(paidOrder.paymentStatus, "paid");
  assert.equal(paidOrder.paymentTxid, "MMLX00000001");
  assert.ok(paidOrder.paidAt);
  const stored = await row(env, 1);
  assert.equal(stored.status, "paid");
  assert.equal(stored.payment_status, "paid");
  assert.ok(stored.paid_at);
  assert.equal(JSON.parse(stored.payment_payload).events.at(-1).source, "manual");
  assert.equal((await adminPay(env, 1)).status, 409);
  assert.equal((await adminPay(env, 99)).status, 404);
  assert.equal((await adminList(env, "?status=awaiting_payment&method=pix_cora")).orders.length, 0);
});

test("infinitepay: o link é criado com o payload oficial, X-Api-Key, itens em centavos e dados do cliente", async () => {
  const { env, calls, user } = await scenario();
  env.INFINITEPAY_HANDLE = " $loja-teste ";
  assert.equal(infiniteHandle(env), "loja-teste");
  assert.equal(infiniteHandle({ INFINITEPAY_HANDLE: "$$" }), "");
  const response = await place(env, user, { items: [{ productId: 1, qty: 2 }, { productId: 2, qty: 1 }], paymentMethod: "infinitepay", shipping: shipping() });
  assert.equal(response.status, 201, await response.clone().text());
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.url, "https://api.checkout.infinitepay.io/links");
  assert.equal(call.method, "POST");
  assert.equal(call.headers["X-Api-Key"], PAY_ENV.INFINITEPAY_API_KEY);
  assert.equal(call.headers.Authorization, undefined);
  assert.equal(call.body.handle, "loja-teste");
  assert.equal(call.body.order_nsu, "1");
  assert.deepEqual(call.body.items, [
    { description: "Produto 1", quantity: 2, price: 10000 },
    { description: "Produto 2", quantity: 1, price: 7990 },
  ]);
  assert.equal(call.body.redirect_url, "https://mellimax.shop/pedido/confirmacao?order=1");
  assert.equal(call.body.webhook_url, "https://mellimax.shop/api/webhooks/infinitepay");
  assert.deepEqual(call.body.customer, { name: "Maria da Silva", email: "pagamento1@example.com", phone_number: "+5511988887777" });
  assert.deepEqual((({ valid_until, ...options }) => options)(call.body.options), { single_payment: true, require_delivery_address: false, payment_methods_enabled: ["credit_card", "pix"], discounts: { pix: 5 } });
  const days = (new Date(call.body.options.valid_until).getTime() - Date.now()) / 86400000;
  assert.ok(days > 6.9 && days < 7.1, String(days));
  const body = await response.json();
  assert.equal(body.payment.redirectUrl, "https://checkout.infinitepay.io/pedido-1");
  assert.equal((await row(env, 1)).payment_provider_id, "SLUG-1");
  assert.equal(JSON.stringify(body).includes(PAY_ENV.INFINITEPAY_API_KEY), false);
  assert.equal(JSON.stringify(call).includes(PAY_ENV.NOWPAYMENTS_API_KEY), false);
});

test("infinitepay: cupom Genius vira desconto distribuído nos itens e a soma continua igual ao total", async () => {
  const { env, calls, user } = await scenario();
  env.DB.prepare("INSERT INTO coupons_genius (code, user_id, cpf, discount_pct, max_uses, expires_at, active) VALUES ('GENIUS-DDDDDDDD', ?, ?, 10, 999, datetime('now', '+1 year'), 1)").bind(user.id, user.cpf).run();
  const response = await place(env, user, { items: [{ productId: 1, qty: 3 }], paymentMethod: "infinitepay", couponCode: "GENIUS-DDDDDDDD", shipping: shipping({ cpf: user.cpf }) });
  assert.equal(response.status, 201, await response.clone().text());
  assert.equal((await response.json()).total, 270);
  assert.deepEqual(calls[0].body.items, [{ description: "3 unidades de Produto 1", quantity: 1, price: 27000 }]);
  assert.equal(calls[0].body.customer.phone_number, "+5511988887777");

  assert.deepEqual(checkoutItems([{ title: "A", qty: 1, unitPriceCents: 10000 }, { title: "B", qty: 2, unitPriceCents: 3333 }], 0), [
    { description: "A", quantity: 1, price: 10000 },
    { description: "B", quantity: 2, price: 3333 },
  ]);
  const split = checkoutItems([{ title: "A", qty: 1, unitPriceCents: 10000 }, { title: "B", qty: 2, unitPriceCents: 3333 }], 1000);
  assert.deepEqual(split, [
    { description: "1 unidade de A", quantity: 1, price: 9400 },
    { description: "2 unidades de B", quantity: 1, price: 6266 },
  ]);
  assert.equal(split.reduce((sum, item) => sum + item.price, 0), 16666 - 1000);
  assert.deepEqual(checkoutItems([{ title: "A", qty: 1, unitPriceCents: 1000 }, { title: "B", qty: 1, unitPriceCents: 500 }], 1200), [
    { description: "1 unidade de A", quantity: 1, price: 200 },
    { description: "1 unidade de B", quantity: 1, price: 100 },
  ]);
  assert.deepEqual(checkoutItems([{ title: "A", qty: 1, unitPriceCents: 1 }, { title: "B", qty: 1, unitPriceCents: 10000 }], 9990), [{ description: "Pedido MeLLi Max Shop com 2 itens", quantity: 1, price: 11 }]);
  assert.equal(checkoutItems([{ title: "x".repeat(400), qty: 10, unitPriceCents: 7990 }])[0].description.length, 180);
});

test("infinitepay: só redireciona para URL https da InfinitePay e falha sem deixar pedido órfão", async () => {
  assert.equal(checkoutUrl({ url: "https://checkout.infinitepay.io/x" }), "https://checkout.infinitepay.io/x");
  assert.equal(checkoutUrl({ data: { payment_url: "https://infinitepay.io/x?y=1" } }), "https://infinitepay.io/x?y=1");
  assert.equal(checkoutUrl({ checkout_url: "http://checkout.infinitepay.io/x" }), "");
  assert.equal(checkoutUrl({ url: "https://checkout.infinitepay.io.evil.com/x" }), "");
  assert.equal(checkoutUrl({ url: "https://evil.com/x" }), "");
  assert.equal(checkoutUrl({ url: "https://infinitepay.io.evil.com/x" }), "");
  assert.equal(checkoutUrl({ success: true }), "");
  assert.equal(checkoutUrl(null), "");

  for (const [result, status] of [
    [{ status: 404, body: { success: false, error: "external_checkout_not_enabled", message: "External checkout is not enabled" } }, 502],
    [{ status: 200, body: { success: true, url: "https://evil.com/phishing" } }, 502],
    [{ status: 500, body: {} }, 502],
    [new Error("timeout"), 502],
  ]) {
    const { env, user } = await scenario(() => result);
    const response = await place(env, user, { items: [{ productId: 1, qty: 1 }], paymentMethod: "infinitepay", shipping: shipping() });
    assert.equal(response.status, status, await response.clone().text());
    const body = await response.json();
    assert.match(body.error, /Não foi possível iniciar esta forma de pagamento/);
    assert.equal(/external_checkout|evil\.com|timeout/.test(JSON.stringify(body)), false);
    assert.equal(await count(env, "orders"), 0);
    assert.equal(await count(env, "order_items"), 0);
  }
});

test("infinitepay: webhook sem confirmação do payment_check nunca marca o pedido como pago", async () => {
  const { env, user } = await scenario();
  const created = await place(env, user, { items: [{ productId: 1, qty: 1 }], paymentMethod: "infinitepay", shipping: shipping() });
  assert.equal(created.status, 201);
  const notice = { invoice_slug: "SLUG-1", amount: 10000, paid_amount: 10000, installments: 1, capture_method: "credit_card", transaction_nsu: "11111111-2222-3333-4444-555555555555", order_nsu: "1", receipt_url: "https://comprovante.example/1" };

  for (const result of [{ status: 200, body: { success: true, paid: false } }, { status: 200, body: { success: false, paid: true } }, { status: 404, body: { success: false, message: "Not found" } }, { status: 500, body: {} }, new Error("fora do ar")]) {
    const providers = providerFetch(() => result);
    const response = await webhook(env, { ...notice, transaction_nsu: `forged-${Math.random()}` }, providers.fetchImpl);
    assert.equal(response.status, 400, await response.clone().text());
    assert.equal((await response.json()).ok, false);
    assert.equal((await row(env, 1)).status, "awaiting_payment");
    assert.equal((await row(env, 1)).paid_at, null);
  }

  const providers = providerFetch(() => paid());
  const ok = await webhook(env, notice, providers.fetchImpl);
  assert.equal(ok.status, 200, await ok.clone().text());
  assert.deepEqual(await ok.json(), { ok: true, paid: true, changed: true });
  assert.equal(providers.calls.length, 1);
  assert.equal(providers.calls[0].url, CHECK);
  assert.equal(providers.calls[0].headers["X-Api-Key"], PAY_ENV.INFINITEPAY_API_KEY);
  assert.deepEqual(providers.calls[0].body, { handle: "loja-teste", order_nsu: "1", transaction_nsu: notice.transaction_nsu, slug: "SLUG-1" });
  const stored = await row(env, 1);
  assert.equal(stored.status, "paid");
  assert.equal(stored.payment_status, "paid");
  assert.equal(stored.payment_provider_id, notice.transaction_nsu);
  assert.ok(stored.paid_at);
  assert.equal(stored.total_brl, 100);

  const replay = await webhook(env, notice, providers.fetchImpl);
  assert.deepEqual(await replay.json(), { ok: true, paid: true, changed: false });
  assert.equal((await row(env, 1)).paid_at, stored.paid_at);
  assert.equal(JSON.parse((await row(env, 1)).payment_payload).events.length, 1);
});

test("infinitepay: Pix pago dentro do checkout da InfinitePay entra com os 5% OFF e handle divergente cai para a chave", async () => {
  const { env, user } = await scenario();
  await place(env, user, { items: [{ productId: 1, qty: 1 }], paymentMethod: "infinitepay", shipping: shipping() });
  const providers = providerFetch((call) => (call.body.handle ? { status: 403, body: { success: false, error: "forbidden" } } : paid({ capture_method: "pix", paid_amount: 9500 })));
  const ok = await webhook(env, { order_nsu: "1", slug: "SLUG-1", invoice_slug: "SLUG-1", transaction_nsu: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }, providers.fetchImpl);
  assert.deepEqual(await ok.json(), { ok: true, paid: true, changed: true });
  assert.equal(providers.calls.length, 2);
  assert.equal("handle" in providers.calls[1].body, false);
  const stored = await row(env, 1);
  assert.equal(stored.status, "paid");
  assert.equal(stored.total_brl, 95);
  assert.equal(stored.discount_brl, 5);
  assert.equal(stored.discount_pix_brl, 5);
  assert.equal(stored.subtotal_brl, 100);
});

test("infinitepay: webhook inválido, de pedido desconhecido ou de outra forma de pagamento não muda nada", async () => {
  const { env, user } = await scenario();
  await place(env, user, { items: [{ productId: 1, qty: 1 }], paymentMethod: "infinitepay", shipping: shipping() });
  await place(env, user, { items: [{ productId: 2, qty: 1 }], paymentMethod: "pix_cora", shipping: shipping() });
  const providers = providerFetch(() => paid());
  const before = JSON.stringify([await row(env, 1), await row(env, 2)]);

  assert.equal((await webhook(env, "{quebrado", providers.fetchImpl)).status, 400);
  assert.equal((await webhook(env, [1, 2], providers.fetchImpl)).status, 400);
  assert.equal((await webhook(env, {}, providers.fetchImpl)).status, 400);
  assert.equal((await webhook(env, { order_nsu: "abc" }, providers.fetchImpl)).status, 400);
  assert.equal((await webhook(env, { order_nsu: "1" }, providers.fetchImpl)).status, 400);
  assert.equal((await webhook(env, { order_nsu: "1", transaction_nsu: "x y", slug: "SLUG-1" }, providers.fetchImpl)).status, 400);
  assert.equal((await webhook(env, { order_nsu: "99", transaction_nsu: "t", slug: "s" }, providers.fetchImpl)).status, 200);
  assert.deepEqual(await (await webhook(env, { order_nsu: "2", transaction_nsu: "t", slug: "s" }, providers.fetchImpl)).json(), { ok: false, reason: "pedido" });
  assert.equal(providers.calls.length, 0);
  assert.equal(JSON.stringify([await row(env, 1), await row(env, 2)]), before);
});

test("infinitepay: a volta do cliente verifica no payment_check e só o dono do pedido consegue consultar", async () => {
  const { env, user } = await scenario();
  await place(env, user, { items: [{ productId: 1, qty: 1 }], paymentMethod: "infinitepay", shipping: shipping() });
  await place(env, user, { items: [{ productId: 2, qty: 1 }], paymentMethod: "pix_cora", shipping: shipping() });
  const stranger = await signup(env, 2);
  const verify = (session, body, fetchImpl) =>
    verifyRoute.onRequestPost({ request: post("/api/orders/verify-infinitepay", body, { cookie: session }), env: { ...env, PAYMENT_FETCH: fetchImpl } });
  const body = { orderId: 1, transactionNsu: "11111111-2222-3333-4444-555555555555", slug: "SLUG-1", captureMethod: "credit_card", receiptUrl: "https://comprovante.example/1" };

  assert.equal((await verify(null, body, providerFetch(() => paid()).fetchImpl)).status, 401);
  assert.equal((await verify(stranger.cookie, body, providerFetch(() => paid()).fetchImpl)).status, 404);
  assert.equal((await verify(user.cookie, { ...body, orderId: 2 }, providerFetch(() => paid()).fetchImpl)).status, 409);
  assert.equal((await verify(user.cookie, { ...body, orderId: "abc" }, providerFetch(() => paid()).fetchImpl)).status, 400);

  const pending = await verify(user.cookie, body, providerFetch(() => ({ status: 200, body: { success: true, paid: false } })).fetchImpl);
  assert.equal(pending.status, 200);
  const pendingBody = await pending.json();
  assert.deepEqual(Object.keys(pendingBody).sort(), ["checked", "order", "paid"]);
  assert.equal(pendingBody.paid, false);
  assert.equal(pendingBody.checked, true);
  assert.equal(pendingBody.order.status, "awaiting_payment");
  assert.equal(pendingBody.order.payment.url, "https://checkout.infinitepay.io/pedido-1");
  assert.equal((await row(env, 1)).status, "awaiting_payment");

  const missing = await verify(user.cookie, { orderId: 1 }, providerFetch(() => paid()).fetchImpl);
  const missingBody = await missing.json();
  assert.deepEqual(Object.keys(missingBody).sort(), ["checked", "order", "paid"]);
  assert.equal(missingBody.paid, false);
  assert.equal(missingBody.checked, false);

  const offline = await verify(user.cookie, body, providerFetch(() => new Error("fora")).fetchImpl);
  assert.equal(offline.status, 502);

  const confirmed = await verify(user.cookie, body, providerFetch(() => paid()).fetchImpl);
  assert.equal(confirmed.status, 200);
  const result = await confirmed.json();
  assert.equal(result.paid, true);
  assert.equal(result.checked, true);
  assert.equal(result.order.status, "paid");
  assert.equal(result.order.payment.url, null);
  assert.equal((await row(env, 1)).status, "paid");
});

test("nowpayments: a invoice vai com o total em BRL com 5% OFF e os URLs de retorno e de IPN", async () => {
  const { env, calls, user } = await scenario();
  const response = await place(env, user, { items: [{ productId: 2, qty: 2 }], paymentMethod: "crypto_nowpayments", shipping: shipping() });
  assert.equal(response.status, 201, await response.clone().text());
  const body = await response.json();
  assert.equal(body.total, 151.81);
  assert.equal(body.payment.redirectUrl, "https://nowpayments.io/payment/?iid=4522625843");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.nowpayments.io/v1/invoice");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].headers["x-api-key"], PAY_ENV.NOWPAYMENTS_API_KEY);
  assert.deepEqual(calls[0].body, {
    price_amount: 151.81,
    price_currency: "brl",
    order_id: "1",
    order_description: "Pedido 1 - MeLLi Max Shop",
    ipn_callback_url: "https://mellimax.shop/api/webhooks/nowpayments",
    success_url: "https://mellimax.shop/pedido/confirmacao?order=1&provider=nowpayments",
    cancel_url: "https://mellimax.shop/checkout?canceled=1",
  });
  assert.equal((await row(env, 1)).payment_provider_id, "4522625843");
  assert.equal(JSON.stringify(body).includes(PAY_ENV.NOWPAYMENTS_IPN_SECRET), false);
  assert.equal(JSON.stringify(calls[0]).includes(PAY_ENV.INFINITEPAY_API_KEY), false);

  const { env: broken, user: client } = await scenario(() => ({ status: 400, body: { code: "currency_not_found", message: "brl is not supported" } }));
  const failed = await place(broken, client, { items: [{ productId: 1, qty: 1 }], paymentMethod: "crypto_nowpayments", shipping: shipping() });
  assert.equal(failed.status, 502);
  assert.equal(/currency_not_found|brl/.test(await failed.text()), false);
  assert.equal(await count(broken, "orders"), 0);
});

test("nowpayments: IPN com assinatura válida confirma o pedido uma única vez e sem assinatura nada muda", async () => {
  const { env, user } = await scenario();
  env.DB.prepare("INSERT INTO coupons_genius (code, user_id, cpf, discount_pct, max_uses, expires_at, active) VALUES ('GENIUS-EEEEEEEE', ?, ?, 10, 999, datetime('now', '+1 year'), 1)").bind(user.id, user.cpf).run();
  const created = await place(env, user, { items: [{ productId: 1, qty: 1 }], paymentMethod: "crypto_nowpayments", couponCode: "GENIUS-EEEEEEEE", shipping: shipping({ cpf: user.cpf }) });
  assert.equal(created.status, 201, await created.clone().text());
  assert.equal((await created.json()).total, 85.5);
  const notice = { payment_id: 987654321, invoice_id: "4522625843", payment_status: "finished", price_amount: 85.5, price_currency: "brl", pay_currency: "usdc", order_id: "1", order_description: "Pedido 1 - MeLLi Max Shop", actually_paid: 85.5, fee: { currency: "usdc", depositFee: 0.1, withdrawalFee: 0, serviceFee: 0 } };

  for (const [response, status] of [
    [await ipn(env, notice, "0".repeat(128)), 401],
    [await ipn(env, notice, null), 401],
    [await ipn(env, notice, ipnSignature(notice, "segredo-errado-0123456789abcdef")), 401],
    [await ipn(env, JSON.stringify({ ...notice, actually_paid: 0.01 }), ipnSignature(notice)), 401],
    [await ipn({ ...env, NOWPAYMENTS_IPN_SECRET: "" }, notice), 401],
  ]) {
    assert.equal(response.status, status, await response.clone().text());
    assert.equal((await response.json()).ok, false);
    assert.equal((await row(env, 1)).status, "awaiting_payment");
    assert.equal((await row(env, 1)).payment_status, "awaiting");
    assert.equal((await env.DB.prepare("SELECT used_count FROM coupons_genius WHERE code = 'GENIUS-EEEEEEEE'").first()).used_count, 0);
  }

  const ok = await ipn(env, { ...notice, fee: notice.fee, order_description: notice.order_description, payment_status: "finished" });
  assert.equal(ok.status, 200, await ok.clone().text());
  assert.deepEqual(await ok.json(), { ok: true, paid: true, changed: true });
  const stored = await row(env, 1);
  assert.equal(stored.status, "paid");
  assert.equal(stored.payment_status, "paid");
  assert.equal(stored.payment_provider_id, "987654321");
  assert.ok(stored.paid_at);
  const coupon = await env.DB.prepare("SELECT used_count FROM coupons_genius WHERE code = 'GENIUS-EEEEEEEE'").first();
  assert.equal(coupon.used_count, 1);

  const replay = await ipn(env, { ...notice, payment_status: "confirmed" });
  assert.deepEqual(await replay.json(), { ok: true, paid: true, changed: false });
  assert.equal((await row(env, 1)).paid_at, stored.paid_at);
  assert.equal((await env.DB.prepare("SELECT used_count FROM coupons_genius WHERE code = 'GENIUS-EEEEEEEE'").first()).used_count, 1);
});

test("nowpayments: parcial, falha e expiração ficam no status do pagamento e nunca regridem pedido já pago", async () => {
  const { env, user } = await scenario();
  await place(env, user, { items: [{ productId: 1, qty: 1 }], paymentMethod: "crypto_nowpayments", shipping: shipping() });
  const base = { payment_id: 42, invoice_id: "4522625843", order_id: "1", price_amount: 95, price_currency: "brl", pay_currency: "btc" };
  const paymentStatus = async () => (await row(env, 1)).payment_status;
  const events = async () => JSON.parse((await row(env, 1)).payment_payload).events.map((event) => event.status);

  const partial = await ipn(env, { ...base, payment_status: "partially_paid", actually_paid: 10 });
  assert.deepEqual(await partial.json(), { ok: true, paid: false, paymentStatus: "partially_paid" });
  assert.equal(await paymentStatus(), "partially_paid");
  assert.equal((await row(env, 1)).status, "awaiting_payment");
  assert.equal(JSON.parse((await row(env, 1)).payment_payload).events.at(-1).paidAmount, 10);
  await ipn(env, { ...base, payment_status: "partially_paid", actually_paid: 10 });
  assert.deepEqual(await events(), ["partially_paid"]);

  await ipn(env, { ...base, payment_status: "failed" });
  assert.equal(await paymentStatus(), "failed");
  assert.equal((await row(env, 1)).status, "awaiting_payment");

  await ipn(env, { ...base, payment_status: "waiting" });
  assert.equal(await paymentStatus(), "failed");
  await ipn(env, { ...base, payment_status: "confirming" });
  assert.equal(await paymentStatus(), "failed");
  assert.deepEqual(await events(), ["partially_paid", "failed", "waiting", "confirming"]);

  await ipn(env, { ...base, payment_status: "finished", actually_paid: 95 });
  assert.equal((await row(env, 1)).status, "paid");
  assert.equal(await paymentStatus(), "paid");

  for (const status of ["expired", "failed", "waiting", "partially_paid", "confirming", "sending", "finished"]) {
    await ipn(env, { ...base, payment_status: status });
    assert.equal((await row(env, 1)).status, "paid", status);
    assert.equal(await paymentStatus(), "paid", status);
  }
  await ipn(env, { ...base, payment_status: "refunded" });
  assert.equal((await row(env, 1)).status, "cancelled");
  assert.equal(await paymentStatus(), "refunded");
  await ipn(env, { ...base, payment_status: "expired" });
  assert.equal(await paymentStatus(), "refunded");
  assert.equal((await row(env, 1)).paid_at != null, true);
});

test("nowpayments: IPN de pedido desconhecido ou de outra forma de pagamento é ignorado", async () => {
  const { env, user } = await scenario();
  await place(env, user, { items: [{ productId: 1, qty: 1 }], paymentMethod: "infinitepay", shipping: shipping() });
  const before = JSON.stringify(await row(env, 1));
  const notice = { payment_id: 1, payment_status: "finished", order_id: "1" };
  assert.deepEqual(await (await ipn(env, notice)).json(), { ok: false, reason: "pedido" });
  assert.equal((await ipn(env, { ...notice, order_id: "999" })).status, 200);
  assert.equal((await ipn(env, { ...notice, order_id: "abc" })).status, 400);
  assert.equal((await ipn(env, { payment_status: "finished" })).status, 400);
  assert.equal((await ipn(env, JSON.stringify([notice]))).status, 401);
  assert.equal(JSON.stringify(await row(env, 1)), before);
  assert.equal((await nowpaymentsWebhook.onRequestPost({ request: new Request("https://mellimax.shop/api/webhooks/nowpayments", { method: "POST", body: "x".repeat(40000) }), env })).status, 413);
});
