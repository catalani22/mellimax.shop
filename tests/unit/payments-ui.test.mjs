import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PAYMENT_METHODS } from "../../functions/api/_lib/payments.js";
import { PAYMENT_DISCOUNTS, priceBreakdown } from "../../src/lib/geniusRules.js";
import { loadJsx } from "../helpers/jsx.mjs";

const { PAYMENT_LABELS, PAYMENT_OPTIONS, PAYMENT_STATUS, isHostedPayment, paymentLabel, paymentStatusLabel, statusLabel } = await loadJsx("src/lib/orders.js");

const ROOT = path.resolve(new URL("../..", import.meta.url).pathname);
const sourceFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sourceFiles(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
const words = (badge) => badge.split("·").map((part) => part.trim().split(/\s+/).length);

test("pagamentos: três formas na ordem de prioridade, com selos de 2 a 3 palavras e os descontos certos", () => {
  assert.deepEqual(PAYMENT_OPTIONS.map((option) => option.id), ["pix_cora", "infinitepay", "crypto_nowpayments"]);
  assert.deepEqual(PAYMENT_METHODS, PAYMENT_OPTIONS.map((option) => option.id));
  assert.deepEqual(
    PAYMENT_OPTIONS.map((option) => [option.label, option.badge]),
    [
      ["Pix", "5% OFF · Instantâneo"],
      ["InfinitePay", "Até 12x · Aprovação rápida"],
      ["NOWPayments", "5% OFF · BTC / USDC"],
    ],
  );
  for (const option of PAYMENT_OPTIONS) {
    assert.ok(option.badge.length <= 30 && words(option.badge).length === 2, option.badge);
    assert.ok(option.note.length > 20 && option.note.length <= 140, option.note);
  }
  for (const option of PAYMENT_OPTIONS) {
    assert.equal(/Cora/.test(option.label), false, "o banco que recebe o Pix não aparece no rótulo da forma de pagamento");
    for (const image of [option.logo, ...option.marks]) {
      assert.match(image.src, /^\/brand\/payments\/[a-z0-9.-]+$/);
      assert.ok(fs.existsSync(path.join(ROOT, "public", image.src)), image.src);
    }
  }
  assert.deepEqual(PAYMENT_DISCOUNTS, { pix_cora: 5, infinitepay: 0, crypto_nowpayments: 5 });
  assert.equal(priceBreakdown(100, { method: "pix_cora" }).total, 95);
  assert.equal(priceBreakdown(100, { method: "crypto_nowpayments" }).total, 95);
  assert.equal(priceBreakdown(100, { method: "infinitepay" }).total, 100);
  assert.equal(priceBreakdown(100).total, 100);
  assert.equal(priceBreakdown(100, { couponPercent: 10, method: "pix_cora" }).total, 85.5);
  assert.deepEqual([isHostedPayment("infinitepay"), isHostedPayment("crypto_nowpayments"), isHostedPayment("pix_cora")], [true, true, false]);
  assert.deepEqual(Object.values(PAYMENT_LABELS), ["Pix Direto (Cora)", "Cartão ou Pix (InfinitePay)", "Criptomoedas (NOWPayments)"]);
  assert.equal(paymentLabel("boleto"), "boleto");
  assert.equal(statusLabel("awaiting_payment"), "Aguardando pagamento");
  assert.equal(statusLabel("pending"), "Em análise");
  assert.equal(paymentStatusLabel("partially_paid"), "Pagamento parcial recebido");
  assert.equal(paymentStatusLabel(undefined), "Aguardando pagamento");
  assert.ok(Object.keys(PAYMENT_STATUS).length >= 9);
});

test("pagamentos: loja e backend não citam Mercado Pago nem Mercado Livre, não prometem isenção de juros e a razão social fica só nos blocos legais", () => {
  const files = ["src", "functions", "extensions"].flatMap((dir) => sourceFiles(path.join(ROOT, dir)).filter((file) => /\.(jsx?|mjs)$/.test(file)));
  assert.ok(files.length > 50);
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    assert.equal(/mercado\s?pago|mercado\s?livre|mercadopago|mercadolivre|\bmp\b/i.test(text), false, path.relative(ROOT, file));
    assert.equal(/sem juros/i.test(text), false, path.relative(ROOT, file));
    if (!file.endsWith(`${path.sep}src${path.sep}lib${path.sep}company.js`)) assert.equal(/NETUNO BZ/i.test(text), false, path.relative(ROOT, file));
  }
  const brand = fs.readFileSync(path.join(ROOT, "src/lib/company.js"), "utf8");
  assert.match(brand, /brandName: "MeLLi Max Shop"/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), /NETUNO|Mercado/i);
});

test("pagamentos: resumo do pedido nomeia o desconto pela forma escolhida", async () => {
  const { OrderTotals, StatusBadge } = await loadJsx("src/components/OrderParts.jsx");
  const html = (component, props) => renderToStaticMarkup(createElement(component, props)).replace(/<[^>]+>/g, "").replace(/\u00a0/g, " ").replace(/&#x2212;|−/g, "−");
  const base = { subtotal: 100, couponDiscount: 0, paymentDiscount: 0, total: 100, couponCode: "" };
  assert.equal(html(OrderTotals, { order: { ...base, paymentMethod: "infinitepay" } }), "SubtotalR$ 100,00FreteGrátisTotalR$ 100,00");
  assert.equal(html(OrderTotals, { order: { ...base, paymentMethod: "pix_cora", paymentDiscount: 5, total: 95 } }), "SubtotalR$ 100,00Desconto no Pix Direto (Cora)−R$ 5,00FreteGrátisTotalR$ 95,00");
  assert.equal(html(OrderTotals, { order: { ...base, paymentMethod: "crypto_nowpayments", paymentDiscount: 5, total: 95 } }).includes("Desconto no Criptomoedas (NOWPayments)−R$ 5,00"), true);
  assert.equal(renderToStaticMarkup(createElement(StatusBadge, { status: "awaiting_payment" })).includes("Aguardando pagamento"), true);
  assert.equal(renderToStaticMarkup(createElement(StatusBadge, { status: "paid" })).includes("Pagamento aprovado"), true);
});
