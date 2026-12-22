import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SHARD_COUNT, shardFile, shardOf } from "../../src/lib/shards.js";
import {
  BLOG_CATEGORIES,
  cleanText,
  factsOf,
  parseArgs,
  parseArticle,
  pickCandidates,
  relatedProducts,
  run,
  slugify,
  suggestTags,
  uniqueSlug,
  loadKeys,
  matchesSearch,
  validateArticle,
} from "../../scripts/generate_daily_posts.mjs";

const product = (id, slug, title, category, extra = {}) => ({
  id,
  sku: `SKU-${id}`,
  slug,
  title,
  category,
  origin_badge: "BR",
  delivery_days: "4 a 8 dias úteis",
  price_brl: 100 + id,
  pix_price_brl: 95 + id,
  images: [`https://img.example/${id}.jpg`, `https://img.example/${id}-2.jpg`],
  image_count: 2,
  active: 1,
  merchant_eligible: 1,
  video_url: "https://video.aliexpress-media.com/x.mp4",
  ...extra,
});
const DETAILS = {
  intro: ["Enviamos do nosso estoque no Brasil com frete grátis para todo o Brasil e código de rastreio. Garantia de 30 dias contra defeitos de fabricação."],
  sections: [
    { heading: "Especificações técnicas", items: ["Potência: 10W", "Voltagem: 100-240V", "Dimensões aproximadas da embalagem: 20 cm x 15 cm x 8 cm"] },
    { heading: "", items: ["Acordei gostei muito do produto", "Cabo de 1,5 metro em nylon trançado"] },
  ],
};
const PRODUCTS = [
  product(1, "fone-de-ouvido-bluetooth-tws", "Fone de Ouvido Bluetooth TWS com Display LED", "Informática", { details: DETAILS }),
  product(2, "caixa-de-som-bluetooth-portatil", "Caixa de Som Bluetooth Portátil com Display LED", "Eletrônicos, Áudio e Vídeo > Áudio", { details: DETAILS }),
  product(3, "suporte-de-mesa-ajustavel", "Suporte de Mesa Ajustável para Celular e Tablet", "Casa, Móveis e Decoração > Utilidades e Acessórios", { details: { intro: [], sections: [] } }),
  product(4, "lampada-led-inteligente", "Lâmpada LED Inteligente com Controle por Voz", "Brinquedos e Hobbies > Brinquedos", {
    details: DETAILS,
    video_url: "",
  }),
  product(5, "produto-fora-do-feed", "Mini Câmera A9 Portátil", "Importados", { merchant_eligible: 0, details: DETAILS }),
  product(6, "produto-inativo", "Suporte Inativo", "Informática", { active: 0, details: DETAILS }),
];
const EXISTING = {
  slug: "achados-de-tecnologia",
  title: "Achados de tecnologia da semana",
  subtitle: "Selecionamos itens do catálogo disponíveis nesta semana, todos com frete grátis e 5% OFF no Pix.",
  date: "2026-12-02",
  category: "Tecnologia",
  image: PRODUCTS[0].images[0],
  products: [PRODUCTS[0].slug],
  body: ["Primeiro parágrafo do post antigo.", "Segundo parágrafo do post antigo.", "Terceiro parágrafo do post antigo."],
};
const NOW = new Date("2026-12-08T15:00:00Z");
const KEYS = ["chave-a", "chave-b", "chave-c"];

function dataset(products, posts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "blog-diario-"));
  const dataDir = path.join(dir, "data");
  const publicDir = path.join(dir, "public");
  fs.mkdirSync(path.join(dataDir, "details"), { recursive: true });
  fs.mkdirSync(publicDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, "catalog.json"), JSON.stringify(products));
  fs.writeFileSync(path.join(dataDir, "posts.json"), `${JSON.stringify(posts, null, 2)}\n`);
  const buckets = Array.from({ length: SHARD_COUNT }, () => ({}));
  for (const item of products) if (item.active === 1) buckets[shardOf(item.slug)][item.slug] = item.details;
  buckets.forEach((bucket, index) => fs.writeFileSync(path.join(dataDir, "details", shardFile(index)), JSON.stringify(bucket)));
  return { dir, dataDir, publicDir, postsFile: path.join(dataDir, "posts.json") };
}

const THIN = {
  paragraphs: [
    "Serve para organizar o espaço e deixar o uso mais confortável no dia a dia, em casa, no trabalho ou em viagem.",
    "Na prática, ele ajuda a manter tudo no lugar, com montagem simples e uso intuitivo por qualquer pessoa da família.",
    "Para escolher bem, confira o espaço disponível, o tipo de uso e o material antes de comprar o seu.",
    "Ao comprar na loja, você conta com frete grátis para todo o Brasil e 5% OFF no Pix ou Cripto.",
  ],
  highlights: ["Para celular e tablet", "Ajustável para celular e tablet", "Celular e tablet"],
};
const canned = (item, rich = true) => ({
  title: `${item.title}: guia de uso para o dia a dia`,
  subtitle: "Entenda para que serve, como usar bem e o que observar antes de comprar este produto na prática.",
  paragraphs: rich
    ? [
        `${item.title} é indicado para quem busca praticidade no dia a dia, servindo tanto para uso em casa quanto fora dela.`,
        "Entre os destaques reais estão a potência de 10W e a voltagem de 100-240V, que ajudam no uso diário sem complicações.",
        "Para escolher bem, confira a voltagem da tomada, o espaço disponível e o cabo de 1,5 metro antes de comprar.",
        "Ao comprar na loja, você conta com frete grátis para todo o Brasil e 5% OFF no Pix ou Cripto.",
      ]
    : THIN.paragraphs,
  highlights: rich ? [item.title, "Potência de 10W e voltagem de 100-240V", `${item.title} com potência de 10W`] : THIN.highlights,
  tags: item.title
    .toLowerCase()
    .split(" ")
    .filter((word, index, all) => index < 4 && all.indexOf(word) === index)
    .slice(0, 3),
  category: "Tecnologia",
  product_slugs: [item.slug],
});
const reply = (article) => ({ content: JSON.stringify(article), finishReason: "stop", usage: { prompt_tokens: 400, completion_tokens: 300 } });
const groq = (handler) => {
  const seen = [];
  const call = async (key, messages) => {
    seen.push({ key, messages });
    return handler(key, messages, seen.length);
  };
  return { call, seen };
};

test("limpeza de texto e slug: aspas curvas, travessões, zero width, emoji e acentos", () => {
  assert.equal(cleanText("Título “com aspas” – travessão… e ‘apóstrofo’"), 'Título "com aspas" - travessão... e \'apóstrofo\'');
  assert.equal(cleanText("Texto\u200B invisível\u00A0com espaço de NBSP e emoji 🎉 ou símbolo ™"), "Texto invisível com espaço de NBSP e emoji ou símbolo");
  assert.equal(cleanText("  dois   espaços\t e quebra\nde linha  "), "dois espaços e quebra de linha");
  assert.equal(slugify("Fone de Ouvido Bluetooth TWS — 2 em 1!"), "fone-de-ouvido-bluetooth-tws-2-em-1");
  assert.equal(slugify("Ação e Reação: Acentuação Ç"), "acao-e-reacao-acentuacao-c");
  assert.equal(slugify("a".repeat(120)).length, 80);
  assert.equal(slugify("!!!"), "");
  assert.equal(uniqueSlug("guia-de-uso", new Set()), "guia-de-uso");
  assert.equal(uniqueSlug("guia-de-uso", new Set(["guia-de-uso"])), "guia-de-uso-2");
  assert.equal(uniqueSlug("guia-de-uso", new Set(["guia-de-uso", "guia-de-uso-2", "guia-de-uso-3"])), "guia-de-uso-4");
});

test("parseArgs: --count padrão 2, limites e --dry-run", () => {
  assert.deepEqual(parseArgs([]), { dryRun: false, count: 2, indexNow: true });
  assert.deepEqual(parseArgs(["--dry-run", "--count=3"]), { dryRun: true, count: 3, indexNow: true });
  assert.throws(() => parseArgs(["--count=0"]), /1 a 10/);
  assert.throws(() => parseArgs(["--count=11"]), /1 a 10/);
  assert.throws(() => parseArgs(["--count=abc"]), /1 a 10/);
  assert.throws(() => parseArgs(["--force"]), /opção desconhecida/);
});

test("loadKeys: ambiente primeiro, depois o arquivo com valores entre aspas, sem repetir e sem expor a chave", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chaves-"));
  const file = path.join(dir, "chaves.env");
  fs.writeFileSync(file, 'OUTRA="x"\nGROQ_API_KEY="chave-arquivo-um"\nexport GROQ_API_KEY_3=\'chave-arquivo-tres\'\nGROQ_API_KEY_2=chave-arquivo-dois\nGROQ_API_KEY_10 = "chave-arquivo-dez"\nGROQ_API_KEY_2="chave-arquivo-dois"\nGROQ_API_KEY_X="ignorar"\n');
  assert.deepEqual(loadKeys({ env: {}, file }), ["chave-arquivo-um", "chave-arquivo-dois", "chave-arquivo-tres", "chave-arquivo-dez"]);
  assert.deepEqual(loadKeys({ env: { GROQ_API_KEY_2: "env-dois", GROQ_API_KEY: "env-um" }, file }), ["env-um", "env-dois"]);
  assert.deepEqual(loadKeys({ env: {}, file: path.join(dir, "nao-existe") }), []);
  assert.deepEqual(loadKeys({ env: {}, file: "" }), []);
});

test("parseArticle: JSON estrito, com ou sem cercas de markdown", () => {
  assert.deepEqual(parseArticle('{"title":"Ok"}'), { article: { title: "Ok" }, problem: "" });
  assert.equal(parseArticle('```json\n{"title":"Ok"}\n```').article.title, "Ok");
  assert.equal(parseArticle('Segue o artigo: {"title":"Ok"} ').article.title, "Ok");
  assert.equal(parseArticle("[1,2]").article, null);
  assert.equal(parseArticle("sem json").article, null);
  assert.equal(parseArticle('{"title":"Ok",').article, null);
  assert.match(parseArticle('{"title":').problem, /não contém um objeto JSON/);
  assert.match(parseArticle('{"title":"Ok", "x": }').problem, /JSON inválido ou cortado/);
});

test("seleção: pula produtos já publicados, fora do feed e inativos, um por categoria, com vídeo e fatos primeiro", () => {
  const posts = [EXISTING, { ...EXISTING, slug: "outro", products: [PRODUCTS[3].slug] }];
  const chosen = pickCandidates(PRODUCTS, posts, 10, { [PRODUCTS[0].slug]: PRODUCTS[0].details, [PRODUCTS[1].slug]: PRODUCTS[1].details, [PRODUCTS[3].slug]: PRODUCTS[3].details });
  assert.deepEqual(
    chosen.map((item) => item.slug),
    [PRODUCTS[1].slug, PRODUCTS[2].slug],
  );
  const details = Object.fromEntries(PRODUCTS.map((item) => [item.slug, item.details]));
  const one = pickCandidates(PRODUCTS, [], 1, details);
  assert.equal(one.length, 3);
  assert.equal(one[0].slug, PRODUCTS[1].slug);
  assert.equal(pickCandidates(PRODUCTS, [], 2, details).length, 3);
  assert.equal(pickCandidates(PRODUCTS, [], 50, details, 4).length, 3);
  assert.deepEqual(pickCandidates(PRODUCTS, [], 50, details).map((item) => item.video_url ? "video" : "sem"), ["video", "video", "sem"]);
  const related = relatedProducts(PRODUCTS[0], PRODUCTS);
  assert.deepEqual(related.map((item) => item.slug), [PRODUCTS[1].slug]);
  assert.equal(relatedProducts(PRODUCTS[3], PRODUCTS).length, 0);
});

test("fatos: só linhas reais do produto, sem frete, embalagem, título ecoado, título de seção nem opinião de cliente", () => {
  assert.deepEqual(factsOf(PRODUCTS[0], { [PRODUCTS[0].slug]: PRODUCTS[0].details }), ["Potência: 10W", "Voltagem: 100-240V", "Cabo de 1,5 metro em nylon trançado"]);
  assert.deepEqual(factsOf(PRODUCTS[2], { [PRODUCTS[2].slug]: PRODUCTS[2].details }), []);
  assert.deepEqual(factsOf(PRODUCTS[0], {}), []);
});

test("validateArticle: aceita artigo correto e descarta só os destaques sem base no título e nos fatos", () => {
  const item = PRODUCTS[0];
  const facts = factsOf(item, { [item.slug]: item.details });
  const { problems, value } = validateArticle(canned(item), { product: item, allowedSlugs: [item.slug], facts, products: PRODUCTS });
  assert.deepEqual(problems, []);
  assert.equal(value.title, `${item.title}: guia de uso para o dia a dia`);
  assert.deepEqual(value.highlights, [item.title, "Potência de 10W e voltagem de 100-240V", `${item.title} com potência de 10W`]);
  assert.equal(value.category, "Tecnologia");
  const thin = validateArticle(canned(PRODUCTS[2], false), { product: PRODUCTS[2], allowedSlugs: [PRODUCTS[2].slug], facts: [] });
  assert.deepEqual(thin.problems, []);
  assert.equal(thin.value.highlights.length, 3);
  assert.equal(validateArticle(canned(PRODUCTS[2]), { product: PRODUCTS[2], allowedSlugs: [PRODUCTS[2].slug], facts: [] }).problems.some((problem) => /número sem base/.test(problem)), true);
  assert.equal(matchesSearch("caixa de som", PRODUCTS), true);
  assert.equal(matchesSearch("Caixa SOM Display", PRODUCTS), true);
  assert.equal(matchesSearch("guia de uso", PRODUCTS), false);
  assert.equal(matchesSearch("produto inativo", PRODUCTS), false);
  assert.equal(matchesSearch("   ", PRODUCTS), false);
  assert.deepEqual(suggestTags(PRODUCTS[1], PRODUCTS), ["caixa de som", "som bluetooth portátil", "portátil com display", "caixa de som bluetooth", "bluetooth portátil com display", "portátil com display led", "som bluetooth", "bluetooth portátil"]);
  assert.deepEqual(suggestTags(PRODUCTS[3], PRODUCTS), ["lâmpada led inteligente", "inteligente com controle", "controle por voz", "led inteligente com controle", "lâmpada led", "led inteligente"]);
  assert.deepEqual(suggestTags({ title: "Barbeador Elétrico 2 em 1 para Homens Aparador de Barba" }, [...PRODUCTS, { title: "Barbeador Elétrico 2 em 1 para Homens Aparador de Barba", active: 1 }]), ["aparador de barba", "homens aparador de barba", "barbeador elétrico", "homens aparador"]);
  assert.deepEqual(suggestTags({ title: "Abc Def" }, PRODUCTS), []);
});

test("validateArticle: recusa JSON fora do formato, termos proibidos, preço, slug inventado e categoria fora da lista", () => {
  const item = PRODUCTS[0];
  const facts = factsOf(item, { [item.slug]: item.details });
  const check = (article, extra = {}) => validateArticle(article, { product: item, allowedSlugs: [item.slug, PRODUCTS[2].slug], facts: facts, products: PRODUCTS, ...extra }).problems.join(" | ");
  assert.match(check({ ...canned(item), title: undefined }), /title ausente/);
  assert.match(check({ ...canned(item), paragraphs: "texto" }), /paragraphs ausente/);
  assert.match(check({ ...canned(item), paragraphs: canned(item).paragraphs.slice(0, 2) }), /paragraphs com 2 itens/);
  assert.match(check({ ...canned(item), paragraphs: canned(item).paragraphs.concat(["Quinto parágrafo fora do combinado de três ou quatro parágrafos."]) }), /paragraphs com 5 itens/);
  assert.match(check({ ...canned(item), title: "Curto" }), /title fora do tamanho/);
  assert.match(check({ ...canned(item), paragraphs: [canned(item).paragraphs[0], "Parágrafo que cura qualquer doença e emagrece em uma semana de uso.", canned(item).paragraphs[2], canned(item).paragraphs[3]] }), /termo proibido: "cura"/);
  assert.match(check({ ...canned(item), subtitle: "O melhor fone do mercado por apenas R$ 99,90 na promoção desta semana." }), /preço, prazo ou promoção: "r\$"/);
  assert.match(check({ ...canned(item), paragraphs: [canned(item).paragraphs[0], "Entrega em 5 a 10 dias úteis para todo o Brasil com código de rastreio incluso.", canned(item).paragraphs[2], canned(item).paragraphs[3]] }), /preço, prazo ou promoção/);
  assert.match(check({ ...canned(item), category: "Saúde" }), /category fora da lista/);
  assert.match(check({ ...canned(item), tags: ["caixa de som", "Caixa de SOM", "display led"] }), /tags repetidas/);
  assert.match(check({ ...canned(item), tags: ["tecnologia", "display led", "bluetooth"] }), /tag igual ao nome da categoria/);
  assert.match(check({ ...canned(item), tags: ["guia de uso", "como escolher", "display led"] }), /tags sem resultado na busca da loja/);
  assert.equal(check({ ...canned(item), tags: ["guia de uso", "caixa de som", "display led", "bluetooth caixa"] }, { products: PRODUCTS }).match(/tag sem resultado/), null);
  assert.match(check({ ...canned(item), tags: ["guia de uso", "como escolher", "display led"] }, { products: undefined }), /^$/);
  assert.match(check({ ...canned(item), product_slugs: ["slug-inventado"] }), /product_slugs/);
  assert.match(check({ ...canned(item), product_slugs: [PRODUCTS[2].slug] }), /product_slugs/);
  assert.equal(check({ ...canned(item), product_slugs: [item.slug, PRODUCTS[2].slug] }), "");
  assert.match(check({ ...canned(item), paragraphs: [canned(item).paragraphs[0], "A bateria de 5000mAh rende até 20 horas seguidas de uso.", canned(item).paragraphs[2], canned(item).paragraphs[3]] }), /número sem base nos fatos \(5000, 20\)/);
  assert.match(check({ ...canned(item), highlights: ["Corte preciso e ajuste de comprimento", "Motor potente que dura mais"] }), /destaques sem base/);
  assert.match(check({ ...canned(item), paragraphs: [canned(item).paragraphs[0], "As baterias estão incluídas no conjunto.", canned(item).paragraphs[2], canned(item).paragraphs[3]] }, { facts: [...facts, "Baterias incluídas: no"] }), /frase contraria o fato "Baterias incluídas: no"/);
  assert.doesNotMatch(check({ ...canned(item), paragraphs: [canned(item).paragraphs[0], "Funciona sem a necessidade de baterias incluídas no conjunto.", canned(item).paragraphs[2], canned(item).paragraphs[3]] }, { facts: [...facts, "Baterias incluídas: no"] }), /contraria/);
  assert.equal(BLOG_CATEGORIES.includes("Tecnologia") && BLOG_CATEGORIES.includes("Casa e Cozinha"), true);
});

test("gerador: grava 2 posts em posts.json, com slug e produto novos, roda o SEO e não repete produto em execuções seguintes", async () => {
  const data = dataset(PRODUCTS, [EXISTING]);
  const { call, seen } = groq((_key, messages) => {
    const user = JSON.parse(messages[1].content);
    return reply(canned(PRODUCTS.find((item) => item.slug === user.produto_principal.slug), user.produto_principal.fatos.length > 0));
  });
  const logs = [];
  const summary = await run({ count: 2, dataDir: data.dataDir, publicDir: data.publicDir, keys: KEYS, call, log: (line) => logs.push(line), now: NOW });
  assert.equal(summary.generated.length, 2);
  assert.deepEqual(summary.skipped, []);
  assert.equal(summary.date, "2026-12-08");
  assert.equal(summary.keys, 3);
  assert.equal(seen.length, 2);
  assert.deepEqual(seen.map((entry) => entry.key), ["chave-a", "chave-b"]);
  assert.equal(seen.every((entry) => entry.messages[0].role === "system" && /SOMENTE com um objeto JSON/.test(entry.messages[0].content) && entry.messages[1].role === "user"), true);
  const prompt = JSON.parse(seen[0].messages[1].content);
  assert.equal(prompt.produto_principal.slug, PRODUCTS[1].slug);
  assert.equal(prompt.base_para_destaques[0], PRODUCTS[1].title);
  assert.equal(prompt.tags_sugeridas[0], "caixa de som");
  assert.equal(prompt.tags_sugeridas[1], "som bluetooth portátil");
  assert.doesNotMatch(JSON.stringify(seen.map((entry) => entry.messages)), /chave-a|chave-b/);

  const posts = JSON.parse(fs.readFileSync(data.postsFile, "utf8"));
  assert.equal(posts.length, 3);
  const [first, second] = posts.slice(1);
  for (const post of [first, second]) {
    assert.equal(post.date, "2026-12-08");
    assert.equal(post.category, "Tecnologia");
    assert.equal(post.body.length, 4);
    assert.equal(Array.isArray(post.highlights) && post.highlights.length >= 2, true);
    assert.equal(Array.isArray(post.tags) && post.tags.length >= 3, true);
    assert.equal(post.video, "https://video.aliexpress-media.com/x.mp4");
    assert.equal(post.image, PRODUCTS.find((item) => item.slug === post.products[0]).images[0]);
  }
  assert.equal(first.products[0], PRODUCTS[1].slug);
  assert.equal(second.products[0], PRODUCTS[2].slug);
  assert.equal(new Set(posts.map((post) => post.slug)).size, 3);
  assert.equal(fs.readFileSync(data.postsFile, "utf8").endsWith("\n"), true);
  for (const file of ["sitemap.xml", "merchant-feed.xml", "robots.txt", "llms.txt"]) assert.ok(fs.existsSync(path.join(data.publicDir, file)), file);
  const sitemap = fs.readFileSync(path.join(data.publicDir, "sitemap.xml"), "utf8");
  assert.ok(sitemap.includes(`/blog/${first.slug}</loc>`) && sitemap.includes(`/blog/${second.slug}</loc>`));
  assert.ok(logs.some((line) => /^sitemap\.xml: 17 URLs/.test(line)), logs.join("\n"));
  assert.equal(logs.join("\n").includes("chave-a"), false);

  const again = await run({ count: 2, dataDir: data.dataDir, publicDir: data.publicDir, keys: KEYS, call, log: () => {}, now: NOW });
  assert.equal(again.generated.length, 1);
  assert.equal(again.generated[0].product.slug, PRODUCTS[3].slug);
  assert.equal(JSON.parse(fs.readFileSync(data.postsFile, "utf8")).length, 4);
});

test("gerador: roda para a próxima chave no 429, manda o motivo da recusa na nova tentativa e desiste após 3 tentativas", async () => {
  const data = dataset(PRODUCTS, [EXISTING]);
  let calls = 0;
  const { call, seen } = groq((_key, messages) => {
    calls++;
    const user = JSON.parse(messages[1].content);
    const item = PRODUCTS.find((entry) => entry.slug === user.produto_principal.slug);
    if (item.slug === PRODUCTS[1].slug && calls === 1) {
      const error = new Error("HTTP 429 no Groq");
      error.status = 429;
      error.retryable = true;
      throw error;
    }
    if (item.slug === PRODUCTS[1].slug && calls === 2) return { ...reply(canned(item)), finishReason: "length" };
    if (item.slug === PRODUCTS[1].slug && calls === 3) return reply({ ...canned(item), highlights: ["Motor potente que dura mais", "Corte preciso e uniforme"] });
    if (item.slug === PRODUCTS[1].slug && calls === 4) return reply({ ...canned(item), subtitle: "Aparelho revolucionário com resultado terapêutico." });
    return reply(canned(item, user.produto_principal.fatos.length > 0));
  });
  const summary = await run({ count: 2, dataDir: data.dataDir, publicDir: data.publicDir, keys: KEYS, call, log: () => {}, now: NOW });
  assert.deepEqual(
    summary.generated.map((entry) => [entry.product.slug, entry.attempts]),
    [[PRODUCTS[2].slug, 1], [PRODUCTS[3].slug, 1]],
  );
  assert.equal(summary.skipped.length, 1);
  assert.equal(summary.skipped[0].product.slug, PRODUCTS[1].slug);
  assert.equal(summary.skipped[0].reasons.length, 3);
  assert.match(summary.skipped[0].reasons.at(-1), /termo proibido: "revolucionario"/);
  assert.deepEqual(
    seen.map((entry) => entry.key),
    ["chave-a", "chave-b", "chave-c", "chave-a", "chave-b", "chave-c"],
  );
  assert.deepEqual(seen.map((entry) => entry.messages.length), [2, 2, 3, 3, 2, 2]);
  assert.match(seen[2].messages[2].content, /Sua resposta anterior foi recusada[\s\S]*cortada antes do fim do JSON/);
  assert.match(seen[3].messages[2].content, /cortada antes do fim do JSON[\s\S]*destaques sem base/);
  assert.equal(JSON.parse(fs.readFileSync(data.postsFile, "utf8")).length, 3);
});

test("gerador: --dry-run chama o modelo e não grava nada; sem chave nenhuma, erro claro; com todas as chaves falhando, pula sem gravar", async () => {
  const data = dataset(PRODUCTS, [EXISTING]);
  const before = fs.readFileSync(data.postsFile, "utf8");
  const { call } = groq((_key, messages) => reply(canned(PRODUCTS.find((item) => item.slug === JSON.parse(messages[1].content).produto_principal.slug), JSON.parse(messages[1].content).produto_principal.fatos.length > 0)));
  const dry = await run({ count: 1, dryRun: true, dataDir: data.dataDir, publicDir: data.publicDir, keys: KEYS, call, log: () => {}, now: NOW });
  assert.equal(dry.generated.length, 1);
  assert.equal(fs.readFileSync(data.postsFile, "utf8"), before);
  assert.equal(fs.existsSync(path.join(data.publicDir, "sitemap.xml")), false);
  await assert.rejects(run({ dataDir: data.dataDir, keys: [], call, log: () => {} }), /nenhuma chave do Groq/);
  const invalid = await run({ dataDir: data.dataDir, publicDir: data.publicDir, keys: KEYS, call: () => Promise.resolve({ content: "isso não é JSON", finishReason: "stop", usage: null }), log: () => {}, now: NOW });
  assert.equal(invalid.generated.length, 0);
  assert.match(invalid.skipped[0].reason, /não contém um objeto JSON/);
  assert.equal(invalid.usage.requests, 9);
  const failing = await run({ dataDir: data.dataDir, publicDir: data.publicDir, keys: ["k1", "k2"], call: async () => { const error = new Error("HTTP 500 no Groq"); error.status = 500; error.retryable = true; throw error; }, log: () => {}, now: NOW });
  assert.equal(failing.generated.length, 0);
  assert.equal(failing.skipped.length, 3);
  assert.match(failing.skipped[0].reason, /todas as 2 chaves falharam \(chave 1: HTTP 500 no Groq; chave 2: HTTP 500 no Groq\)/);
  assert.equal(fs.readFileSync(data.postsFile, "utf8"), before);
});
