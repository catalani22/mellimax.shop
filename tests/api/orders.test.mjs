import test from "node:test";
import assert from "node:assert/strict";
import { createSession } from "../../functions/api/_lib/auth.js";
import { PAYMENT_METHODS } from "../../functions/api/_lib/orders.js";
import * as ordersRoute from "../../functions/api/orders/index.js";
import * as orderRoute from "../../functions/api/orders/[id].js";
import { cpfFrom, get, member, post, sessionOf, setup } from "../helpers/harness.mjs";

const registerRoute = await member("../../functions/api/auth/register.js");

const CPF = "52998224725";
const pick = ({ subtotal, couponDiscount, paymentDiscount, total, paymentMethod }) => ({ subtotal, couponDiscount, paymentDiscount, total, paymentMethod });

const product = (env, id, price = 100, active = 1) =>
  env.DB.prepare(
    "INSERT INTO products (id, sku, aliexpress_item_id, slug, title, cost_brl, price_brl, pix_price_brl, supplier_url, active) VALUES (?, ?, ?, ?, ?, 30, ?, ?, ?, ?)",
  )
    .bind(id, `SKU-${id}`, `AE-${id}`, `produto-${id}`, `Produto ${id}`, price, Math.round(price * 95) / 100, `https://supplier.example/${id}`, active)
    .run();

const grantCoupon = (env, user, percent, code) =>
  env.DB.prepare("INSERT INTO coupons_genius (code, user_id, cpf, discount_pct, max_uses, expires_at, active) VALUES (?, ?, ?, ?, 999, datetime('now', '+1 year'), 1)")
    .bind(code, user.id, user.cpf, percent)
    .run();

const signup = async (env, seed) => {
  const response = await registerRoute({
    request: post("/api/auth/register", { name: `Cliente ${seed}`, email: `pedido${seed}@example.com`, cpf: cpfFrom(seed), password: "senha-forte-123" }),
    env,
  });
  assert.equal(response.status, 201);
  const data = await response.json();
  return { id: data.user.id, cookie: sessionOf(response), cpf: cpfFrom(seed) };
};

const shipping = (overrides = {}) => ({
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
  ...overrides,
});

const payload = (items, overrides = {}) => ({ items, paymentMethod: "pix", shipping: shipping(), ...overrides });
const session = (user) => ({ cookie: user?.cookie });
const place = (env, user, body) => ordersRoute.onRequestPost({ request: post("/api/orders", body, session(user)), env });
const list = (env, user) => ordersRoute.onRequestGet({ request: get("/api/orders", session(user)), env });
const detail = (env, user, id) => orderRoute.onRequestGet({ request: get("/api/orders", session(user)), env, params: { id } });
const count = async (env, table) => (await env.DB.prepare(`SELECT COUNT(*) AS total FROM ${table}`).first()).total;

test("orders: criar, listar e detalhar exigem login", async () => {
  const env = setup();
  await product(env, 1);
  assert.equal((await place(env, null, payload([{ productId: 1, qty: 1 }]))).status, 401);
  assert.equal((await list(env, null)).status, 401);
  assert.equal((await detail(env, null, "1")).status, 401);
  const forged = await createSession(env.AUTH_SECRET, 999, 0);
  assert.equal((await list(env, { cookie: `mm_session=${forged}` })).status, 401);
});

test("orders: cria pedido pending com precos do servidor e snapshot dos itens", async () => {
  const env = setup();
  await product(env, 1, 100);
  await product(env, 2, 79.9);
  const user = await signup(env, 1);
  const response = await place(env, user, payload([{ productId: 1, qty: 2, price: 1, title: "Hacker" }, { productId: 2, qty: 1 }]));
  assert.equal(response.status, 201, await response.clone().text());
  assert.deepEqual(await response.json(), {
    orderId: 1,
    status: "pending",
    subtotal: 279.9,
    couponDiscount: 0,
    paymentDiscount: 14,
    total: 265.9,
    paymentMethod: "pix",
  });

  const order = await env.DB.prepare("SELECT * FROM orders WHERE id = 1").first();
  assert.equal(order.user_id, user.id);
  assert.equal(order.status, "pending");
  assert.equal(order.payment_method, "pix");
  assert.equal(order.subtotal_brl, 279.9);
  assert.equal(order.discount_genius_brl, 0);
  assert.equal(order.discount_pix_brl, 14);
  assert.equal(order.total_brl, 265.9);
  assert.equal(order.cpf, CPF);
  assert.equal(order.coupon_code, "");
  assert.equal(order.paid_at, null);
  assert.deepEqual(JSON.parse(order.shipping_address_json), {
    fullName: "Maria da Silva",
    cpf: CPF,
    birthDate: "1990-05-12",
    phone: "11988887777",
    cep: "01310000",
    street: "Avenida Paulista",
    number: "1000",
    neighborhood: "Bela Vista",
    city: "São Paulo",
    state: "SP",
    complement: "Sem complemento",
  });

  const items = (await env.DB.prepare("SELECT * FROM order_items WHERE order_id = 1 ORDER BY id").all()).results;
  assert.deepEqual(
    items.map((item) => [item.product_id, item.sku, item.title, item.qty, item.unit_price_brl, item.supplier_url]),
    [
      [1, "SKU-1", "Produto 1", 2, 100, "https://supplier.example/1"],
      [2, "SKU-2", "Produto 2", 1, 79.9, "https://supplier.example/2"],
    ],
  );
});

test("orders: forma de pagamento define o desconto e o cupom Genius soma com Pix e Cripto", async () => {
  const env = setup();
  await product(env, 1, 100);
  const user = await signup(env, 1);
  grantCoupon(env, user, 20, "GENIUS-BBBBBBBB");
  const ownShipping = shipping({ cpf: user.cpf });

  const card = await place(env, user, payload([{ productId: 1, qty: 1 }], { paymentMethod: "card", couponCode: "genius bbbbbbbb", shipping: ownShipping }));
  assert.equal(card.status, 201, await card.clone().text());
  assert.deepEqual(pick(await card.json()), { subtotal: 100, couponDiscount: 20, paymentDiscount: 0, total: 80, paymentMethod: "card" });

  const pix = await place(env, user, payload([{ productId: 1, qty: 1 }], { paymentMethod: "pix", couponCode: "GENIUS-BBBBBBBB", shipping: ownShipping }));
  assert.equal(pix.status, 201, await pix.clone().text());
  assert.deepEqual(pick(await pix.json()), { subtotal: 100, couponDiscount: 20, paymentDiscount: 4, total: 76, paymentMethod: "pix" });

  const crypto = await place(env, user, payload([{ productId: 1, qty: 2 }], { paymentMethod: "crypto" }));
  assert.equal(crypto.status, 201, await crypto.clone().text());
  assert.deepEqual(pick(await crypto.json()), { subtotal: 200, couponDiscount: 0, paymentDiscount: 10, total: 190, paymentMethod: "crypto" });

  const stored = await env.DB.prepare("SELECT coupon_code, discount_genius_brl, discount_pix_brl, total_brl FROM orders WHERE id = 2").first();
  assert.deepEqual(stored, { coupon_code: "GENIUS-BBBBBBBB", discount_genius_brl: 20, discount_pix_brl: 4, total_brl: 76 });

  const coupon = await env.DB.prepare("SELECT used_count, active FROM coupons_genius WHERE code = 'GENIUS-BBBBBBBB'").first();
  assert.deepEqual(coupon, { used_count: 0, active: 1 });
  const events = (await env.DB.prepare("SELECT event FROM coupon_events WHERE coupon_code = 'GENIUS-BBBBBBBB'").all()).results.map((row) => row.event);
  assert.deepEqual(events, ["validated", "validated"]);
  assert.deepEqual(PAYMENT_METHODS, ["pix", "card", "crypto"]);
});

test("orders: recusa carrinho, pagamento e entrega invalidos", async () => {
  const env = setup();
  await product(env, 1);
  const user = await signup(env, 1);
  const cases = [
    [payload([]), "Seu carrinho está vazio."],
    [payload([{ productId: 1, qty: 0 }]), "Carrinho inválido."],
    [payload([{ productId: "1", qty: 1 }]), "Carrinho inválido."],
    [payload([{ productId: 1, qty: 1.5 }]), "Carrinho inválido."],
    [payload([{ qty: 1 }]), "Carrinho inválido."],
    [payload([{ productId: 1, qty: 1 }], { paymentMethod: "boleto" }), "Forma de pagamento inválida."],
    [payload([{ productId: 1, qty: 1 }], { shipping: undefined }), "Informe os dados de entrega."],
    [payload([{ productId: 1, qty: 1 }], { shipping: shipping({ birthDate: "" }) }), "data de nascimento."],
    [payload([{ productId: 1, qty: 1 }], { shipping: shipping({ birthDate: "2050-01-01" }) }), "data de nascimento."],
    [payload([{ productId: 1, qty: 1 }], { shipping: shipping({ cpf: "111.111.111-11" }) }), "CPF válido."],
    [payload([{ productId: 1, qty: 1 }], { shipping: shipping({ phone: "" }) }), "telefone com DDD."],
    [payload([{ productId: 1, qty: 1 }], { shipping: shipping({ number: "" }) }), "Informe o número."],
    [payload([{ productId: 1, qty: 1 }], { shipping: shipping({ state: "XX" }) }), "Informe o estado \\(UF\\)."],
    [payload([{ productId: 1, qty: 1 }], { shipping: shipping({ fullName: "M" }) }), "nome completo"],
    [payload([{ productId: 1, qty: 1 }], { shipping: { fullName: "Maria da Silva" } }), "endereço de entrega completo."],
  ];
  for (const [body, message] of cases) {
    const response = await place(env, user, body);
    assert.equal(response.status, 400, `${message}: ${await response.clone().text()}`);
    assert.match((await response.json()).error, new RegExp(message));
  }
  const many = await place(env, user, payload(Array.from({ length: 21 }, (_, index) => ({ productId: index + 1, qty: 1 }))));
  assert.equal(many.status, 400);
  assert.match((await many.json()).error, /no máximo 20 produtos/);
  const missing = await place(env, user, payload([{ productId: 1, qty: 1 }, { productId: 2, qty: 1 }]));
  assert.equal(missing.status, 409);
  assert.deepEqual((await missing.json()).unavailable, [2]);
  assert.equal(await count(env, "orders"), 0);
});

test("orders: complemento digitado e preservado no pedido", async () => {
  const env = setup();
  await product(env, 1);
  const user = await signup(env, 1);
  const response = await place(env, user, payload([{ productId: 1, qty: 1 }], { shipping: shipping({ complement: "  apto   12, bloco B " }) }));
  assert.equal(response.status, 201, await response.clone().text());
  const stored = await env.DB.prepare("SELECT shipping_address_json FROM orders WHERE id = 1").first();
  assert.equal(JSON.parse(stored.shipping_address_json).complement, "apto 12, bloco B");
});

test("orders: quantidades repetidas do mesmo produto se somam e ficam limitadas a 10", async () => {
  const env = setup();
  await product(env, 1, 79.9);
  const user = await signup(env, 1);
  const response = await place(env, user, payload([{ productId: 1, qty: 6 }, { productId: 1, qty: 6 }], { paymentMethod: "card" }));
  assert.equal(response.status, 201, await response.clone().text());
  assert.equal((await response.json()).total, 799);
  assert.deepEqual((await env.DB.prepare("SELECT qty, unit_price_brl FROM order_items").all()).results, [{ qty: 10, unit_price_brl: 79.9 }]);
});

test("orders: produto inativo ou inexistente devolve 409 com a lista e nao grava pedido", async () => {
  const env = setup();
  await product(env, 1);
  await product(env, 2, 100, 0);
  const user = await signup(env, 1);
  const response = await place(env, user, payload([{ productId: 1, qty: 1 }, { productId: 2, qty: 1 }, { productId: 3, qty: 1 }]));
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.match(body.error, /não estão mais disponíveis/);
  assert.deepEqual(body.unavailable, [2, 3]);
  assert.equal(await count(env, "orders"), 0);
});

test("orders: preco diferente do mostrado ao cliente devolve 409 com os valores atuais", async () => {
  const env = setup();
  await product(env, 1, 100);
  const user = await signup(env, 1);
  const response = await place(env, user, payload([{ productId: 1, qty: 2 }], { expectedSubtotal: 150 }));
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.priceChanged, true);
  assert.equal(body.subtotal, 200);
  assert.deepEqual(body.items, [{ productId: 1, unitPrice: 100 }]);
  assert.equal(await count(env, "orders"), 0);
  const ok = await place(env, user, payload([{ productId: 1, qty: 2 }], { expectedSubtotal: 200 }));
  assert.equal(ok.status, 201, await ok.clone().text());
});

test("orders: cupom invalido, de outra conta ou com CPF diferente da conta e recusado", async () => {
  const env = setup();
  await product(env, 1);
  const owner = await signup(env, 1);
  const other = await signup(env, 2);
  grantCoupon(env, other, 15, "GENIUS-CCCCCCCC");

  const foreign = await place(env, owner, payload([{ productId: 1, qty: 1 }], { couponCode: "GENIUS-CCCCCCCC" }));
  assert.equal(foreign.status, 422);
  assert.match((await foreign.json()).error, /outra conta/);

  const garbage = await place(env, owner, payload([{ productId: 1, qty: 1 }], { couponCode: "GENIUS-ZZZZZZZZ" }));
  assert.equal(garbage.status, 422);
  assert.match((await garbage.json()).error, /Cupom inválido/);

  const wrongCpf = await place(env, other, payload([{ productId: 1, qty: 1 }], { couponCode: "GENIUS-CCCCCCCC", shipping: shipping({ cpf: CPF }) }));
  assert.equal(wrongCpf.status, 422);
  assert.match((await wrongCpf.json()).error, /CPF da sua conta/);

  const own = await place(env, other, payload([{ productId: 1, qty: 1 }], { couponCode: "GENIUS-CCCCCCCC", shipping: shipping({ cpf: other.cpf }) }));
  assert.equal(own.status, 201, await own.clone().text());
  assert.deepEqual(pick(await own.json()), { subtotal: 100, couponDiscount: 15, paymentDiscount: 4.25, total: 80.75, paymentMethod: "pix" });
  assert.equal(await count(env, "orders"), 1);
});

test("orders: lista e detalhe mostram somente os pedidos do dono", async () => {
  const env = setup();
  await product(env, 1, 100);
  await product(env, 2, 79.9);
  const maria = await signup(env, 1);
  const bia = await signup(env, 2);
  assert.deepEqual((await (await list(env, maria)).json()).orders, []);

  assert.equal((await place(env, maria, payload([{ productId: 1, qty: 1 }], { paymentMethod: "card", shipping: shipping({ complement: "casa 2" }) }))).status, 201);
  assert.equal((await place(env, maria, payload([{ productId: 1, qty: 1 }, { productId: 2, qty: 3 }]))).status, 201);
  assert.equal((await place(env, bia, payload([{ productId: 2, qty: 1 }]))).status, 201);

  const mine = (await (await list(env, maria)).json()).orders;
  assert.deepEqual(
    mine.map((order) => order.id),
    [2, 1],
  );
  assert.equal(mine[1].shipping, null);
  assert.deepEqual(
    mine.map((order) => [order.status, order.paymentMethod, order.subtotal, order.paymentDiscount, order.total, order.couponCode]),
    [
      ["pending", "pix", 339.7, 16.99, 322.71, ""],
      ["pending", "card", 100, 0, 100, ""],
    ],
  );
  assert.deepEqual(mine[0].items, [
    { productId: 1, sku: "SKU-1", title: "Produto 1", qty: 1, unitPrice: 100, total: 100 },
    { productId: 2, sku: "SKU-2", title: "Produto 2", qty: 3, unitPrice: 79.9, total: 239.7 },
  ]);
  assert.equal(typeof mine[0].createdAt, "string");
  assert.equal(mine[0].paidAt, null);

  const full = await detail(env, maria, "1");
  assert.equal(full.status, 200);
  const order = (await full.json()).order;
  assert.equal(order.id, 1);
  assert.equal(order.shipping.complement, "casa 2");
  assert.equal(order.shipping.fullName, "Maria da Silva");
  assert.deepEqual(order.items, [{ productId: 1, sku: "SKU-1", title: "Produto 1", qty: 1, unitPrice: 100, total: 100 }]);

  assert.equal((await detail(env, bia, "1")).status, 404);
  assert.equal((await detail(env, bia, "abc")).status, 404);
  assert.equal((await detail(env, bia, "1 OR 1=1")).status, 404);
  assert.equal((await detail(env, maria, "999")).status, 404);
  assert.equal((await (await list(env, bia)).json()).orders.length, 1);
});

test("orders: limite de 20 pedidos por hora por conta", async () => {
  const env = setup();
  await product(env, 1);
  const user = await signup(env, 1);
  let last = null;
  for (let index = 0; index < 21; index++) last = await place(env, user, payload([{ productId: 1, qty: 1 }]));
  assert.equal(last.status, 429);
  assert.match((await last.json()).error, /Muitos pedidos/);
  assert.equal(await count(env, "orders"), 20);
  assert.equal(await count(env, "order_items"), 20);
});
