import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as route from "../../functions/[[path]]/index.js";
import { infoContent } from "../../functions/_lib/seo.js";
import { COMPANY } from "../../src/lib/company.js";
import { shardPath } from "../../src/lib/shards.js";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const catalog = JSON.parse(read("public/data/catalog.json"));
const posts = JSON.parse(read("public/data/posts.json"));
const product = catalog.find((item) => item.active === 1);
const post = posts[0];
const details = JSON.parse(read(`public${shardPath(product.slug)}`))[product.slug];

const ROWS = [
  { slug: product.slug, sku: product.sku, title: product.title, category: product.category, brand: details.brand ?? "", origin_badge: product.origin_badge, delivery_days: product.delivery_days, price_brl: product.price_brl, pix_price_brl: product.pix_price_brl, images_json: JSON.stringify(product.images), variants_json: "{}", active: 1 },
  ...post.products.map((slug) => ({ slug, title: `Título de ${slug}` })),
  { slug: "produto-inativo", sku: "x", title: "Inativo", category: "c", brand: "", origin_badge: "CN", delivery_days: "", price_brl: 99.9, pix_price_brl: 94.9, images_json: "[]", variants_json: "{}", active: 0 },
];

class FakeRewriter {
  static instances = [];
  constructor() {
    this.handlers = [];
    FakeRewriter.instances.push(this);
  }
  on(selector, handler) {
    this.handlers.push({ selector, handler });
    return this;
  }
  transform(response) {
    this.response = response;
    return response;
  }
}

globalThis.HTMLRewriter = FakeRewriter;

const element = (attributes = {}) => {
  const state = { ...attributes };
  return {
    state,
    getAttribute: (name) => (name in state ? state[name] : null),
    setAttribute: (name, value) => (state[name] = String(value)),
    setInnerContent: (content) => (state.inner = content),
    append: (content) => (state.appended = (state.appended ?? "") + content),
  };
};

const rendered = (rewriter) => {
  const out = { title: "", metas: {}, appended: "", root: "" };
  for (const { selector, handler } of rewriter.handlers) {
    const node = element(selector.startsWith("meta[") ? { content: "padrão" } : {});
    handler.element(node);
    if (selector === "title") out.title = node.state.inner;
    else if (selector === "head") out.appended += node.state.appended;
    else if (selector === "#root") out.root = node.state.inner;
    else out.metas[selector] = { content: node.state.content, default: node.state["data-ssr-default"] ?? null };
  }
  return out;
};

const makeEnv = ({ rows = ROWS, assets = "ok", database = "ok" } = {}) => {
  const calls = [];
  return {
    calls,
    DB: {
      prepare: (sql) => ({
        bind: (...values) => ({
          all: async () => {
            calls.push({ sql, values });
            if (database !== "ok") throw new Error("d1 indisponível");
            return { success: true, results: rows.filter((row) => values.includes(row.slug)) };
          },
        }),
      }),
    },
    ASSETS: {
      fetch: async (url) => {
        const file = new URL(url).pathname;
        calls.push({ asset: file });
        if (assets === "down") throw new Error("assets indisponíveis");
        const body = file === "/data/posts.json" ? posts : file === shardPath(product.slug) ? { [product.slug]: details } : null;
        return body ? new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } }) : new Response("não encontrado", { status: 404 });
      },
    },
  };
};

const INDEX = read("index.html");
const htmlResponse = (status = 200) =>
  new Response(INDEX, { status, headers: { "content-type": "text/html; charset=utf-8", etag: '"etag-estatico"', "last-modified": "Tue, 22 Dec 2026 12:00:00 GMT", "cache-control": "public, max-age=0, must-revalidate" } });

const context = (env, path, { method = "GET", next } = {}) => ({
  request: new Request(`https://mellimax.shop${path}`, { method }),
  env,
  next: next ?? (async () => htmlResponse()),
});

const served = async (env, path, options) => {
  FakeRewriter.instances = [];
  const response = await route.onRequest(context(env, path, options));
  const rewriter = FakeRewriter.instances.at(-1);
  return { response, page: rewriter ? rendered(rewriter) : null };
};

test("produto existente: 200 com título, metas, imagem real, canonical, JSON-LD e conteúdo legível", async () => {
  const env = makeEnv();
  const { response, page } = await served(env, `/produto/${product.slug}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("etag"), null);
  assert.equal(response.headers.get("last-modified"), null);
  assert.equal(response.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(page.title, `${product.title} | MeLLi Max Shop`);
  assert.equal(page.metas['meta[property="og:image"]'].content, product.images[0]);
  assert.equal(page.metas['meta[property="og:image"]'].default, "padrão");
  assert.equal(page.metas['meta[property="og:url"]'].content, `https://mellimax.shop/produto/${product.slug}`);
  assert.equal(page.metas['meta[name="twitter:card"]'].content, "summary_large_image");
  assert.ok(page.metas['meta[name="description"]'].content.length <= 155);
  assert.ok(page.appended.includes(`<link rel="canonical" data-ssr="1" href="https://mellimax.shop/produto/${product.slug}">`));
  const jsonLd = JSON.parse(page.appended.match(/<script type="application\/ld\+json" data-ssr="1">(.*)<\/script>/)[1]);
  assert.equal(jsonLd["@type"], "Product");
  assert.equal(jsonLd.offers.url, `https://mellimax.shop/produto/${product.slug}`);
  assert.ok(page.root.includes(`<h1 id="ssr-title">${product.title}</h1>`));
  assert.ok(page.root.includes("Frete grátis para todo o Brasil"));
  assert.ok(page.appended.includes(`<meta name="twitter:image" data-ssr="1" content="${product.images[0]}">`));
  assert.equal(await response.text(), INDEX);
});

test("slug inexistente: 404 real com noindex, sem canonical, sem JSON-LD e sem imagem de produto", async () => {
  const env = makeEnv();
  const { response, page } = await served(env, "/produto/nao-existe-xyz");
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("etag"), null);
  assert.equal(page.title, "Produto não encontrado | MeLLi Max Shop");
  assert.deepEqual(Object.keys(page.metas), ['meta[property="og:title"]']);
  assert.equal(page.metas['meta[property="og:title"]'].content, "Produto não encontrado | MeLLi Max Shop");
  assert.equal(page.appended, '<meta name="robots" data-ssr="1" content="noindex, follow">');
  assert.ok(page.root.includes("<h1 id=\"ssr-title\">Produto não encontrado</h1><p>Este produto não está mais disponível na loja.</p>"));
});

test("slug inválido: 404 sem consultar o banco", async () => {
  const env = makeEnv();
  for (const slug of ["Produto%20Maiusculo", "com_underscore", "a--b", "-", "x".repeat(201)]) {
    const { response } = await served(env, `/produto/${slug}`);
    assert.equal(response.status, 404, slug);
  }
  assert.equal(env.calls.length, 0);
});

test("produto inativo no catálogo: 404", async () => {
  const { response } = await served(makeEnv(), "/produto/produto-inativo");
  assert.equal(response.status, 404);
});

test("post existente: 200 com tipo artigo, canonical, JSON-LD e links para os produtos da notícia", async () => {
  const env = makeEnv();
  const { response, page } = await served(env, `/blog/${post.slug}`);
  assert.equal(response.status, 200);
  assert.equal(page.title, `${post.title} | MeLLi Max Shop`);
  assert.equal(page.metas['meta[property="og:type"]'].content, "article");
  assert.equal(page.metas['meta[property="og:image"]'].content, post.image);
  assert.ok(page.appended.includes(`<link rel="canonical" data-ssr="1" href="https://mellimax.shop/blog/${post.slug}">`));
  assert.equal(JSON.parse(page.appended.match(/data-ssr="1">(.*)<\/script>/)[1])["@type"], "Article");
  assert.ok(page.root.includes(`<a href="/produto/${post.products[0]}">Título de ${post.products[0]}</a>`));
  assert.equal(env.calls.filter((call) => call.sql).length, 1);
});

test("post inexistente: 404", async () => {
  const { response, page } = await served(makeEnv(), "/blog/nao-existe");
  assert.equal(response.status, 404);
  assert.equal(page.title, "Notícia não encontrada | MeLLi Max Shop");
  assert.ok(page.root.includes("<h1 id=\"ssr-title\">Notícia não encontrada</h1><p>Esta página do blog não existe mais.</p>"));
});

test("/ai-info: 200 com canonical e grafo JSON-LD", async () => {
  const { response, page } = await served(makeEnv(), "/ai-info");
  assert.equal(response.status, 200);
  assert.equal(page.title, "Informações sobre a loja | MeLLi Max Shop");
  assert.ok(page.appended.includes('<link rel="canonical" data-ssr="1" href="https://mellimax.shop/ai-info">'));
  assert.equal(JSON.parse(page.appended.match(/data-ssr="1">(.*)<\/script>/)[1])["@graph"].length, 3);
  assert.ok(page.root.includes("Informações sobre a loja"));
});

test("/privacidade, /termos e /contato: 200 com título, canonical, JSON-LD e o texto completo, sem consultar dados", async () => {
  const types = { "/privacidade": "WebPage", "/termos": "WebPage", "/contato": "ContactPage" };
  for (const [path, type] of Object.entries(types)) {
    const env = makeEnv();
    const { response, page } = await served(env, path);
    const expected = infoContent(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("etag"), null, path);
    assert.equal(page.title, expected.title, path);
    assert.equal(page.metas['meta[name="description"]'].content, expected.description, path);
    assert.equal(page.metas['meta[property="og:url"]'].content, expected.url, path);
    assert.equal(page.metas['meta[property="og:type"]'].content, "website", path);
    assert.equal(page.metas['meta[name="robots"]'], undefined, path);
    assert.ok(page.appended.includes(`<link rel="canonical" data-ssr="1" href="${expected.url}">`), path);
    assert.deepEqual(JSON.parse(page.appended.match(/data-ssr="1">(.*)<\/script>/)[1])["@graph"].map((node) => node["@type"]), [type, "Organization"], path);
    assert.equal(page.root, `<!--email_off-->${expected.body}<!--/email_off-->`, path);
    assert.ok(page.root.includes("<h1 id=\"ssr-title\">") && page.root.includes("NETUNO BZ COMERCIO SERVICOS") && page.root.includes("70.543.694/0001-99"), path);
    assert.equal(env.calls.length, 0, path);
  }
  const contato = infoContent("/contato").body;
  assert.ok(contato.includes(`<li><a href="mailto:suporte@mellimax.shop">E-mail: suporte@mellimax.shop</a></li>`));
  assert.ok(contato.includes(`<li><a href="https://wa.me/${COMPANY.supportWhatsapp}">WhatsApp: +55 21 98627-1011</a></li>`));
  assert.ok(infoContent("/privacidade").body.includes('<li><a href="/termos">Termos de Uso e de Compra</a></li>'));
});

test("outras rotas: HTML estático passa intacto, sem reescrita", async () => {
  for (const path of ["/", "/blog", "/faq", "/envios", "/trocas", "/minha-conta", "/checkout", "/pedido/1", "/redefinir-senha", "/painel-mx", "/qualquer-coisa", "/api/health", "/assets/app.js"]) {
    const next = async () => htmlResponse();
    const { response } = await served(makeEnv(), path, { next });
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("etag"), '"etag-estatico"', path);
  }
  assert.equal(FakeRewriter.instances.length, 0);
});

test("www e barra final: 301 para a URL canônica, antes de consultar qualquer dado", async () => {
  const env = makeEnv();
  for (const [path, location] of [
    ["https://www.mellimax.shop/", "https://mellimax.shop/"],
    ["https://www.mellimax.shop/produto/abc-1/?ref=2", "https://mellimax.shop/produto/abc-1?ref=2"],
    ["https://www.mellimax.shop/faq", "https://mellimax.shop/faq"],
    ["https://mellimax.shop/produto/abc-1/", "https://mellimax.shop/produto/abc-1"],
    ["https://mellimax.shop/blog/", "https://mellimax.shop/blog"],
  ]) {
    const response = await route.onRequest({ request: new Request(path), env, next: async () => htmlResponse() });
    assert.equal(response.status, 301, path);
    assert.equal(response.headers.get("location"), location, path);
  }
  assert.equal(env.calls.length, 0);
});

test("métodos que não são GET ou HEAD passam direto", async () => {
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
    let passed = false;
    const response = await route.onRequest(context(makeEnv(), `/produto/${product.slug}`, { method, next: async () => ((passed = true), new Response("ok")) }));
    assert.equal(passed, true, method);
    assert.equal(response.status, 200, method);
  }
  const { response } = await served(makeEnv(), `/produto/${product.slug}`, { method: "HEAD" });
  assert.equal(response.status, 200);
});

test("resposta que não é HTML 200 (304, redirect, erro) passa intacta", async () => {
  for (const next of [async () => new Response(null, { status: 304 }), async () => new Response(null, { status: 308, headers: { location: "/outro" } }), async () => new Response("erro", { status: 500 }), async () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } })]) {
    const expected = await next();
    const { response } = await served(makeEnv(), `/produto/${product.slug}`, { next });
    assert.equal(response.status, expected.status);
  }
  assert.equal(FakeRewriter.instances.length, 0);
});

test("falha no banco devolve o HTML padrão da loja em vez de derrubar a página", async () => {
  for (const path of [`/produto/${product.slug}`, `/produto/nao-existe`, `/blog/${post.slug}`]) {
    const { response } = await served(makeEnv({ database: "down" }), path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("etag"), '"etag-estatico"', path);
  }
  assert.equal(FakeRewriter.instances.length, 0);
});

test("ficha detalhada indisponível: produto sai com a descrição padrão e sem erro", async () => {
  const { response, page } = await served(makeEnv({ assets: "down" }), `/produto/${product.slug}`);
  assert.equal(response.status, 200);
  assert.equal(page.title, `${product.title} | MeLLi Max Shop`);
  assert.equal(page.metas['meta[property="og:image"]'].content, product.images[0]);
  assert.ok(page.metas['meta[name="description"]'].content.includes("Garantia de 30 dias"));
});

test("cache por isolado: produto encontrado consulta o banco uma vez só; slug inexistente consulta a cada pedido", async () => {
  const found = makeEnv();
  await served(found, `/produto/${product.slug}`);
  await served(found, `/produto/${product.slug}`);
  assert.equal(found.calls.filter((call) => call.sql).length, 1);
  assert.equal(found.calls.filter((call) => call.asset).length, 1);
  const missing = makeEnv();
  await served(missing, "/produto/nao-existe-1");
  await served(missing, "/produto/nao-existe-1");
  assert.equal(missing.calls.filter((call) => call.sql).length, 2);
});

test("post publicado pelo painel (D1) sai com título, canonical e corpo no HTML inicial", async () => {
  const dynamic = {
    slug: "guia-gerada-pelo-painel",
    title: "Guia gerada pelo painel",
    subtitle: "Subtítulo do artigo dinâmico",
    date: "2026-12-22",
    category: "Tecnologia",
    image: "https://img.example/x.jpg",
    video: "",
    products_json: "[]",
    body_json: JSON.stringify(["Primeiro parágrafo.", "Segundo parágrafo."]),
    highlights_json: "[]",
    tags_json: "[]",
  };
  const { response, page } = await served(makeEnv({ rows: [...ROWS, dynamic] }), "/blog/guia-gerada-pelo-painel");
  assert.equal(response.status, 200);
  assert.equal(page.title, "Guia gerada pelo painel | MeLLi Max Shop");
  assert.ok(page.appended.includes('<link rel="canonical" data-ssr="1" href="https://mellimax.shop/blog/guia-gerada-pelo-painel">'));
  assert.ok(page.root.includes("<h1 id=\"ssr-title\">Guia gerada pelo painel</h1>"));
  assert.ok(page.root.includes("<p>Primeiro parágrafo.</p>"));
});
