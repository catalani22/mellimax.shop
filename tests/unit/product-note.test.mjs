import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadJsx } from "../helpers/jsx.mjs";
import { needsChoice } from "../../src/lib/variantRules.js";
import { noteVariant } from "../../src/lib/variants.js";
import { addToCart, cartSubtotal } from "../../src/lib/cart.js";

const { default: ProductNote, NO_PREFERENCE, CHOICE_REQUIRED_MESSAGE } = await loadJsx("src/components/ProductNote.jsx");
const render = (props) => renderToStaticMarkup(createElement(ProductNote, { value: "", onChange: () => {}, ...props }));

test("observação opcional: rótulo, campo livre e sem atalho", () => {
  const html = render({ required: false });
  assert.match(html, /Observação sobre o produto \(opcional\)/);
  assert.doesNotMatch(html, /obrigatório|product-note-hint|product-note-random|required/);
  assert.match(html, /placeholder="Cor, tamanho ou preferência"/);
});

test("observação obrigatória: pede cor e/ou modelo, marca o campo e oferece Sem preferência em 1 clique", () => {
  const html = render({ required: true, invalid: true });
  assert.match(html, /Observação sobre o produto \(obrigatório\)/);
  assert.match(html, /Escreva a cor e\/ou modelo desejado/);
  assert.match(html, /required=""/);
  assert.match(html, /aria-required="true"/);
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /aria-describedby="product-note-hint"/);
  assert.match(html, /id="product-note-random"[^>]*>Sem preferência \/ enviar aleatório</);
  assert.equal(NO_PREFERENCE, "Sem preferência / enviar aleatório");
  assert.equal(CHOICE_REQUIRED_MESSAGE, "Escreva a cor e/ou modelo desejado, ou toque em Sem preferência / enviar aleatório.");
  const filled = render({ required: true, value: "Na cor azul" });
  assert.doesNotMatch(filled, /product-note-random/, "com a observação escrita o atalho sai da tela");
});

test("a escolha vai para o carrinho, para o rótulo do pedido e nunca sai vazia", () => {
  const variant = noteVariant(NO_PREFERENCE);
  assert.deepEqual(variant, { label: "Obs.: Sem preferência / enviar aleatório", sku: "" });
  const item = addToCart([], { id: 1, slug: "p", title: "P", price_brl: 79.9, images: [], origin_badge: "BR" }, 1, variant)[0];
  assert.equal(item.variant.label, "Obs.: Sem preferência / enviar aleatório");
  assert.equal(cartSubtotal([item]), 79.9);
  assert.equal(noteVariant("  "), null);
});

test("produtos que exigem escolha: sem seletor, com várias cores ou modelos no texto ou em categoria típica sem cor no título", () => {
  assert.equal(needsChoice({ title: "Relógio digital esportivo masculino", description: "Relógio com pulseira.", hasPicker: false }), true);
  assert.equal(needsChoice({ title: "Fones de Ouvido Bluetooth sem Fio", description: "", hasPicker: false }), true);
  assert.equal(needsChoice({ title: "Suporte de celular", description: "Disponível em vermelho, verde e azul, envio aleatório.", hasPicker: false }), true, "cores sortidas na descrição");
  assert.equal(needsChoice({ title: "Luminária LED", description: "Cores sortidas: branco quente e branco frio.", hasPicker: false }), false, "uma cor só não é escolha");
  assert.equal(needsChoice({ title: "Relógio digital esportivo preto", description: "", hasPicker: false }), false, "cor única no título");
  assert.equal(needsChoice({ title: "Relógio digital esportivo masculino", description: "", hasPicker: true }), false, "com seletor estruturado a escolha é o seletor");
  assert.equal(needsChoice({ title: "Forma de aço inoxidável para ovos anel redondo", description: "", hasPicker: false }), false);
  assert.equal(needsChoice({ title: "Suporte de celular", description: "", hasPicker: false }), false);
  assert.equal(needsChoice({ title: "Mochila de viagem 30 litros", description: "", hasPicker: false }), true);
});

test("catálogo publicado: todo produto marcado está sem seletor e os exemplos da fatia estão marcados", () => {
  const catalog = JSON.parse(fs.readFileSync(new URL("../../public/data/catalog.json", import.meta.url), "utf8"));
  const flagged = catalog.filter((product) => product.needs_choice);
  assert.ok(flagged.length >= 120 && flagged.length <= 160, String(flagged.length));
  assert.ok(flagged.every((product) => !product.variant_groups), "marcado só onde não há seletor");
  assert.equal(new Set(flagged.map((product) => product.sku)).size, flagged.length);
  for (const sku of ["AE-0029-1005012049178303", "AE-0017-1005012047448135"]) assert.equal(catalog.find((product) => product.sku === sku)?.needs_choice, true, sku);
  for (const product of catalog.filter((item) => !item.variant_groups && !item.needs_choice).slice(0, 400)) {
    assert.equal(needsChoice({ title: product.title, description: "", hasPicker: false }), false, `${product.sku}: ${product.title}`);
  }
});
