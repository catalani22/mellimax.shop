import test from "node:test";
import assert from "node:assert/strict";
import { onRequest as middleware } from "../../functions/api/admin/_middleware.js";
import * as blogAdminRoute from "../../functions/api/admin/blog.js";
import * as blogStatusRoute from "../../functions/api/admin/blog/[id]/status.js";
import * as indexNowRoute from "../../functions/api/admin/indexnow.js";
import * as blogListRoute from "../../functions/api/blog/posts.js";
import * as sitemapRoute from "../../functions/sitemap.xml.js";
import { BLOG_COOLDOWN_SECONDS, blogConfig, findPost, generateArticle, mergePosts, postUrl, publishedPosts } from "../../functions/api/_lib/blog.js";
import { INDEXNOW_ENDPOINT, INDEXNOW_KEY } from "../../src/lib/indexNow.js";
import { shardPath } from "../../src/lib/shards.js";
import { cpfFrom, get, member, post, sessionOf, setup } from "../helpers/harness.mjs";
import { providerFetch } from "../helpers/payments.mjs";

const TOKEN = "chave-admin-dos-testes-0123456789abcdef";
const NO_DATABASE = {
  prepare() {
    throw new Error("sem banco");
  },
  batch() {
    throw new Error("sem banco");
  },
};
const registerRoute = await member("../../functions/api/auth/register.js");
const DETAILS = {
  intro: ["Enviamos do nosso estoque no Brasil com frete grátis para todo o Brasil e código de rastreio. Garantia de 30 dias contra defeitos de fabricação."],
  sections: [
    { heading: "Especificações técnicas", items: ["Potência: 10W", "Voltagem: 100-240V", "Dimensões aproximadas da embalagem: 20 cm x 15 cm x 8 cm"] },
    { heading: "", items: ["Acordei gostei muito do produto", "Cabo de 1,5 metro em nylon trançado"] },
  ],
};
const STATIC_POSTS = [{ slug: "post-estatico", title: "Post estático", subtitle: "Subtítulo", date: "2026-12-02", category: "Tecnologia", image: "https://img.example/1.jpg", products: ["produto-3"], body: ["a", "b", "c"], highlights: [], tags: [] }];

const seed = async (env) => {
  for (const [id, title, price, category] of [
    [1, "Fone de Ouvido Bluetooth TWS com Display LED", 300, "Informática"],
    [2, "Caixa de Som Bluetooth Portátil com Display LED", 200, "Eletrônicos, Áudio e Vídeo > Áudio"],
    [3, "Suporte de Mesa Ajustável para Celular e Tablet", 100, "Casa, Móveis e Decoração > Utilidades e Acessórios"],
    [4, "Caderno Universitário Capa Dura com 200 Folhas", 80, "Papelaria e Escritório > Cadernos"],
  ]) {
    await env.DB.prepare("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, category, cost_brl, price_brl, pix_price_brl, images_json, origin_badge, active, merchant_eligible) VALUES (?, ?, ?, ?, ?, ?, 30, ?, ?, ?, 'BR', 1, 1)")
      .bind(id, `SKU-${id}`, `AE-${id}`, `produto-${id}`, title, category, price, Math.round(price * 0.95 * 100) / 100, JSON.stringify([`https://img.example/${id}.jpg`]))
      .run();
  }
  await env.DB.prepare("INSERT INTO users (id, email, name, cpf, referral_code) VALUES (1, 'cliente@example.com', 'Cliente', ?, 'REFAAAAA1')").bind(cpfFrom(1)).run();
};
const productOf = (slug) => ({ slug, title: { "produto-1": "Fone de Ouvido Bluetooth TWS com Display LED", "produto-2": "Caixa de Som Bluetooth Portátil com Display LED", "produto-3": "Suporte de Mesa Ajustável para Celular e Tablet", "produto-4": "Caderno Universitário Capa Dura com 200 Folhas" }[slug] });
const canned = (item) => ({
  title: `${item.title}: guia de uso para o dia a dia`,
  subtitle: "Entenda para que serve, como usar bem e o que observar antes de comprar este produto na prática.",
  paragraphs: [
    `${item.title} é indicado para quem busca praticidade no dia a dia, servindo tanto para uso em casa quanto fora dela.`,
    "Entre os destaques reais estão a potência de 10W e a voltagem de 100-240V, que ajudam no uso diário sem complicações.",
    "Para escolher bem, confira a voltagem da tomada, o espaço disponível e o cabo de 1,5 metro antes de comprar.",
    "Ao comprar na loja, você conta com frete grátis para todo o Brasil e 5% OFF no Pix ou Cripto.",
  ],
  highlights: [item.title, "Potência de 10W e voltagem de 100-240V", `${item.title} com potência de 10W`],
  tags: item.title.toLowerCase().split(" ").filter((word, index, all) => index < 4 && all.indexOf(word) === index).slice(0, 3),
  category: "Tecnologia",
  product_slugs: [item.slug],
});
const groq = ({ hallu = false } = {}) => {
  const calls = [];
  const fetcher = async (url, init) => {
    const body = JSON.parse(init.body);
    const user = JSON.parse(body.messages[1].content);
    calls.push({ url: String(url), model: body.model, slug: user.produto_principal.slug, feedback: body.messages.length > 2 ? body.messages[2].content : "" });
    const article = canned(productOf(user.produto_principal.slug));
    if (hallu) article.highlights = ["Bateria de 5000 mAh para o dia inteiro"];
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(article) }, finish_reason: "stop" }], usage: { prompt_tokens: 400, completion_tokens: 300 } }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return { fetcher, calls };
};
const assetsOf = (shards = {}) => async (url) => {
  const file = new URL(url).pathname;
  const body = file === "/data/posts.json" ? STATIC_POSTS : shards[file] ?? null;
  return body ? new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } }) : new Response("não encontrado", { status: 404 });
};
const jsonOf = (env) => async (path) => {
  const response = await env.ASSETS.fetch(`https://mellimax.shop${path}`);
  return response.ok ? response.json() : null;
};
const detailsEnv = (extra = {}) => {
  const env = setup({ ...extra });
  const shards = {};
  for (const id of [1, 2, 3, 4]) {
    const file = shardPath(`produto-${id}`);
    shards[file] = { ...(shards[file] ?? {}), [`produto-${id}`]: DETAILS };
  }
  env.ASSETS = { fetch: assetsOf(shards) };
  return env;
};
const admin = (route, env, body, params = {}, headers = { Authorization: `Bearer ${TOKEN}` }) => route({ request: post(`/api/admin/x`, body, { headers }), env, params });
const insertPost = (env, { slug = "artigo-dinamico", status = "published", date = "2026-12-20", products = ["produto-9"] } = {}) =>
  env.DB
    .prepare("INSERT INTO blog_posts (slug, title, subtitle, date, category, image, products_json, body_json, highlights_json, tags_json, status) VALUES (?, 'Artigo dinâmico', 'Subtítulo do artigo', ?, 'Tecnologia', 'https://img.example/9.jpg', ?, '[\"Primeiro parágrafo.\", \"Segundo parágrafo.\"]', '[]', '[]', ?)")
    .bind(slug, date, JSON.stringify(products), status)
    .run();

test("blog: gerar artigo no Worker escolhe produto real, valida com o motor do blog, grava no D1 e avisa o IndexNow em producao", async () => {
  const index = providerFetch(() => ({ status: 202, body: { ok: true } }));
  const env = detailsEnv({ GROQ_API_1: "chave-um", GROQ_API_2: "chave-dois", ENVIRONMENT: "production", INDEXNOW_FETCH: index.fetchImpl });
  await seed(env);
  const ai = groq();
  const now = new Date("2026-12-22T15:00:00Z");
  const result = await generateArticle({ db: env.DB, loadJson: jsonOf(env), keys: ["chave-um", "chave-dois"], fetcher: ai.fetcher, now, env });
  assert.equal(ai.calls.length, 1);
  assert.equal(ai.calls[0].url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(ai.calls[0].model, "openai/gpt-oss-120b");
  assert.equal(ai.calls[0].slug, "produto-1");
  assert.equal(result.post.slug, "fone-de-ouvido-bluetooth-tws-com-display-led-guia-de-uso-para-o-dia-a-dia");
  assert.equal(result.post.date, "2026-12-22");
  assert.equal(result.post.image, "https://img.example/1.jpg");
  assert.deepEqual(result.post.products, ["produto-1"]);
  assert.equal(result.post.body.length, 4);
  assert.equal(result.attempts, 1);
  assert.deepEqual(result.usage, { requests: 1, promptTokens: 400, completionTokens: 300 });
  assert.deepEqual(result.indexNow, { ok: true, status: 202, urls: 2 });
  assert.equal(index.calls.length, 1);
  assert.equal(index.calls[0].url, INDEXNOW_ENDPOINT);
  assert.deepEqual(index.calls[0].body, { host: "mellimax.shop", key: INDEXNOW_KEY, urlList: [`https://mellimax.shop/blog/${result.post.slug}`, "https://mellimax.shop/blog"], keyLocation: `https://mellimax.shop/${INDEXNOW_KEY}.txt` });

  const stored = await env.DB.prepare("SELECT * FROM blog_posts WHERE id = 1").first();
  assert.equal(stored.status, "published");
  assert.equal(stored.title, result.post.title);
  assert.equal(stored.image, "https://img.example/1.jpg");
  assert.deepEqual(JSON.parse(stored.body_json), result.post.body);
  assert.deepEqual((await findPost(env.DB, result.post.slug)).title, result.post.title);
  assert.equal(await findPost(env.DB, "nao-existe"), null);
  assert.equal(postUrl("abc"), "https://mellimax.shop/blog/abc");
  assert.deepEqual(blogConfig(env), { groq: 2, indexNow: true, cooldownSeconds: BLOG_COOLDOWN_SECONDS });
  assert.deepEqual(blogConfig({}), { groq: 0, indexNow: false, cooldownSeconds: BLOG_COOLDOWN_SECONDS });

  await assert.rejects(generateArticle({ db: env.DB, loadJson: jsonOf(env), keys: ["chave-um"], fetcher: ai.fetcher, now, env }), /Aguarde um minuto/);
  assert.equal(ai.calls.length, 1);
  const backdate = () => env.DB.prepare("UPDATE blog_posts SET created_at = datetime('now', '-2 minutes')").run();
  await backdate();
  const second = await generateArticle({ db: env.DB, loadJson: jsonOf(env), keys: ["chave-um"], fetcher: ai.fetcher, now, env });
  assert.notEqual(ai.calls[1].slug, "produto-1");
  assert.equal(second.indexNow.ok, true);
  await backdate();
  const third = await generateArticle({ db: env.DB, loadJson: jsonOf(env), keys: ["chave-um"], fetcher: ai.fetcher, now, env });
  assert.deepEqual(new Set(ai.calls.map((call) => call.slug)), new Set(["produto-1", "produto-2", "produto-4"]));
  assert.equal(new Set([result.post.slug, second.post.slug, third.post.slug]).size, 3);
  await backdate();
  await assert.rejects(generateArticle({ db: env.DB, loadJson: jsonOf(env), keys: ["chave-um"], fetcher: ai.fetcher, now, env }), /Todos os produtos elegíveis já têm artigo/);
  assert.equal(ai.calls.length, 3);
});

test("blog: artigo que inventa especificacao e recusado com feedback, nada e publicado", async () => {
  const env = detailsEnv({ GROQ_API_1: "chave-um" });
  await seed(env);
  const ai = groq({ hallu: true });
  await assert.rejects(generateArticle({ db: env.DB, loadJson: jsonOf(env), keys: ["chave-um", "chave-dois"], fetcher: ai.fetcher, env }), (error) => error.status === 422 && /não passou na validação em 2 tentativa\(s\)/.test(error.message) && /número sem base nos fatos/.test(error.message));
  assert.equal(ai.calls.length, 2);
  assert.match(ai.calls[1].feedback, /Sua resposta anterior foi recusada/);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM blog_posts").first()).total, 0);
  const broken = providerFetch(() => ({ status: 429, body: { error: { message: "limite" } } }));
  await assert.rejects(generateArticle({ db: env.DB, loadJson: jsonOf(env), keys: ["chave-um"], fetcher: broken.fetchImpl, env }), (error) => error.status === 502 && /A IA do Groq não respondeu agora .*HTTP 429/.test(error.message));
});

test("blog: rotas do painel exigem sessao, sem chave do Groq respondem 503 e o artigo pode ser arquivado e republicado", async () => {
  const env = detailsEnv({ ADMIN_SECRET_TOKEN: TOKEN });
  await seed(env);
  let passed = 0;
  assert.equal((await middleware({ request: get("/api/admin/blog"), env, next: async () => (passed++, new Response("ok")) })).status, 401);
  assert.equal((await middleware({ request: post("/api/admin/blog", {}), env, next: async () => (passed++, new Response("ok")) })).status, 401);
  assert.equal((await middleware({ request: post("/api/admin/indexnow", {}), env, next: async () => (passed++, new Response("ok")) })).status, 401);
  assert.equal((await middleware({ request: post("/api/admin/blog/1/status", {}), env, next: async () => (passed++, new Response("ok")) })).status, 401);
  assert.equal(passed, 0);

  const noKeys = await admin(blogAdminRoute.onRequestPost, env, {});
  assert.equal(noKeys.status, 503);
  assert.deepEqual(await noKeys.json(), { error: "A geração por IA usa as chaves do Groq, que só estão configuradas em produção." });

  const index = providerFetch(() => ({ status: 200, body: {} }));
  const live = detailsEnv({ ADMIN_SECRET_TOKEN: TOKEN, GROQ_API_1: "chave-um", ENVIRONMENT: "production", INDEXNOW_FETCH: index.fetchImpl, GROQ_FETCH: groq().fetcher });
  await seed(live);
  const created = await admin(blogAdminRoute.onRequestPost, live, {});
  assert.equal(created.status, 201, await created.clone().text());
  const body = await created.json();
  assert.equal(body.post.products[0], "produto-1");
  assert.equal(body.config.groq, 1);
  assert.equal(body.indexNow.ok, true);

  const list = await admin(blogAdminRoute.onRequestGet, live, undefined);
  assert.equal(list.status, 200);
  const listed = await list.json();
  assert.equal(listed.posts.length, 1);
  assert.equal(listed.posts[0].id, 1);
  assert.equal(listed.posts[0].status, "published");
  assert.equal(listed.posts[0].products.length, 1);

  for (const status of ["draft", "", null, "PUBLISHED"]) {
    const bad = await admin(blogStatusRoute.onRequestPost, live, { status }, { id: "1" });
    assert.equal(bad.status, 400, String(status));
    assert.deepEqual(await bad.json(), { error: "Situação inválida." });
  }
  assert.equal((await admin(blogStatusRoute.onRequestPost, live, { status: "archived" }, { id: "9" })).status, 404);
  assert.equal((await admin(blogStatusRoute.onRequestPost, live, { status: "archived" }, { id: "abc" })).status, 404);

  const archived = await admin(blogStatusRoute.onRequestPost, live, { status: "archived" }, { id: "1" });
  assert.equal(archived.status, 200);
  assert.equal((await archived.json()).post.status, "archived");
  assert.equal(await findPost(live.DB, body.post.slug), null);
  assert.deepEqual(await publishedPosts(live.DB), []);
  assert.equal((await admin(blogStatusRoute.onRequestPost, live, { status: "published" }, { id: "1" })).status, 200);
  assert.equal((await findPost(live.DB, body.post.slug)).slug, body.post.slug);
});

test("blog: aviso IndexNow sob demanda leva home, blog, ai-info e todos os artigos; fora de producao responde 409", async () => {
  const env = detailsEnv({ ADMIN_SECRET_TOKEN: TOKEN });
  await seed(env);
  await insertPost(env);
  await insertPost(env, { slug: "arquivado", status: "archived" });
  const offline = await admin(indexNowRoute.onRequestPost, env, {});
  assert.equal(offline.status, 409);
  assert.deepEqual(await offline.json(), { error: "O aviso IndexNow só é enviado em produção." });

  const index = providerFetch(() => ({ status: 202, body: {} }));
  const live = detailsEnv({ ADMIN_SECRET_TOKEN: TOKEN, INDEXNOW_FETCH: index.fetchImpl });
  await seed(live);
  await insertPost(live);
  await insertPost(live, { slug: "arquivado", status: "archived" });
  const sent = await admin(indexNowRoute.onRequestPost, live, {});
  assert.equal(sent.status, 200);
  assert.deepEqual(await sent.json(), { indexNow: { ok: true, status: 202, urls: 5 } });
  assert.deepEqual(index.calls[0].body.urlList, ["https://mellimax.shop/", "https://mellimax.shop/blog", "https://mellimax.shop/ai-info", "https://mellimax.shop/blog/post-estatico", "https://mellimax.shop/blog/artigo-dinamico"]);
});

test("blog: lista publica junta posts estaticos e do painel, ignora arquivados e cai para os estaticos sem banco", async () => {
  const env = detailsEnv();
  await insertPost(env);
  await insertPost(env, { slug: "arquivado", status: "archived" });
  await insertPost(env, { slug: "mais-novo", date: "2026-12-23" });
  await insertPost(env, { slug: "post-estatico", date: "2026-11-01", products: [] });
  const response = await blogListRoute.onRequestGet({ env });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.match(response.headers.get("cache-control"), /max-age=60/);
  const posts = await response.json();
  assert.deepEqual(
    posts.map((entry) => [entry.slug, entry.date, entry.products.length]),
    [["mais-novo", "2026-12-23", 1], ["artigo-dinamico", "2026-12-20", 1], ["post-estatico", "2026-12-02", 1]],
  );
  assert.equal(posts[0].title, "Artigo dinâmico");
  assert.deepEqual(posts[1].body, ["Primeiro parágrafo.", "Segundo parágrafo."]);
  assert.deepEqual(mergePosts(STATIC_POSTS, []), STATIC_POSTS);
  assert.deepEqual(mergePosts(null, [{ slug: "b", date: "2026-01-01" }, { slug: "a", date: "2026-01-01" }]).map((entry) => entry.slug), ["a", "b"]);
  const fallback = await blogListRoute.onRequestGet({ env: { ASSETS: env.ASSETS, DB: NO_DATABASE } });
  assert.equal(fallback.status, 200);
  assert.deepEqual((await fallback.json()).map((entry) => entry.slug), ["post-estatico"]);
  const broken = await blogListRoute.onRequestGet({ env: { ASSETS: { fetch: async () => new Response("x", { status: 500 }) } } });
  assert.equal(broken.status, 503);
});

test("blog: sitemap recebe os artigos do painel com lastmod e prioridade, e passa intacto sem banco ou sem artigos", async () => {
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>https://mellimax.shop/</loc></url>\n</urlset>\n';
  const next = async () => new Response(xml, { headers: { "content-type": "application/xml", etag: "abc", "last-modified": "hoje" } });
  const plain = await sitemapRoute.onRequest({ env: { DB: NO_DATABASE }, next });
  assert.equal(await plain.text(), xml);
  assert.equal(plain.headers.get("etag"), "abc");

  const empty = detailsEnv();
  assert.equal(await (await sitemapRoute.onRequest({ env: empty, next })).text(), xml);

  const env = detailsEnv();
  await insertPost(env, { slug: "artigo&dinamico" });
  await insertPost(env, { slug: "arquivado", status: "archived" });
  const response = await sitemapRoute.onRequest({ env, next });
  const body = await response.text();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("etag"), null);
  assert.match(response.headers.get("cache-control"), /max-age=900/);
  assert.ok(body.includes('    <loc>https://mellimax.shop/blog/artigo&amp;dinamico</loc>\n    <lastmod>2026-12-20</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>'));
  assert.equal(body.includes("arquivado"), false);
  assert.ok(body.trim().endsWith("</urlset>"));
  assert.equal((await sitemapRoute.onRequest({ env, next: async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }) })).status, 200);
});
