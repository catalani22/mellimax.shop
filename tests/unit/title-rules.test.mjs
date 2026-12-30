import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cleanTitle, titleDebris } from "../../src/lib/titleRules.js";
import { titleIssues } from "../../src/lib/contentRules.js";

test("títulos: listas de cores e tamanhos, cores variadas e códigos internos saem; cor única, modelo e medida ficam", () => {
  assert.equal(cleanTitle("Suporte de esponjas de cozinha inox vermelho verde"), "Suporte de esponjas de cozinha inox");
  assert.equal(cleanTitle("Transmissor Bluetooth 5.0 para carro AE-774444 cores variadas"), "Transmissor Bluetooth 5.0 para carro");
  assert.equal(cleanTitle("Lâmpada sensor de movimento LED recarregável tipo C (AE-199333)"), "Lâmpada sensor de movimento LED recarregável tipo C");
  assert.equal(cleanTitle("Luminária de mesa LED recarregável HOMEFISH AE-213795 cores múltiplas"), "Luminária de mesa LED recarregável HOMEFISH");
  assert.equal(cleanTitle("Bomba de ar recarregável CARSUN modelo AE-360349 cor preta"), "Bomba de ar recarregável CARSUN modelo AE-360349 cor preta");
  assert.equal(cleanTitle("Extensão Elétrica com USB em cores branco e preto"), "Extensão Elétrica com USB");
  assert.equal(cleanTitle("Kit Confeiteiro 24 Peças nas cores alea, azul e rosa"), "Kit Confeiteiro 24 Peças");
  assert.equal(cleanTitle("Espelho Portátil nas cores preto, verde, rosa, bege e aleatório"), "Espelho Portátil");
  assert.equal(cleanTitle("Aparelho de Força para Mão e Antebraço - cores Azul, Cinza, Preto, Laranja ou Aleatório"), "Aparelho de Força para Mão e Antebraço");
  assert.equal(cleanTitle("Fones de ouvido QKZ CK5 com fio branco e preto"), "Fones de ouvido QKZ CK5 com fio");
  assert.equal(cleanTitle("Camiseta algodão P M G GG"), "Camiseta algodão");
  assert.equal(cleanTitle("Toalha de banho 70x140cm azul marinho"), "Toalha de banho 70x140cm azul marinho");
  assert.equal(cleanTitle("Relógio digital esportivo masculino preto"), "Relógio digital esportivo masculino preto");
  assert.equal(cleanTitle("Copo térmico 500ml azul"), "Copo térmico 500ml azul");
  assert.equal(cleanTitle("Luminária LED para piscina 16 cores"), "Luminária LED para piscina 16 cores");
  assert.equal(cleanTitle("Luminária LED 3 cores RGB"), "Luminária LED 3 cores RGB");
  assert.equal(cleanTitle("Cadeira gamer vermelha e preta"), "Cadeira gamer vermelha e preta");
  assert.equal(cleanTitle("Azul rosa amarelo"), "Azul rosa amarelo", "título que viraria vazio fica como está");
  assert.equal(cleanTitle(""), "");
  assert.equal(cleanTitle(null), "");
  assert.equal(titleDebris("Relógio digital esportivo"), "");
  assert.equal(titleDebris("Fone Bluetooth AE-123456"), "Fone Bluetooth");
  for (const title of ["Fone Bluetooth AE-123456", "Luminária LED 10cm vermelho azul", "Câmera Wi-Fi (AE-100200) cores variadas", "Lanterna de camping solar super leve com ímã (Potência: 4,5W)"]) assert.deepEqual(titleIssues(cleanTitle(title)).filter((issue) => issue !== "<15"), [], cleanTitle(title));
  assert.equal(cleanTitle("Lanterna de camping solar super leve com ímã (Potência: 4,5W)"), "Lanterna de camping solar super leve com ímã (Potência: 4,5W)");
});

test("catálogo publicado: nenhum título termina com lista de cores, cores variadas ou código interno", () => {
  const catalog = JSON.parse(fs.readFileSync(new URL("../../public/data/catalog.json", import.meta.url), "utf8"));
  const dirty = catalog.filter((product) => titleDebris(product.title));
  assert.deepEqual(dirty.slice(0, 5).map((product) => product.title), []);
  assert.doesNotMatch(catalog.map((product) => product.title).join("\n"), /cores (variadas|m[úu]ltiplas|sortidas|aleat[oó]rias)/i);
  assert.equal(catalog.find((product) => product.sku === "CN-1005009456970724").title, "Suporte de esponjas de cozinha inox");
  assert.equal(new Set(catalog.map((product) => product.slug)).size, catalog.length);
});
