import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { COMPANY, companyLines, formatCnpj, supportContacts, whatsappLink } from "../../src/lib/company.js";
import { organizationJsonLd, organizationNode, productJsonLd } from "../../src/lib/structuredData.js";
import { STORE } from "../../src/lib/store.js";
import { loadJsx } from "../helpers/jsx.mjs";

const LEGAL = "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA";
const SRC = path.resolve(new URL("../../src", import.meta.url).pathname);
const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const catalog = JSON.parse(read("public/data/catalog.json"));
const identity = await loadJsx("src/components/CompanyIdentity.jsx");
const render = (component, props = {}) => renderToStaticMarkup(createElement(component, props));
const decode = (html) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const html = (component, props) => decode(render(component, props).replace(/<[^>]+>/g, ""));
const filled = { ...COMPANY, cnpj: "12345678000199", fiscalAddress: "Avenida Paulista, 1000, Bela Vista, São Paulo/SP" };
const sourceFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sourceFiles(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));

test("company.js: dados institucionais centralizados, com CNPJ e endereço fiscal vazos até a JUCERJA", () => {
  assert.equal(COMPANY.brandName, "MeLLi Max Shop");
  assert.equal(COMPANY.legalName, LEGAL);
  assert.ok(COMPANY.cnpj === "" || /^\d{14}$/.test(COMPANY.cnpj), "CNPJ precisa ficar vazio ou ter 14 dígitos oficiais");
  assert.equal(typeof COMPANY.fiscalAddress, "string");
  assert.equal(COMPANY.supportEmail, "suporte@mellimax.shop");
  assert.ok(COMPANY.supportWhatsapp === "" || /^\d{10,13}$/.test(COMPANY.supportWhatsapp), "WhatsApp precisa estar vazio ou ter só dígitos");
  assert.ok(Object.isFrozen(COMPANY));
  assert.equal(STORE.name, COMPANY.brandName);
  assert.equal(STORE.supportEmail, COMPANY.supportEmail);
  assert.equal("legalName" in STORE, false);
  assert.equal("cnpj" in STORE, false);
});

test("company.js: linhas da empresa aparecem só quando preenchidas", () => {
  assert.deepEqual(companyLines(), [{ key: "legalName", label: "Razão social", value: LEGAL }]);
  assert.deepEqual(companyLines(filled), [
    { key: "legalName", label: "Razão social", value: LEGAL },
    { key: "cnpj", label: "CNPJ", value: "12.345.678/0001-99" },
    { key: "fiscalAddress", label: "Endereço fiscal", value: "Avenida Paulista, 1000, Bela Vista, São Paulo/SP" },
  ]);
  assert.deepEqual(companyLines({ ...filled, cnpj: "", fiscalAddress: "" }), companyLines());
  assert.equal(formatCnpj("12.345.678/0001-99"), "12.345.678/0001-99");
  assert.equal(formatCnpj("123"), "123");
  assert.equal(whatsappLink("+55 (11) 99999-9999"), "https://wa.me/5511999999999");
  assert.equal(whatsappLink(""), "");
  assert.deepEqual(supportContacts().map((contact) => contact.key), ["email"]);
  assert.deepEqual(supportContacts({ ...COMPANY, supportWhatsapp: "5511999999999" }).map((contact) => `${contact.key} ${contact.href}`), ["email mailto:suporte@mellimax.shop", "whatsapp https://wa.me/5511999999999"]);
});

test("company.js: rodapé e páginas institucionais mostram a razão social e nenhum placeholder", () => {
  const lines = html(identity.CompanyLines);
  assert.ok(lines.includes("Razão social: NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA"));
  assert.match(render(identity.CompanyLines), /data-company-line="legalName"/);
  for (const text of ["CNPJ", "Endereço fiscal", "em cadastro", "A definir"]) assert.equal(lines.includes(text), false, text);
  const card = html(identity.default);
  assert.match(card, /Dados da empresa/);
  assert.ok(card.includes(LEGAL));
  assert.ok(card.includes("suporte@mellimax.shop"));
  for (const text of ["CNPJ", "Endereço fiscal", "WhatsApp", "em cadastro", "A definir"]) assert.equal(card.includes(text), false, text);
  for (const file of sourceFiles(SRC).filter((name) => /\.(jsx|js)$/.test(name))) {
    assert.equal(/em cadastro|A definir/.test(fs.readFileSync(file, "utf8")), false, file.replace(SRC, "src"));
  }
});

test("company.js: CNPJ, endereço fiscal e WhatsApp aparecem sozinhos quando preenchidos", () => {
  const lines = html(identity.CompanyLines, { company: filled });
  assert.ok(lines.includes(LEGAL));
  assert.ok(lines.includes("CNPJ: 12.345.678/0001-99"));
  assert.ok(lines.includes("Endereço fiscal: Avenida Paulista, 1000, Bela Vista, São Paulo/SP"));
  const company = { ...filled, supportWhatsapp: "5511999999999" };
  const card = html(identity.default, { company });
  assert.ok(card.includes("CNPJ: 12.345.678/0001-99"));
  assert.ok(card.includes("Endereço fiscal: Avenida Paulista, 1000"));
  assert.ok(card.includes("WhatsApp: +5511999999999"));
  assert.ok(decode(render(identity.default, { company })).includes('href="https://wa.me/5511999999999" target="_blank" rel="noopener noreferrer"'));
});

test("structuredData.js: Organization leva a razão social e só ganha CNPJ e endereço quando existirem", () => {
  const node = organizationJsonLd();
  assert.equal(node["@type"], "Organization");
  assert.equal(node["@context"], "https://schema.org");
  assert.equal(node.name, "MeLLi Max Shop");
  assert.equal(node.legalName, LEGAL);
  assert.equal(node.url, STORE.url);
  assert.equal(node.contactPoint.email, "suporte@mellimax.shop");
  assert.equal("taxID" in node, false);
  assert.equal("address" in node, false);
  const complete = organizationJsonLd({ ...filled, supportWhatsapp: "5511999999999" });
  assert.equal(complete.taxID, "12345678000199");
  assert.deepEqual(complete.address, { "@type": "PostalAddress", streetAddress: filled.fiscalAddress, addressCountry: "BR" });
  assert.deepEqual(organizationNode({ url: STORE.url }), { "@type": "Organization", name: "MeLLi Max Shop", legalName: LEGAL, url: STORE.url });
  for (const value of [node, complete]) assert.equal(/review|aggregateRating/i.test(JSON.stringify(value)), false);
});

test("structuredData.js: Produto e Artigo citam a empresa pela razão social sem avaliações inventadas", () => {
  const product = productJsonLd(catalog[0], null, "Descrição do produto", `${STORE.url}/produto/${catalog[0].slug}`);
  assert.deepEqual(product.offers.seller, { "@type": "Organization", name: "MeLLi Max Shop", legalName: LEGAL });
  assert.equal(/review|aggregateRating/i.test(JSON.stringify(product)), false);
  const blog = read("src/pages/BlogPost.jsx");
  assert.match(blog, /author: organizationNode\(/);
  assert.match(blog, /publisher: organizationNode\(/);
  assert.match(read("src/pages/Home.jsx"), /<JsonLd data=\{organizationJsonLd\(\)\} \/>/);
});
