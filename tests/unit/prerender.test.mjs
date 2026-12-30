import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { canonicalRedirect, describeProduct, headOps, infoContent, jsonScript, notFoundContent, pageTarget, postContent, productContent, productFromRow } from "../../functions/_lib/seo.js";
import { AI_INFO, AI_INFO_URL, aiInfoJsonLd } from "../../src/lib/aiInfo.js";
import { articleJsonLd, productJsonLd } from "../../src/lib/structuredData.js";
import { shardPath } from "../../src/lib/shards.js";
import { STORE } from "../../src/lib/store.js";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const catalog = JSON.parse(read("public/data/catalog.json"));
const posts = JSON.parse(read("public/data/posts.json"));
const active = catalog.filter((product) => product.active === 1);

const shards = new Map();
const detailsOf = (slug) => {
  const file = shardPath(slug);
  if (!shards.has(file)) shards.set(file, JSON.parse(read(`public${file}`)));
  return shards.get(file)[slug] ?? null;
};

const rowOf = (product, details, extra = {}) => ({
  slug: product.slug,
  sku: product.sku,
  title: product.title,
  category: product.category,
  brand: details?.brand ?? "",
  origin_badge: product.origin_badge,
  delivery_days: product.delivery_days,
  price_brl: product.price_brl,
  pix_price_brl: product.pix_price_brl,
  images_json: JSON.stringify(product.images),
  variants_json: JSON.stringify(extra.variants ?? {}),
  active: product.active,
});

const contentOf = (product, extra) => {
  const details = detailsOf(product.slug);
  return productContent(productFromRow(rowOf(product, details, extra)), details);
};

const html = (body) => body.replace(/<style[^>]*>.*?<\/style>/, "");
const decode = (value) => value.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code));
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const FORBIDDEN = [/mercado\s*livre/i, /mercado\s*pago/i, /mercadolibre/i, /custo\s*(?:de|:)?\s*r?\$/i, /\bcusto_(?:brl|total|unit|medio)/i, /\bcost_brl\b/i, /\bmargem\b/i, /multiplicador/i, /\blucro\b/i, /peritocatalani/i];

test("canonicalRedirect: www vira 301 para o domínio principal mantendo caminho e consulta", () => {
  assert.equal(canonicalRedirect(new URL("https://www.mellimax.shop/produto/abc-1?ref=x%201")), "https://mellimax.shop/produto/abc-1?ref=x%201");
  assert.equal(canonicalRedirect(new URL("http://www.mellimax.shop/")), "https://mellimax.shop/");
  assert.equal(canonicalRedirect(new URL("https://www.mellimax.shop/blog/post-1/")), "https://mellimax.shop/blog/post-1");
});

test("canonicalRedirect: barra final some com 301 e a raiz fica intacta", () => {
  assert.equal(canonicalRedirect(new URL("https://mellimax.shop/produto/abc-1/")), "https://mellimax.shop/produto/abc-1");
  assert.equal(canonicalRedirect(new URL("https://mellimax.shop/blog/?page=2")), "https://mellimax.shop/blog?page=2");
  assert.equal(canonicalRedirect(new URL("https://mellimax.shop/")), null);
  assert.equal(canonicalRedirect(new URL("https://mellimax.shop/blog")), null);
});

test("canonicalRedirect: previews do Pages e outros hosts não são redirecionados", () => {
  assert.equal(canonicalRedirect(new URL("https://fatia-17.mellimax-shop.pages.dev/produto/abc-1")), null);
  assert.equal(canonicalRedirect(new URL("http://127.0.0.1:8798/produto/abc-1")), null);
  assert.equal(canonicalRedirect(new URL("https://www.exemplo.com/produto/abc-1")), null);
});

test("pageTarget: só produto, post e as páginas de conteúdo entram no pré-render", () => {
  assert.deepEqual(pageTarget("/produto/abc-1"), { kind: "product", slug: "abc-1" });
  assert.deepEqual(pageTarget("/produto/abc-1/"), { kind: "product", slug: "abc-1" });
  assert.deepEqual(pageTarget("/blog/guia-de-compras"), { kind: "post", slug: "guia-de-compras" });
  assert.deepEqual(pageTarget("/ai-info"), { kind: "info", path: "/ai-info" });
  for (const path of ["/privacidade", "/termos", "/contato"]) assert.deepEqual(pageTarget(path), { kind: "info", path }, path);
  assert.deepEqual(pageTarget("/privacidade/"), { kind: "info", path: "/privacidade" });
  for (const path of ["/", "/produto", "/produto/a/b", "/blog", "/faq", "/minha-conta", "/checkout", "/pedido/1", "/painel-mx", "/PRODUTO/abc-1"]) assert.equal(pageTarget(path), null, path);
});

test("productFromRow: recusa inativo, preço inválido e slug fora do padrão; só aceita imagem https", () => {
  const base = rowOf(active[0], null);
  assert.equal(productFromRow(base).slug, active[0].slug);
  assert.equal(productFromRow({ ...base, active: 0 }), null);
  assert.equal(productFromRow({ ...base, price_brl: 0 }), null);
  assert.equal(productFromRow({ ...base, price_brl: "abc" }), null);
  assert.equal(productFromRow({ ...base, slug: "Produto Invalido" }), null);
  assert.equal(productFromRow({ ...base, title: "   " }), null);
  assert.equal(productFromRow(undefined), null);
  const mixed = productFromRow({ ...base, images_json: JSON.stringify(["https://a/img.jpg", "http://a/img.jpg", 42, "//a/img.jpg"]) });
  assert.deepEqual(mixed.images, ["https://a/img.jpg"]);
});

test("describeProduct: sem ficha detalhada usa a descrição padrão com origem e garantia", () => {
  const product = { title: "Caneta Azul Retrátil. ", origin_badge: "BR", delivery_days: "" };
  const { intro, sections, description, meta } = describeProduct(product, null);
  assert.deepEqual(intro, ["Caneta Azul Retrátil. Entrega em todo Brasil de 4 a 8 dias úteis • Frete Grátis. Garantia de 30 dias contra defeitos de fabricação."]);
  assert.deepEqual(sections, []);
  assert.equal(description, intro[0]);
  assert.equal(meta, intro[0]);
});

test("describeProduct: meta description com no máximo 155 caracteres, sem espaços nas pontas, e descrição completa com a ficha", () => {
  const product = { title: "Produto", origin_badge: "CN", delivery_days: "12 a 22 dias uteis" };
  const details = { intro: ["  " + "x".repeat(170) + ". ", "", 7], sections: [{ heading: "Ficha do produto", items: ["Cor: azul.", "", null] }, { heading: "", items: [] }] };
  const { intro, sections, description, meta } = describeProduct(product, details);
  assert.equal(intro.length, 1);
  assert.equal(meta, "x".repeat(155));
  assert.equal(sections.length, 1);
  assert.deepEqual(sections[0], { heading: "Ficha do produto", items: ["Cor: azul."] });
  assert.equal(description, `${intro[0]}\n\nFicha do produto Cor: azul.`);
});

test("productContent: título, meta, imagem real, canonical e JSON-LD idênticos aos do cliente", () => {
  for (const product of [active[0], active.find((item) => item.origin_badge === "CN"), active.find((item) => detailsOf(item.slug)?.brand)]) {
    const details = detailsOf(product.slug);
    const content = contentOf(product);
    const url = `${STORE.url}/produto/${product.slug}`;
    const clientDescription = [...details.intro, ...details.sections.map((section) => [section.heading, ...section.items].filter(Boolean).join(" "))].filter(Boolean).join("\n\n");
    assert.equal(content.status, 200);
    assert.equal(content.title, `${product.title} | ${STORE.name}`);
    assert.equal(content.description, details.intro[0].trim().slice(0, 155));
    assert.equal(content.image, product.images[0]);
    assert.equal(content.url, url);
    assert.deepEqual(content.jsonLd, productJsonLd(product, details, clientDescription, url));
    assert.equal(content.jsonLd.offers.url, url);
    assert.equal(Number(content.jsonLd.offers.price), product.price_brl);
  }
});

test("productContent: HTML legível com nome, preço, estoque, descrição e ficha; textos escapados", () => {
  const product = active.find((item) => detailsOf(item.slug)?.sections?.length > 1) ?? active[0];
  const details = detailsOf(product.slug);
  const content = contentOf(product);
  const body = html(content.body);
  assert.ok(body.startsWith('<section id="ssr-content" aria-labelledby="ssr-title" data-ssr-page="produto">'));
  assert.ok(body.includes(`<h1 id="ssr-title">${esc(product.title)}</h1>`));
  assert.ok(body.includes(`<p class="preco">${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(product.price_brl)}</p>`));
  assert.ok(body.includes(product.origin_badge === "BR" ? "Em estoque no Brasil" : "Disponível para pedido"));
  assert.ok(body.includes("Frete grátis para todo o Brasil"));
  for (const paragraph of details.intro) assert.ok(body.includes(`<p>${paragraph}</p>`));
  for (const section of details.sections) if (section.heading) assert.ok(body.includes(`<h2>${section.heading}</h2>`), section.heading);
  assert.match(body, /<img src="https:\/\/[^"]+" alt="[^"]+" loading="lazy"/);

  const unsafe = productContent(
    { ...productFromRow(rowOf(product, details)), title: 'Fone <b>"Ouro"</b> & Cia', brand: "A&B <script>", category: "Som > Fones" },
    { intro: ["Texto com <script>alert(1)</script> & aspas \" "], sections: [{ heading: "<b>Ficha</b>", items: ["Item < 5 & \"maiô\""] }] },
  );
  const safe = html(unsafe.body);
  assert.doesNotMatch(safe, /<script>|<b>/);
  assert.ok(safe.includes(`<h1 id="ssr-title">${esc('Fone <b>"Ouro"</b> & Cia')}</h1>`));
  assert.ok(safe.includes(`<li>Marca: ${esc("A&B <script>")}</li>`));
  assert.ok(safe.includes(`› ${esc("Som > Fones")}</nav>`));
  assert.ok(safe.includes(`<p>${esc('Texto com <script>alert(1)</script> & aspas "')}</p>`));
});

test("productContent: variações reais entram como opções (só grupos com mais de um valor)", () => {
  const details = detailsOf(active[0].slug);
  const variants = { attributes: { Cor: ["Azul", "Preto", "Azul"], Tamanho: ["Único"], Voltagem: ["110V", "220V"] }, options: [] };
  const content = contentOf(active[0], { variants });
  const body = html(content.body);
  assert.ok(body.includes("<h2>Variações disponíveis</h2><ul><li>Cor: Azul, Preto</li><li>Voltagem: 110V, 220V</li></ul>"));
  assert.equal(body.match(/<h2>Variações disponíveis<\/h2>.*?<\/ul>/)?.[0], "<h2>Variações disponíveis</h2><ul><li>Cor: Azul, Preto</li><li>Voltagem: 110V, 220V</li></ul>");
  assert.doesNotMatch(html(contentOf(active[0]).body), /Variações disponíveis/);
});

test("productContent: catálogo inteiro pré-renderizado sem título repetido e sem custo, margem ou marca proibida", () => {
  const titles = new Set();
  let maxBody = 0;
  let withImage = 0;
  for (const product of active) {
    const content = contentOf(product);
    titles.add(content.title);
    if (content.image) withImage++;
    assert.equal(content.status, 200, product.slug);
    assert.ok(content.description, product.slug);
    assert.ok(content.description.length <= 155, product.slug);
    assert.ok(content.url === `${STORE.url}/produto/${product.slug}`);
    assert.equal(content.jsonLd.name, product.title);
    assert.equal(content.jsonLd.sku, product.sku);
    assert.equal(Number(content.jsonLd.offers.price), product.price_brl);
    assert.ok(Array.isArray(content.jsonLd.image) && content.jsonLd.image.every((image) => image.startsWith("https://")), product.slug);
    maxBody = Math.max(maxBody, content.body.length);
    const text = `${content.title}\n${content.description}\n${content.body}\n${JSON.stringify(content.jsonLd)}`.replace(/https?:\/\/\S+/g, "");
    for (const rule of FORBIDDEN) assert.doesNotMatch(text, rule, `${product.slug}: ${rule}`);
  }
  assert.equal(titles.size, active.length);
  assert.equal(withImage, active.length);
  assert.ok(maxBody < 16384, String(maxBody));
});

test("postContent: título, resumo, imagem, canonical, tipo artigo e JSON-LD idênticos aos do cliente", () => {
  for (const post of posts) {
    const url = `${STORE.url}/blog/${post.slug}`;
    const content = postContent(post, [{ slug: post.products[0], title: "Produto <A> & Cia" }, { slug: "Inválido!", title: "x" }, { slug: "ok-2", title: "  " }]);
    assert.equal(content.status, 200);
    assert.equal(content.title, `${post.title} | ${STORE.name}`);
    assert.equal(content.description, post.subtitle.slice(0, 160));
    assert.equal(content.image, post.image);
    assert.equal(content.type, "article");
    assert.equal(content.url, url);
    assert.deepEqual(content.jsonLd, articleJsonLd(post, url));
    const body = html(content.body);
    assert.ok(body.startsWith('<section id="ssr-content" aria-labelledby="ssr-title" data-ssr-page="blog">'));
    assert.ok(body.includes(`<a href="/blog">Blog</a>`));
    assert.ok(body.includes(`<time datetime="${post.date}">`));
    assert.ok(body.includes(`<h1 id="ssr-title">${esc(post.title)}</h1>`));
    assert.ok(body.includes(`<p>${esc(post.subtitle)}</p>`));
    for (const paragraph of post.body) assert.ok(body.includes(`<p>${esc(paragraph)}</p>`));
    assert.ok(body.includes(`<li><a href="/produto/${post.products[0]}">${esc("Produto <A> & Cia")}</a></li>`));
    assert.doesNotMatch(body, /Inválido|ok-2/);
  }
});

test("postContent: sem imagem https não injeta imagem nem quebra", () => {
  const content = postContent({ slug: "s", title: "T", subtitle: "S", date: "2026-12-02", category: "C", image: "http://inseguro/a.jpg", body: ["p1"] }, []);
  assert.equal(content.image, null);
  assert.doesNotMatch(content.body, /<img/);
  assert.deepEqual(headOps(content).map((op) => op.selector).filter((selector) => selector.includes("twitter") || selector.includes("og:image")), []);
});

test("infoContent: ficha da loja com canonical, grafo JSON-LD e sem razão social/CNPJ fora do bloco legal", () => {
  const content = infoContent();
  const body = html(content.body);
  assert.equal(content.status, 200);
  assert.equal(content.title, `${AI_INFO.title} | ${STORE.name}`);
  assert.equal(content.url, AI_INFO_URL);
  assert.equal(content.description, AI_INFO.description);
  assert.deepEqual(content.jsonLd, aiInfoJsonLd());
  assert.deepEqual(content.jsonLd["@graph"].map((node) => node["@type"]), ["WebPage", "Organization", "FAQPage"]);
  assert.equal(content.jsonLd["@graph"][2].mainEntity.length, AI_INFO.questions.length);
  assert.ok(body.includes('<li><a href="/envios">Política de Frete e Envios</a></li>'));
  assert.ok(body.includes("<h2>Departamentos</h2><ul><li>Iluminação</li>"));
  assert.ok(body.includes("<p>O frete é grátis para todo o Brasil em todos os produtos, sem valor mínimo de compra.</p>"));
  assert.match(body, /suporte@mellimax\.shop/);
  assert.doesNotMatch(`${body}${content.description}`, /NETUNO|CNPJ|70\.543\.694/i);
  for (const rule of FORBIDDEN) assert.doesNotMatch(`${body}${JSON.stringify(content.jsonLd)}`.replace(/https?:\/\/\S+/g, ""), rule, String(rule));
});

test("notFoundContent: 404 com noindex, sem canonical, sem imagem e sem JSON-LD, com o mesmo texto da aplicação", () => {
  for (const kind of ["product", "post", "other"]) {
    const content = notFoundContent(kind);
    assert.equal(content.status, 404);
    assert.equal(content.robots, "noindex, follow");
    assert.equal(content.url, null);
    assert.equal(content.jsonLd, null);
    assert.equal(content.image, null);
    assert.ok(content.title.endsWith("| MeLLi Max Shop"));
    assert.ok(content.body.startsWith('<section id="ssr-content" aria-labelledby="ssr-title" data-ssr-page="404">'));
    assert.doesNotMatch(html(content.body), /<h2|<img/);
  }
  assert.equal(notFoundContent("product").title, "Produto não encontrado | MeLLi Max Shop");
  assert.ok(html(notFoundContent("product").body).includes('<nav aria-label="Você está em"><a href="/">Início</a></nav><h1 id="ssr-title">Produto não encontrado</h1><p>Este produto não está mais disponível na loja.</p><p><a href="/">Voltar para a loja</a>'));
  assert.equal(notFoundContent("post").title, "Notícia não encontrada | MeLLi Max Shop");
  assert.ok(html(notFoundContent("post").body).includes('<a href="/blog">Voltar para o blog</a>'));
  assert.equal(notFoundContent("page").title, "Página não encontrada | MeLLi Max Shop");
  assert.ok(html(notFoundContent(undefined).body).includes("Este endereço não existe na loja."));
});

test("headOps: reescreve title e metas existentes, preserva o padrão para o cliente restaurar e anexa canonical, twitter e JSON-LD", () => {
  const product = active[0];
  const content = contentOf(product);
  const ops = headOps(content);
  const bySelector = Object.fromEntries(ops.map((op) => [op.selector, op]));
  assert.equal(bySelector.title.text, content.title);
  assert.deepEqual(bySelector['meta[name="description"]'].set, { content: content.description });
  assert.deepEqual(bySelector['meta[property="og:title"]'].set, { content: content.title });
  assert.deepEqual(bySelector['meta[property="og:description"]'].set, { content: content.description });
  assert.deepEqual(bySelector['meta[property="og:image"]'].set, { content: product.images[0] });
  assert.deepEqual(bySelector['meta[property="og:url"]'].set, { content: content.url });
  assert.deepEqual(bySelector['meta[property="og:type"]'].set, { content: "website" });
  assert.deepEqual(bySelector['meta[name="twitter:card"]'].set, { content: "summary_large_image" });
  const head = decode(bySelector.head.append);
  assert.ok(head.includes(`<link rel="canonical" data-ssr="1" href="${content.url}">`));
  assert.ok(head.includes(`<meta name="twitter:image" data-ssr="1" content="${product.images[0]}">`));
  assert.ok(head.includes(`<meta name="twitter:title" data-ssr="1" content="${content.title}">`));
  assert.ok(head.includes(`<script type="application/ld+json" data-ssr="1">${jsonScript(content.jsonLd)}</script>`));
  assert.doesNotMatch(head, /name="robots"/);
  assert.equal(bySelector["#root"].html, `<!--email_off-->${content.body}<!--/email_off-->`);

  const missing = headOps(notFoundContent("product"));
  assert.deepEqual(missing.map((op) => op.selector), ["title", 'meta[property="og:title"]', "head", "#root"]);
  assert.equal(missing[2].append, '<meta name="robots" data-ssr="1" content="noindex, follow">');
});

test("jsonScript: nenhum < chega ao navegador dentro do bloco de script", () => {
  assert.equal(jsonScript({ a: "</script><script>alert(1)</script>" }), '{"a":"\\u003c/script>\\u003cscript>alert(1)\\u003c/script>"}');
});
