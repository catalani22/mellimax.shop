import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { suggestedCategory, titleFamilies } from "../../src/lib/categoryRules.js";
import { DEPARTMENTS, departmentOf } from "../../src/lib/departments.js";
import { buildMessages, consensus, parseReply, proposals, SYSTEM } from "../../scripts/fix_categories.mjs";

test("categorias: a família do título sugere o departamento quando é outro, com uma única família vencendo", () => {
  assert.equal(suggestedCategory("Relógio digital esportivo masculino", "Informática", departmentOf), "Relógios & Smartwatches");
  assert.equal(suggestedCategory("Relógio digital esportivo masculino", "Relógios & Smartwatches", departmentOf), "", "já está no lugar");
  assert.equal(suggestedCategory("Papel de embrulho para buquês com fragrância", "Casa, Móveis e Decoração > Cozinha > Cozimento", departmentOf), "Desenho & Organização");
  assert.equal(suggestedCategory("Câmera externa solar Wi-Fi Q2 resistente ao sol", "Informática > Acessórios para PC", departmentOf), "Automação Tuya & Zigbee");
  assert.equal(suggestedCategory("Suporte para halter dumbbell expositor torre 6 pares", "Casa, Móveis e Decoração > Utilidades e Acessórios", departmentOf), "Fitness & Ciclismo");
  assert.equal(suggestedCategory("Brinquedo automático para gatos bola interativa", "Brinquedos e Hobbies", departmentOf), "Higiene & Alimentação Pet", "contexto de pet vence a palavra brinquedo");
  assert.equal(suggestedCategory("Brinquedo automático para gatos bola interativa", "Animais", departmentOf), "", "já está no departamento de pet");
  assert.equal(suggestedCategory("Lixadeira elétrica de unhas para cães e gatos", "Cuidados Pessoais", departmentOf), "Higiene & Alimentação Pet");
  assert.equal(suggestedCategory("Kit protetor de porta de carro anticolisão", "Brinquedos e Hobbies", departmentOf), "Acessórios Automotivos");
  assert.equal(suggestedCategory("Fones de ouvido QKZ CK5 com fio", "Áudio & Carregamento", departmentOf), "");
  assert.equal(suggestedCategory("Fones de ouvido com fio para celular", "Periféricos Gamer", departmentOf), "Áudio & Carregamento");
  assert.equal(suggestedCategory("Suporte de celular", "Informática", departmentOf), "", "sem família não há proposta");
  assert.equal(suggestedCategory("Mochila de viagem para carro", "Acessórios para Veículos", departmentOf), "", "contexto de carro já bate com a categoria atual");
  assert.equal(titleFamilies("Relógio digital esportivo masculino").length, 1);
  assert.equal(titleFamilies("Suporte de celular").length, 0);
  assert.ok(DEPARTMENTS.every((department) => department.names.length === 1), "cada departamento tem um nome de categoria próprio");
});

test("correção de categorias: Groq escolhe entre os departamentos da loja e só vale quando confirma a regra", () => {
  const item = { sku: "AE-1", title: "Relógio digital esportivo masculino", category: "Informática", suggested: "Relógios & Smartwatches" };
  assert.deepEqual(consensus(item, { departamento: "Relógios & Smartwatches" }), { sku: "AE-1", category: "Relógios & Smartwatches", from: "Informática" });
  assert.equal(consensus(item, { departamento: "Cuidados Pessoais" }), null, "Groq divergiu");
  assert.equal(consensus(item, { departamento: "Informática" }), null);
  assert.equal(consensus(item, { departamento: "Categoria que não existe" }), null, "fora da lista não vale");
  assert.equal(consensus(item, null), null);
  const [system, user] = buildMessages([{ ...item, n: 1 }]);
  assert.equal(system.role, "system");
  assert.match(system.content, /catalogador/i);
  assert.equal(SYSTEM.includes("gsk_"), false);
  for (const name of DEPARTMENTS.map((department) => department.names[0])) assert.ok(user.content.includes(`- ${name}`), name);
  assert.match(user.content, /"n":1/);
  const parsed = parseReply('Segue: {"produtos":[{"n":1,"departamento":"Relógios & Smartwatches"},{"n":2,"departamento":"Pets"}]}');
  assert.equal(parsed.length, 2);
  assert.deepEqual(parseReply("sem json"), []);
  const catalog = [{ sku: "A", title: "Relógio digital esportivo", category: "Informática", active: 1 }, { sku: "B", title: "Suporte de celular", category: "Informática", active: 1 }, { sku: "C", title: "Relógio de parede", category: "Casa, Móveis e Decoração", active: 0 }, { sku: "D", title: "Relógio de pulso", category: "Informática", active: 1 }];
  assert.deepEqual(proposals(catalog, { D: {} }).map((proposal) => proposal.sku), ["A"], "pula inativos e já corrigidos");
});

test("catálogo publicado: as correções registradas estão aplicadas e os exemplos da fatia estão no lugar", () => {
  const catalog = JSON.parse(fs.readFileSync(new URL("../../public/data/catalog.json", import.meta.url), "utf8"));
  const overrides = JSON.parse(fs.readFileSync(new URL("../../db/category_overrides.json", import.meta.url), "utf8"));
  const bySku = new Map(catalog.map((product) => [product.sku, product]));
  assert.ok(Object.keys(overrides).length >= 380);
  for (const [sku, fix] of Object.entries(overrides)) {
    assert.equal(bySku.get(sku)?.category, fix.category, sku);
    assert.notEqual(departmentOf(fix.from).id, departmentOf(fix.category).id, `${sku}: correção que não muda de departamento`);
  }
  const expected = { "AE-0029-1005012049178303": "Relógios & Smartwatches", "AE-1184-1005012991711586": "Desenho & Organização", "AE-3220-1005005395112330": "Automação Tuya & Zigbee", "AE-3222-1005012412678894": "Fitness & Ciclismo" };
  for (const [sku, category] of Object.entries(expected)) assert.equal(bySku.get(sku)?.category, category, sku);
  const remaining = proposals(catalog, {}).filter((proposal) => departmentOf(proposal.category).id !== departmentOf(proposal.suggested).id);
  assert.ok(remaining.length < 600, String(remaining.length));
});
