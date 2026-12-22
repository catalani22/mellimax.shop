import test from "node:test";
import assert from "node:assert/strict";
import { findAdminOrder } from "../../functions/api/_lib/admin.js";
import { cleanVariantLabel, cleanVariantSku, normalizeItems } from "../../functions/api/_lib/orders.js";
import * as ordersRoute from "../../functions/api/orders/index.js";
import * as orderRoute from "../../functions/api/orders/[id].js";
import { cpfFrom, get, member, post, sessionOf, setup } from "../helpers/harness.mjs";
import { PAY_ENV } from "../helpers/payments.mjs";

const registerRoute = await member("../../functions/api/auth/register.js");

const product = (env, id) =>
  env.DB.prepare(
    "INSERT INTO products (id, sku, aliexpress_item_id, slug, title, cost_brl, price_brl, pix_price_brl, supplier_url, active) VALUES (?, ?, ?, ?, ?, 30, 100, 95, 'https://supplier.example/1', 1)",
  )
    .bind(id, `SKU-${id}`, `AE-${id}`, `produto-${id}`, `Produto ${id}`)
    .run();

const shipping = () => ({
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
});

test("variação no pedido: o carrinho manda a variação, ela é sanitizada, separada por combinação e gravada no item", async () => {
  const env = setup({ ...PAY_ENV });
  await product(env, 1);
  const response = await registerRoute({
    request: post("/api/auth/register", { name: "Cliente Variação", email: "variacao@example.com", cpf: cpfFrom(77), password: "senha-forte-123" }),
    env,
  });
  assert.equal(response.status, 201);
  const cookie = sessionOf(response);

  assert.equal(cleanVariantLabel('  Cor: <b>Preto</b>\n"Tamanho" M  '), "Cor: Preto Tamanho M", "tags, aspas e quebras de linha saem");
  assert.equal(cleanVariantLabel("x".repeat(200)).length, 80);
  assert.equal(cleanVariantSku("OPT-12"), "OPT-12");
  assert.equal(cleanVariantSku("OPT 12; DROP TABLE orders"), "");
  assert.equal(cleanVariantSku(42), "");

  const items = normalizeItems([
    { productId: 1, qty: 1, variantLabel: "Cor: Preto; Tamanho: M", variantSku: "OPT-2" },
    { productId: 1, qty: 2, variantLabel: "Cor: Preto; Tamanho: M", variantSku: "OPT-2" },
    { productId: 1, qty: 1, variantLabel: "Cor: Branco", variantSku: "OPT-3" },
    { productId: 1, qty: 1, variantLabel: "<script>alert(1)</script>Rosa", variantSku: "não é sku" },
    { productId: 1, qty: 1 },
  ]);
  assert.deepEqual(items, [
    { productId: 1, qty: 3, variantSku: "OPT-2", variantLabel: "Cor: Preto; Tamanho: M" },
    { productId: 1, qty: 1, variantSku: "OPT-3", variantLabel: "Cor: Branco" },
    { productId: 1, qty: 1, variantSku: "", variantLabel: "alert(1) Rosa" },
    { productId: 1, qty: 1, variantSku: "", variantLabel: "" },
  ]);

  const created = await ordersRoute.onRequestPost({
    request: post("/api/orders", { items, paymentMethod: "pix_cora", shipping: shipping() }, { cookie }),
    env,
  });
  assert.equal(created.status, 201);
  const { orderId } = await created.json();
  const rows = (await env.DB.prepare("SELECT qty, variant_label, variant_sku FROM order_items WHERE order_id = ? ORDER BY id").bind(orderId).all()).results;
  assert.deepEqual(
    rows.map((row) => ({ ...row })),
    [
      { qty: 3, variant_label: "Cor: Preto; Tamanho: M", variant_sku: "OPT-2" },
      { qty: 1, variant_label: "Cor: Branco", variant_sku: "OPT-3" },
      { qty: 1, variant_label: "alert(1) Rosa", variant_sku: "" },
      { qty: 1, variant_label: "", variant_sku: "" },
    ],
  );
  const detail = await orderRoute.onRequestGet({ request: get("/api/orders", { cookie }), env, params: { id: String(orderId) } });
  assert.equal(detail.status, 200);
  const data = await detail.json();
  assert.deepEqual(
    data.order.items.map((item) => [item.variantLabel, item.variantSku, item.total]),
    [
      ["Cor: Preto; Tamanho: M", "OPT-2", 300],
      ["Cor: Branco", "OPT-3", 100],
      ["alert(1) Rosa", "", 100],
      ["", "", 100],
    ],
  );
  const list = await ordersRoute.onRequestGet({ request: get("/api/orders", { cookie }), env });
  assert.equal((await list.json()).orders[0].items[0].variantLabel, "Cor: Preto; Tamanho: M");
  const admin = await findAdminOrder(env.DB, orderId);
  assert.deepEqual(
    admin.items.map((item) => [item.variantLabel, item.variantSku]),
    [
      ["Cor: Preto; Tamanho: M", "OPT-2"],
      ["Cor: Branco", "OPT-3"],
      ["alert(1) Rosa", ""],
      ["", ""],
    ],
  );
  assert.equal(/<|>/.test(JSON.stringify(data.order.items)), false, "nenhuma tag chega ao cliente");
});
