import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PAYMENT_DISCOUNTS, pixPrice, priceBreakdown } from "../../src/lib/geniusRules.js";
import { CHECKLIST, dispatchFields, emptyChecks, originLabel, readyToShip } from "../../src/lib/dispatch.js";

const oldPix = (price) => Math.round(Math.round(price * 100) * 0.95) / 100;
const inCents = (value) => Math.round(value * 100);

test("pix: pixPrice e exatamente o total do priceBreakdown no Pix sem cupom", () => {
  for (let cents = 7990; cents <= 200000; cents += 10) {
    const price = cents / 100;
    assert.equal(inCents(pixPrice(price)), inCents(priceBreakdown(price, { method: "pix_cora" }).total), String(price));
  }
  assert.equal(pixPrice(100), 95);
  assert.equal(pixPrice(79.9), 75.9);
  assert.equal(pixPrice(199.9), 189.9);
  assert.equal(pixPrice(98.7), 93.76);
  assert.equal(pixPrice(0), 0);
  assert.equal(pixPrice("abc"), 0);
  assert.equal(priceBreakdown(100, { couponPercent: 10, method: "pix_cora" }).total, 85.5);
  assert.deepEqual(PAYMENT_DISCOUNTS, { pix_cora: 5, infinitepay: 0, crypto_nowpayments: 5 });
  assert.equal(priceBreakdown(100, { method: "infinitepay" }).total, 100);
  assert.equal(priceBreakdown(100).total, 100);
});

test("pix: catalogo estatico inteiro segue a mesma formula e a diferenca de 1 centavo foi corrigida", () => {
  const catalog = JSON.parse(fs.readFileSync(new URL("../../public/data/catalog.json", import.meta.url), "utf8"));
  assert.ok(catalog.length > 3000);
  const mismatched = catalog.filter((product) => inCents(product.pix_price_brl) !== inCents(pixPrice(product.price_brl)));
  assert.deepEqual(mismatched.slice(0, 5), []);
  assert.equal(mismatched.length, 0);
  const brazil = catalog.filter((product) => product.origin_badge === "BR");
  const differed = brazil.filter((product) => oldPix(product.price_brl) !== product.pix_price_brl);
  assert.ok(differed.length > 500, String(differed.length));
  assert.ok(catalog.every((product) => Math.round(product.price_brl * 100) % 100 === 90 && product.price_brl >= 79.9), "todo preço termina em ,90 e nenhum fica abaixo do piso");
  assert.equal(pixPrice(79.9), 75.9);
  assert.notEqual(oldPix(79.9), pixPrice(79.9));
  assert.ok(catalog.every((product) => product.pix_price_brl > 0 && product.pix_price_brl <= product.price_brl));
});

test("dispatch: campos de quem recebe prontos para colar no fornecedor", () => {
  const fields = dispatchFields({
    fullName: " Ana Souza ",
    cpf: "529.982.247-25",
    birthDate: "1990-05-12",
    phone: "(11) 98888-7777",
    cep: "01310-000",
    street: "Avenida Paulista",
    number: "1000",
    complement: "apto 12",
    neighborhood: "Bela Vista",
    city: "São Paulo",
    state: "SP",
  });
  assert.deepEqual(
    fields.map((field) => [field.key, field.label, field.value]),
    [
      ["name", "Nome Completo", "Ana Souza"],
      ["cpf", "CPF", "52998224725"],
      ["birthDate", "Data de Nascimento", "12/05/1990"],
      ["phone", "Telefone", "11988887777"],
      ["cep", "CEP", "01310000"],
      ["street", "Endereço + Número", "Avenida Paulista, 1000"],
      ["complement", "Complemento", "apto 12"],
      ["neighborhood", "Bairro", "Bela Vista"],
      ["city", "Cidade/UF", "São Paulo/SP"],
    ],
  );
  assert.equal(fields.find((field) => field.key === "complement").empty, "Não informado");
});

test("dispatch: complemento ausente, dados faltantes e datas invalidas", () => {
  assert.ok(dispatchFields({}).every((field) => field.value === ""));
  assert.ok(dispatchFields().every((field) => field.value === ""));
  assert.equal(dispatchFields({}).find((field) => field.key === "complement").empty, "Não informado");
  const semComplemento = dispatchFields({ complement: "Sem complemento" }).find((field) => field.key === "complement");
  assert.deepEqual([semComplemento.value, semComplemento.empty], ["", "Sem complemento"]);
  assert.equal(dispatchFields({ street: "Rua A", number: "10" }).find((field) => field.key === "street").value, "Rua A, 10");
  assert.equal(dispatchFields({ street: "Rua A" }).find((field) => field.key === "street").value, "Rua A");
  assert.equal(dispatchFields({ city: "São Paulo" }).find((field) => field.key === "city").value, "São Paulo");
  assert.equal(dispatchFields({ birthDate: "1990-05-12T00:00:00" }).find((field) => field.key === "birthDate").value, "");
  assert.equal(dispatchFields({ birthDate: "12/05/1990" }).find((field) => field.key === "birthDate").value, "");
});

test("dispatch: Salvar envio so libera com as 4 conferencias, rastreio e transportadora em pedido pago", () => {
  const form = { trackingCode: "JTBR123", carrier: "Correios" };
  const checks = { ...emptyChecks(), cart: true, origin: true, address: true };
  assert.equal(readyToShip({ status: "paid" }, emptyChecks(), form), false);
  assert.equal(readyToShip({ status: "paid" }, checks, form), false);
  assert.equal(readyToShip({ status: "paid" }, { ...checks, paid: true }, form), true);
  assert.equal(readyToShip({ status: "paid" }, { ...checks, paid: true }, { trackingCode: "   ", carrier: "Correios" }), false);
  assert.equal(readyToShip({ status: "paid" }, { ...checks, paid: true }, { trackingCode: "JTBR123", carrier: "C" }), false);
  assert.equal(readyToShip({ status: "paid" }, { ...checks, paid: true }, {}), false);
  assert.equal(readyToShip({ status: "awaiting_payment" }, { ...checks, paid: true }, form), false);
  assert.equal(readyToShip({ status: "shipped" }, { ...checks, paid: true }, form), false);
  assert.equal(readyToShip(null, { ...checks, paid: true }, form), false);
  assert.equal(readyToShip({ status: "paid" }, null, form), false);
  assert.deepEqual(emptyChecks(), { cart: false, origin: false, address: false, paid: false });
  assert.deepEqual(
    CHECKLIST.map((item) => item.label),
    ["Carrinho AliExpress vazio", "Origem BR/CN conferida", "Endereço/Complemento/CPF batendo 100%", "Pix pago"],
  );
  assert.equal(originLabel("BR"), "Brasil");
  assert.equal(originLabel("CN"), "China (importação)");
  assert.equal(originLabel(""), "Não informada");
});
