import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { onlyDigits } from "../../src/lib/documents.js";
import { COMPANY, companyLines, fiscalAddressParts, formatCnpj, formatWhatsapp, socialLinks, supportContacts, whatsappLink } from "../../src/lib/company.js";
import { articleJsonLd, organizationJsonLd, organizationNode, postalAddress, productJsonLd, RETURN_POLICY } from "../../src/lib/structuredData.js";
import { STORE } from "../../src/lib/store.js";
import { loadJsx } from "../helpers/jsx.mjs";

const LEGAL = "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA";
const ADDRESS = "Rua Doutor Lacerda Sobrinho, 255, Bloco 01 Apt 1201, Centro, Campos dos Goytacazes/RJ, CEP 28.010-076";
const SRC = path.resolve(new URL("../../src", import.meta.url).pathname);
const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const catalog = JSON.parse(read("public/data/catalog.json"));
const identity = await loadJsx("src/components/CompanyIdentity.jsx");
const Footer = (await loadJsx("src/components/Footer.jsx")).default;
const render = (component, props = {}) => renderToStaticMarkup(createElement(component, props));
const decode = (html) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const html = (component, props) => decode(render(component, props).replace(/<[^>]+>/g, ""));
const filled = { ...COMPANY, cnpj: "12345678000199", fiscalAddress: "Avenida Paulista, 1000, Bela Vista, São Paulo/SP" };
const empty = { ...filled, cnpj: "", ie: "", fiscalAddress: "" };
const sourceFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? sourceFiles(path.join(dir, entry.name)) : [path.join(dir, entry.name)]));
const checkDigit = (base, weights) => {
  const rest = [...base].reduce((sum, digit, i) => sum + Number(digit) * weights[i], 0) % 11;
  return rest < 2 ? 0 : 11 - rest;
};

test("company.js: dados oficiais da SLU depois da JUCERJA, centralizados e congelados", () => {
  assert.equal(COMPANY.brandName, "MeLLi Max Shop");
  assert.equal(COMPANY.legalName, LEGAL);
  assert.equal(formatCnpj(COMPANY.cnpj), "70.543.694/0001-99");
  assert.equal(onlyDigits(COMPANY.cnpj).length, 14);
  const digits = onlyDigits(COMPANY.cnpj);
  const first = checkDigit(digits.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  assert.equal(digits.slice(12), `${first}${checkDigit(`${digits.slice(0, 12)}${first}`, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])}`, "dígitos verificadores do CNPJ");
  assert.equal(COMPANY.ie, "16911569");
  assert.equal(COMPANY.fiscalAddress, ADDRESS);
  assert.equal(COMPANY.supportEmail, "suporte@mellimax.shop");
  assert.ok(COMPANY.supportWhatsapp === "" || /^\d{10,13}$/.test(COMPANY.supportWhatsapp), "WhatsApp precisa estar vazio ou ter só dígitos");
  assert.ok(Object.isFrozen(COMPANY));
  assert.equal(STORE.name, COMPANY.brandName);
  assert.equal(STORE.supportEmail, COMPANY.supportEmail);
  assert.equal("legalName" in STORE, false);
  assert.equal("cnpj" in STORE, false);
  assert.equal("ie" in STORE, false);
});

test("company.js: linhas da empresa aparecem só quando preenchidas", () => {
  assert.deepEqual(companyLines(), [
    { key: "legalName", label: "Razão social", value: LEGAL },
    { key: "cnpj", label: "CNPJ", value: "70.543.694/0001-99" },
    { key: "ie", label: "Inscrição estadual (RJ)", value: "16911569" },
    { key: "fiscalAddress", label: "Endereço fiscal", value: ADDRESS },
  ]);
  assert.deepEqual(companyLines(filled), [
    { key: "legalName", label: "Razão social", value: LEGAL },
    { key: "cnpj", label: "CNPJ", value: "12.345.678/0001-99" },
    { key: "ie", label: "Inscrição estadual (RJ)", value: "16911569" },
    { key: "fiscalAddress", label: "Endereço fiscal", value: "Avenida Paulista, 1000, Bela Vista, São Paulo/SP" },
  ]);
  assert.deepEqual(companyLines(empty), [{ key: "legalName", label: "Razão social", value: LEGAL }]);
  assert.equal(companyLines({ ...filled, ie: "  " }).some((line) => line.key === "ie"), false);
  assert.equal(formatCnpj("12.345.678/0001-99"), "12.345.678/0001-99");
  assert.equal(formatCnpj("123"), "123");
  assert.equal(whatsappLink("+55 (11) 99999-9999"), "https://wa.me/5511999999999");
  assert.equal(whatsappLink(""), "");
  assert.deepEqual(supportContacts().map((contact) => `${contact.key} ${contact.value} ${contact.href}`), [
    "email suporte@mellimax.shop mailto:suporte@mellimax.shop",
    "whatsapp +55 21 98627-1011 https://wa.me/5521986271011",
  ]);
  assert.equal(COMPANY.supportWhatsapp, "5521986271011");
  assert.equal(formatWhatsapp(COMPANY.supportWhatsapp), "+55 21 98627-1011");
  assert.equal(formatWhatsapp("5511999999999"), "+55 11 99999-9999");
  assert.equal(formatWhatsapp("21986271011"), "+21986271011");
  assert.equal(formatWhatsapp(""), "");
  assert.deepEqual(supportContacts({ ...COMPANY, supportWhatsapp: "5511999999999" }).map((contact) => `${contact.key} ${contact.href}`), ["email mailto:suporte@mellimax.shop", "whatsapp https://wa.me/5511999999999"]);
});

test("company.js: rodapé e páginas institucionais mostram razão social, CNPJ, IE e endereço, sem placeholder", () => {
  const lines = html(identity.CompanyLines);
  for (const text of [`Razão social: ${LEGAL}`, "CNPJ: 70.543.694/0001-99", "Inscrição estadual (RJ): 16911569", `Endereço fiscal: ${ADDRESS}`]) assert.ok(lines.includes(text), text);
  const markup = render(identity.CompanyLines);
  for (const key of ["legalName", "cnpj", "ie", "fiscalAddress"]) assert.match(markup, new RegExp(`data-company-line="${key}"`));
  const card = html(identity.default);
  assert.match(card, /Dados da empresa/);
  assert.ok(card.includes("CNPJ: 70.543.694/0001-99"));
  assert.ok(card.includes("Inscrição estadual (RJ): 16911569"));
  assert.ok(card.includes(ADDRESS));
  assert.ok(card.includes("suporte@mellimax.shop"));
  for (const text of ["em cadastro", "A definir"]) assert.equal(card.includes(text), false, text);
  assert.ok(card.includes("WhatsApp: +55 21 98627-1011"), "canal de atendimento com o WhatsApp da loja");
  assert.ok(decode(render(identity.default)).includes('href="https://wa.me/5521986271011" target="_blank" rel="noopener noreferrer"'));
  for (const file of sourceFiles(SRC).filter((name) => /\.(jsx|js)$/.test(name))) {
    assert.equal(/em cadastro|A definir/.test(fs.readFileSync(file, "utf8")), false, file.replace(SRC, "src"));
  }
});

test("company.js: CNPJ, IE e endereço fiscal somem juntos quando apagados e o WhatsApp entra sozinho", () => {
  const stripped = html(identity.CompanyLines, { company: empty });
  assert.ok(stripped.includes(LEGAL));
  for (const text of ["CNPJ", "Inscrição estadual", "Endereço fiscal"]) assert.equal(stripped.includes(text), false, text);
  const company = { ...filled, supportWhatsapp: "5511999999999" };
  const card = html(identity.default, { company });
  assert.ok(card.includes("CNPJ: 12.345.678/0001-99"));
  assert.ok(card.includes("Endereço fiscal: Avenida Paulista, 1000"));
  assert.ok(card.includes("WhatsApp: +55 11 99999-9999"));
  assert.ok(decode(render(identity.default, { company })).includes('href="https://wa.me/5511999999999" target="_blank" rel="noopener noreferrer"'));
});

test("structuredData.js: Organization publica a razão social, o CNPJ (taxID) e o endereço (address) sozinhos", () => {
  const node = organizationJsonLd();
  assert.equal(node["@type"], "Organization");
  assert.equal(node["@context"], "https://schema.org");
  assert.equal(node.name, "MeLLi Max Shop");
  assert.equal(node.legalName, LEGAL);
  assert.equal(node.url, STORE.url);
  assert.equal(node.contactPoint.email, "suporte@mellimax.shop");
  assert.equal(node.contactPoint.telephone, "+5521986271011");
  assert.deepEqual(node.sameAs, ["https://instagram.com/mellimax.shop", "https://facebook.com/mellimax.shop", "https://tiktok.com/@mellimax.shop"]);
  assert.equal(node.taxID, "70.543.694/0001-99");
  assert.deepEqual(node.address, {
    "@type": "PostalAddress",
    streetAddress: "Rua Doutor Lacerda Sobrinho, 255, Bloco 01 Apt 1201, Centro",
    addressLocality: "Campos dos Goytacazes",
    addressRegion: "RJ",
    postalCode: "28010-076",
    addressCountry: "BR",
  });
  assert.deepEqual(fiscalAddressParts(ADDRESS), { street: "Rua Doutor Lacerda Sobrinho, 255, Bloco 01 Apt 1201, Centro", city: "Campos dos Goytacazes", state: "RJ", postalCode: "28010-076" });
  assert.equal(fiscalAddressParts("Avenida Paulista, 1000"), null);
  assert.equal(fiscalAddressParts(""), null);
  const complete = organizationJsonLd({ ...filled, supportWhatsapp: "5511999999999" });
  assert.equal(complete.taxID, "12345678000199");
  assert.deepEqual(complete.address, { "@type": "PostalAddress", streetAddress: filled.fiscalAddress, addressCountry: "BR" });
  assert.equal("telephone" in complete.contactPoint, true);
  const blank = organizationJsonLd({ ...empty, supportWhatsapp: "", social: [] });
  assert.equal("telephone" in blank.contactPoint, false);
  assert.equal("sameAs" in blank, false);
  assert.equal("taxID" in blank, false);
  assert.equal("address" in blank, false);
  assert.equal(postalAddress(empty), null);
  assert.deepEqual(organizationNode({ url: STORE.url }), { "@type": "Organization", name: "MeLLi Max Shop", legalName: LEGAL, url: STORE.url });
  for (const value of [node, complete, blank]) assert.equal(/review|aggregateRating/i.test(JSON.stringify(value)), false);
});

test("structuredData.js: política de devolução com janela finita, como o Search Console pede", () => {
  assert.equal(RETURN_POLICY.returnPolicyCategory, "https://schema.org/MerchantReturnFiniteReturnWindow");
  assert.equal(RETURN_POLICY.merchantReturnDays, 7);
  assert.equal(RETURN_POLICY.applicableCountry, "BR");
  assert.equal(RETURN_POLICY.url, `${STORE.url}/trocas`);
  assert.ok(Object.isFrozen(RETURN_POLICY));
  const policy = productJsonLd(catalog[0], null, "Descrição", "https://mellimax.shop/produto/x").offers.hasMerchantReturnPolicy;
  assert.equal(policy.returnPolicyCategory, "https://schema.org/MerchantReturnFiniteReturnWindow");
  assert.notEqual(policy, RETURN_POLICY);
});

test("structuredData.js: Produto e Artigo citam a empresa pela razão social sem avaliações inventadas", () => {
  const product = productJsonLd(catalog[0], null, "Descrição do produto", `${STORE.url}/produto/${catalog[0].slug}`);
  assert.deepEqual(product.offers.seller, { "@type": "Organization", name: "MeLLi Max Shop", legalName: LEGAL });
  assert.equal(/review|aggregateRating/i.test(JSON.stringify(product)), false);
  const post = JSON.parse(read("public/data/posts.json"))[0];
  const article = articleJsonLd(post, `${STORE.url}/blog/${post.slug}`);
  assert.deepEqual(article.author, { "@type": "Organization", name: "MeLLi Max Shop", legalName: LEGAL, url: STORE.url });
  assert.deepEqual(article.publisher, { "@type": "Organization", name: "MeLLi Max Shop", legalName: LEGAL, logo: { "@type": "ImageObject", url: `${STORE.url}/brand/logo-512.webp` } });
  assert.equal(/review|aggregateRating/i.test(JSON.stringify(article)), false);
  assert.match(read("src/pages/BlogPost.jsx"), /articleJsonLd\(post, url\)/);
  assert.match(read("src/pages/Home.jsx"), /<JsonLd data=\{organizationJsonLd\(\)\} \/>/);
});

test("company.js: redes sociais /mellimax.shop no rodapé, no bloco de atendimento e no JSON-LD", () => {
  const social = socialLinks();
  assert.deepEqual(
    social.map((network) => `${network.label} ${network.handle} ${network.url}`),
    ["Instagram @mellimax.shop https://instagram.com/mellimax.shop", "Facebook /mellimax.shop https://facebook.com/mellimax.shop", "TikTok @mellimax.shop https://tiktok.com/@mellimax.shop"],
  );
  assert.deepEqual(
    socialLinks({ social: [{ url: "https://instagram.com/mellimax.shop?utm=1" }, { url: "http://tiktok.com/@mellimax.shop" }, { url: "https://tiktok.com" }, { url: "https://instagram.com.evil.com/mellimax.shop" }, { url: "javascript:alert(1)" }] }),
    [],
  );
  assert.deepEqual(socialLinks({}), []);
  assert.deepEqual(socialLinks(null), []);

  const markup = decode(renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Footer))));
  const anchors = [...markup.matchAll(/<a href="(https:\/\/(?:www\.)?(?:instagram|facebook|tiktok)\.com\/[^"]+)" target="_blank" rel="noopener noreferrer" data-social="(\w+)"/g)].map((match) => `${match[2]} ${match[1]}`);
  assert.deepEqual(anchors, social.map((network) => `${network.key} ${network.url}`));
  assert.ok(markup.includes('href="https://wa.me/5521986271011" target="_blank" rel="noopener noreferrer" data-contact="whatsapp"'));
  const text = markup.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  assert.ok(text.includes("WhatsApp +55 21 98627-1011"));
  assert.ok(text.includes("Instagram @mellimax.shop") && text.includes("Facebook /mellimax.shop") && text.includes("TikTok @mellimax.shop"));
  assert.ok(/Pix/.test(text) && /Cartão de Crédito/.test(text) && /Cripto/.test(text));
  assert.equal(/Mercado Pago|Mercado Livre|mercadopago|mercadolivre/i.test(text), false);
  assert.equal(/NETUNO BZ/.test(text), true);
});
