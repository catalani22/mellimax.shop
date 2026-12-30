import test from "node:test";
import assert from "node:assert/strict";
import { infoContent } from "../../functions/_lib/seo.js";
import { AI_INFO } from "../../src/lib/aiInfo.js";
import { COMPANY, formatWhatsapp, socialLinks } from "../../src/lib/company.js";
import { CONTATO, LEGAL_PAGES, LEGAL_UPDATED, PRIVACIDADE, SITE_PAGES, TERMOS, infoJsonLd, sitePage, sitePageUrl } from "../../src/lib/legal.js";
import { BR_CARRIER, CN_CARRIER, CN_EXTENDED, CN_STANDARD, ORIGIN } from "../../src/lib/origin.js";
import { STORE } from "../../src/lib/store.js";
import { WARRANTY_DAYS } from "../../src/lib/structuredData.js";

const decode = (value) => String(value ?? "").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code));
const textOf = (page) => [page.title, page.description, page.intro, ...page.sections.flatMap((section) => [section.heading, ...(section.paragraphs ?? []), ...(section.list ?? []), ...(section.links ?? []).map((link) => link.label)])].join("\n");
const hrefsOf = (page) => page.sections.flatMap((section) => [...(section.hrefs ?? []), ...(section.links ?? []).map((link) => link.href)]);
const INTERNAL = new Set(["/", "/blog", "/faq", "/envios", "/trocas", "/ai-info", ...LEGAL_PAGES.map((page) => page.path)]);
const MARKETPLACE = /mercado\s*livre|mercado\s*pago|mercado\s*envios|shopee|amazon|aliexpress|magazine\s*luiza|shein|temu|olx/i;
const PLACEHOLDER = /\b(TODO|TBD|FIXME|Lorem ipsum)\b|a definir|em cadastro|seu texto|\[[^\]\n]*\]/;
const OFFICIAL = new Set(["wa.me", ...socialLinks().map((social) => new URL(social.url).hostname)]);

test("páginas legais: três páginas com rota, título, descrição e data de atualização próprios", () => {
  assert.deepEqual(LEGAL_PAGES.map((page) => page.path), ["/privacidade", "/termos", "/contato"]);
  assert.equal(new Set(LEGAL_PAGES.map((page) => page.title)).size, 3);
  for (const page of LEGAL_PAGES) {
    assert.equal(page.updated, LEGAL_UPDATED.label, page.path);
    assert.ok(page.description.length >= 70 && page.description.length <= 155, `${page.path}: ${page.description.length}`);
    assert.ok(page.intro.length >= 100, page.path);
    assert.ok(page.sections.length >= 5, page.path);
    for (const section of page.sections) {
      const items = (section.paragraphs?.length ?? 0) + (section.list?.length ?? 0) + (section.links?.length ?? 0);
      assert.ok(section.heading.length >= 5, `${page.path}: ${section.heading}`);
      assert.ok(items > 0, `${page.path}: seção vazia ${section.heading}`);
    }
    assert.equal(textOf(page).includes(`${STORE.name}`), true, page.path);
  }
  assert.match(LEGAL_UPDATED.iso, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(LEGAL_UPDATED.label.includes(LEGAL_UPDATED.iso.slice(0, 4)));
});

test("conteúdo real: razão social e CNPJ constam em cada página legal, sem placeholder e sem marketplace", () => {
  assert.equal(CONTATO.sections[0].heading, "Canais de atendimento");
  for (const page of LEGAL_PAGES) {
    const text = textOf(page);
    assert.ok(text.includes(COMPANY.legalName), `${page.path}: razão social`);
    assert.ok(text.includes(COMPANY.cnpj), `${page.path}: CNPJ`);
    assert.doesNotMatch(text, MARKETPLACE, page.path);
    assert.doesNotMatch(text, PLACEHOLDER, page.path);
    assert.equal(/\s{2,}/.test(text), false, `${page.path}: espaços duplicados`);
  }
  assert.ok(PRIVACIDADE.description.includes("LGPD") && PRIVACIDADE.intro.includes("13.709"));
  assert.ok(TERMOS.intro.includes("Código de Defesa do Consumidor"));
  assert.ok(CONTATO.intro.includes("dias úteis"));
});

test("fatos consistentes com o resto da loja: prazos, descontos, garantia e canais de contato", () => {
  const termos = textOf(TERMOS);
  for (const fact of [ORIGIN.BR.days, ORIGIN.CN.days, "5% de desconto", "até 12x", "7 dias corridos", `${WARRANTY_DAYS} dias de garantia`, "frete é grátis para todo o Brasil"]) assert.ok(termos.includes(fact), fact);
  const privacidade = textOf(PRIVACIDADE);
  assert.ok(privacidade.includes(COMPANY.supportEmail));
  assert.match(privacidade, /Google Tag Manager \(conta GTM-N3MPZJGZ\)/);
  assert.match(privacidade, /Google Analytics 4 \(propriedade G-G9PB7N7TJ6\)/);
  assert.match(privacidade, /Nenhum dado pessoal — nome, e-mail, CPF, endereço, telefone ou dado de pagamento — é enviado/);
  assert.match(privacidade, /não usa cookies de publicidade, remarketing nem Google Ads/);
  for (const fact of [BR_CARRIER, CN_CARRIER, CN_STANDARD, CN_EXTENDED]) assert.ok(termos.includes(fact), fact);
  assert.match(privacidade, /art\. 7º, V, da LGPD/);
  const contato = textOf(CONTATO);
  assert.ok(contato.includes(COMPANY.supportEmail) && contato.includes(formatWhatsapp(COMPANY.supportWhatsapp)));
  for (const social of socialLinks()) assert.ok(contato.includes(social.handle), social.handle);
  assert.ok(contato.includes(`Inscrição estadual (RJ): ${COMPANY.ie}`) && contato.includes(COMPANY.fiscalAddress));
  for (const page of LEGAL_PAGES) assert.ok(textOf(page).includes(COMPANY.fiscalAddress), `${page.path}: endereço fiscal`);
});

test("links: internos apontam para rotas existentes e externos só para os canais oficiais", () => {
  for (const page of LEGAL_PAGES) {
    const hrefs = hrefsOf(page);
    assert.ok(hrefs.length > 0, page.path);
    for (const href of hrefs) {
      if (href.startsWith("/")) assert.ok(INTERNAL.has(href), `${page.path}: ${href}`);
      else if (href.startsWith("mailto:")) assert.equal(href, `mailto:${COMPANY.supportEmail}`);
      else {
        const url = new URL(href);
        assert.equal(url.protocol, "https:", href);
        assert.ok(OFFICIAL.has(url.hostname), href);
        if (url.hostname === "wa.me") assert.equal(url.pathname, `/${COMPANY.supportWhatsapp}`);
        else assert.ok(socialLinks().some((social) => social.url === href), href);
      }
    }
    const internal = hrefs.filter((href) => href.startsWith("/"));
    assert.ok(internal.some((href) => LEGAL_PAGES.some((other) => other.path === href && other !== page)), `${page.path}: não linka outra página legal`);
  }
  assert.deepEqual(CONTATO.sections[0].links.map((link) => link.href).slice(0, 2), [`mailto:${COMPANY.supportEmail}`, `https://wa.me/${COMPANY.supportWhatsapp}`]);
  for (const section of LEGAL_PAGES.flatMap((page) => page.sections)) {
    if (section.list && section.hrefs) assert.equal(section.hrefs.length, section.list.length, section.heading);
  }
});

test("sitePage: quatro páginas de conteúdo com caminhos únicos; rota desconhecida devolve null", () => {
  assert.deepEqual(SITE_PAGES.map((page) => page.path), ["/ai-info", "/privacidade", "/termos", "/contato"]);
  for (const page of SITE_PAGES) {
    assert.equal(sitePage(page.path), page);
    assert.equal(sitePageUrl(page), `${STORE.url}${page.path}`);
  }
  for (const path of ["/privacidade/", "/Privacidade", "/faq", "/"]) assert.equal(sitePage(path), null, path);
  assert.equal(Object.isFrozen(LEGAL_PAGES), true);
});

test("infoJsonLd: WebPage (ContactPage no contato) e Organization, com URL canônica e data de modificação", () => {
  assert.deepEqual(infoJsonLd(PRIVACIDADE)["@graph"].map((node) => node["@type"]), ["WebPage", "Organization"]);
  assert.deepEqual(infoJsonLd(TERMOS)["@graph"].map((node) => node["@type"]), ["WebPage", "Organization"]);
  assert.deepEqual(infoJsonLd(CONTATO)["@graph"].map((node) => node["@type"]), ["ContactPage", "Organization"]);
  for (const page of LEGAL_PAGES) {
    const [web, organization] = infoJsonLd(page)["@graph"];
    const url = sitePageUrl(page);
    assert.equal(web.url, url);
    assert.equal(web["@id"], url);
    assert.equal(web.name, page.title);
    assert.equal(web.description, page.description);
    assert.equal(web.dateModified, LEGAL_UPDATED.iso);
    assert.equal(web.inLanguage, "pt-BR");
    assert.equal(organization.name, STORE.name);
    assert.equal(organization.legalName, COMPANY.legalName);
    assert.equal(organization.taxID.replace(/\D/g, ""), COMPANY.cnpj.replace(/\D/g, ""));
  }
});

test("HTML inicial das páginas legais: título, meta, canonical, JSON-LD e todo o texto no corpo", () => {
  for (const page of LEGAL_PAGES) {
    const content = infoContent(page.path);
    const body = decode(content.body);
    assert.equal(content.status, 200, page.path);
    assert.equal(content.title, `${page.title} | ${STORE.name}`);
    assert.equal(content.description, page.description);
    assert.equal(content.url, sitePageUrl(page));
    assert.equal(content.type, "website");
    assert.equal(content.robots, null);
    assert.deepEqual(content.jsonLd, infoJsonLd(page));
    assert.ok(body.startsWith('<section id="ssr-content" aria-labelledby="ssr-title" data-ssr-page="info">'), page.path);
    assert.ok(body.includes(`<a href="/">Início</a> › ${page.title}</nav>`), page.path);
    assert.ok(body.includes(`<h1 id="ssr-title">${page.title}</h1><p>${page.intro}</p>`), page.path);
    for (const section of page.sections) {
      assert.ok(body.includes(`<h2>${section.heading}</h2>`), section.heading);
      for (const paragraph of section.paragraphs ?? []) assert.ok(body.includes(`<p>${paragraph}</p>`), paragraph.slice(0, 40));
      for (const item of section.list ?? []) assert.ok(body.includes(`<li>${item}</li>`) || body.includes(`>${item}</a></li>`), item.slice(0, 40));
      for (const link of section.links ?? []) assert.ok(body.includes(`<li><a href="${link.href}">${link.label}</a></li>`), link.href);
    }
    assert.ok(body.endsWith(`<p>Última atualização: ${page.updated}</p></section>`), page.path);
  }
  assert.equal(infoContent("/rota-desconhecida").url, sitePageUrl(AI_INFO));
});
