import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { hmacSha512, signaturePayloads, sortKeys, verifyIpnSignature } from "../../functions/api/_lib/nowpayments.js";

const SECRET = "segredo-ipn-dos-testes-0123456789";
const sign = (text, secret = SECRET) => createHmac("sha512", secret).update(text).digest("hex");
const ipn = {
  payment_id: 987654321,
  invoice_id: "4522625843",
  payment_status: "finished",
  price_amount: 75.9,
  price_currency: "brl",
  pay_currency: "usdc",
  order_id: "42",
  order_description: "Pedido 42 - MeLLi Max Shop",
  actually_paid: 75.9,
  fee: { currency: "usdc", depositFee: 0.1, withdrawalFee: 0, serviceFee: 0 },
};
const sortedText = JSON.stringify(sortKeys(ipn));

test("nowpayments: assinatura clássica é HMAC-SHA512 do JSON com chaves em ordem, calculada com Web Crypto", async () => {
  assert.equal(await hmacSha512(sortedText, SECRET), sign(sortedText));
  assert.equal((await hmacSha512("abc", SECRET)).length, 128);
  assert.equal(await hmacSha512("abc", SECRET), sign("abc"));
  assert.deepEqual(signaturePayloads(JSON.stringify(ipn)), [sortedText]);
  assert.deepEqual(Object.keys(sortKeys(ipn)), Object.keys(ipn).sort());
  assert.deepEqual(Object.keys(sortKeys(ipn).fee), ["currency", "depositFee", "serviceFee", "withdrawalFee"]);
  assert.deepEqual(sortKeys({ b: [1, { z: 1, a: 2 }], a: null, c: "x" }), { a: null, b: [1, { a: 2, z: 1 }], c: "x" });
});

test("nowpayments: assinatura válida aceita, inclusive com as chaves do corpo fora de ordem", async () => {
  assert.equal(await verifyIpnSignature(sortedText, sign(sortedText), SECRET), true);
  const shuffled = JSON.stringify({ order_description: ipn.order_description, fee: ipn.fee, payment_status: "finished", payment_id: 987654321, order_id: "42", invoice_id: "4522625843", actually_paid: 75.9, price_currency: "brl", price_amount: 75.9, pay_currency: "usdc" });
  assert.notEqual(shuffled, sortedText);
  assert.equal(await verifyIpnSignature(shuffled, sign(sortedText), SECRET), true);
  assert.equal(await verifyIpnSignature(sortedText, sign(sortedText).toUpperCase(), SECRET), true);
  assert.equal(await verifyIpnSignature(sortedText, sign(sortedText), ` ${SECRET} `), false);
});

test("nowpayments: assinatura inválida, ausente, de outro segredo ou com corpo alterado é recusada", async () => {
  assert.equal(await verifyIpnSignature(sortedText, "0".repeat(128), SECRET), false);
  assert.equal(await verifyIpnSignature(sortedText, sign(sortedText, "outro-segredo"), SECRET), false);
  assert.equal(await verifyIpnSignature(sortedText, "", SECRET), false);
  assert.equal(await verifyIpnSignature(sortedText, null, SECRET), false);
  assert.equal(await verifyIpnSignature(sortedText, undefined, SECRET), false);
  assert.equal(await verifyIpnSignature(sortedText, "abc", SECRET), false);
  assert.equal(await verifyIpnSignature(sortedText, sign(sortedText).slice(0, 127), SECRET), false);
  assert.equal(await verifyIpnSignature(sortedText, `${sign(sortedText).slice(0, 127)}0`, SECRET), false);
  assert.equal(await verifyIpnSignature(sortedText, sign(sortedText), ""), false);
  assert.equal(await verifyIpnSignature(sortedText, sign(sortedText), undefined), false);
  assert.equal(await verifyIpnSignature(sortedText, sign(sortedText), "curto"), false);
  const tampered = JSON.stringify({ ...ipn, payment_status: "finished", price_amount: 1, actually_paid: 0.01 });
  assert.equal(await verifyIpnSignature(tampered, sign(sortedText), SECRET), false);
  assert.equal(await verifyIpnSignature("nao é json", sign("nao é json"), SECRET), false);
  assert.equal(await verifyIpnSignature("[1,2]", sign("[1,2]"), SECRET), false);
  assert.equal(await verifyIpnSignature("", sign(""), SECRET), false);
});

test("nowpayments: acentos escapados como \\uXXXX e barras escapadas também fecham a assinatura", async () => {
  const unicode = JSON.stringify(sortKeys({ order_description: "Pedido nº 7 - MeLLi Max Shop", success_url: "https://mellimax.shop/pedido/confirmacao?order=7", payment_status: "finished" }));
  const escaped = unicode.replace(/º/g, "\\u00ba");
  assert.notEqual(unicode, escaped);
  assert.equal(await verifyIpnSignature(unicode, sign(escaped), SECRET), true);
  assert.equal(await verifyIpnSignature(unicode, sign(escaped.replace(/\//g, "\\/")), SECRET), true);
  assert.equal(await verifyIpnSignature(unicode, sign(unicode), SECRET), true);
  assert.equal(signaturePayloads(unicode).length, 3);
  assert.equal(await verifyIpnSignature(unicode, sign(unicode.replace("finished", "waiting")), SECRET), false);
});
