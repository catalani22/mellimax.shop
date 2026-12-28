import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { GOOGLE_CATEGORY_IDS, GOOGLE_TAXONOMY, googleProductCategory } from "../../src/lib/googleCategory.js";
import { buildFeed, buildLlms, buildRobots, buildSitemap, validatePosts, MAX_SITEMAP_URLS, SHIPPING_SERVICES, feedFields } from "../../scripts/generate_seo.mjs";
import { AI_INFO } from "../../src/lib/aiInfo.js";
import { STORE } from "../../src/lib/store.js";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const taxonomy = JSON.parse(read("tests/fixtures/google-product-category.json"));
const catalog = JSON.parse(read("public/data/catalog.json"));
const feed = catalog.filter((product) => product.images.length);

test("google_product_category: todo id do mapeamento existe na taxonomia oficial do Google em pt-BR", () => {
  assert.match(taxonomy._versao, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(taxonomy._versao, GOOGLE_TAXONOMY.split(" ")[1]);
  assert.match(taxonomy._fonte, /taxonomy-with-ids\.pt-BR\.txt$/);
  assert.ok(new Set(GOOGLE_CATEGORY_IDS).size > 300);
  for (const id of GOOGLE_CATEGORY_IDS) assert.ok(taxonomy[id], `id ${id} fora da taxonomia`);
  assert.equal(taxonomy[2425], "Casa e jardim > Iluminação > Lâmpadas");
  assert.equal(taxonomy[543626], "Eletrônicos > Áudio > Componentes para equipamentos de áudio > Fones de ouvido e headsets > Fones de ouvido");
  assert.equal(taxonomy[1112], "Artigos esportivos > Artigos para prática de esportes > Futebol > Bolas de futebol");
});

test("google_product_category: categoria da loja e título do produto levam a categoria certa do Google", () => {
  const map = googleProductCategory;
  assert.equal(map("Casa, Móveis e Decoração > Iluminação Residencial > Lâmpadas", "Lâmpada LED 9W Bivolt Soquete E27"), 2425);
  assert.equal(map("Eletrônicos, Áudio e Vídeo > Áudio", "Fone de Ouvido Bluetooth TWS com Display LED"), 543626);
  assert.equal(map("Informática", "Fone de Ouvido Bluetooth sem Fio com Cancelamento"), 543626);
  assert.equal(map("Informática", "Suporte de Mesa Ajustável para Celular e Tablet"), 264);
  assert.equal(map("Celulares e Telefones > Acessórios para Celulares", "Smartwatch Relógio Inteligente Esportivo"), 500009);
  assert.equal(map("Celulares e Telefones > Acessórios para Celulares", "Capinha Transparente para Celular"), 264);
  assert.equal(map("Esportes e Fitness > Futebol", "Bola de Futebol Society Oficial"), 1112);
  assert.equal(map("Brinquedos e Hobbies > Brinquedos", "Quebra-Cabeça 1000 Peças"), 3867);
  assert.equal(map("Pet Shop > Cães", "Caminha Pet Cama para Cachorro Impermeável"), 4434);
  assert.equal(map("Pet Shop > Cães", "Arranhador Torre para Gato"), 4);
  assert.equal(map("Beleza e Cuidado Pessoal > Artefatos para Cabelo", "Máquina de Cortar Cabelo Profissional"), 533);
  assert.equal(map("Beleza e Cuidado Pessoal", "Lâmpada de Unha para Manicure"), 478);
  assert.equal(map("Acessórios para Veículos", "Câmera de Ré para Carro"), 6968);
  assert.equal(map("Construção", "Extensão Elétrica com 6 Tomadas"), 4789);
  assert.equal(map("Eletrodomésticos > Pequenos Eletrodomésticos", "Air Fryer 5 Litros"), 738);
  assert.equal(map("Antiguidades e Coleções"), 216);
  assert.equal(map("Importados", "Luminária LED de Mesa Dobrável"), 4636);
  assert.equal(map("Importados", "Xpto Sem Palavra Conhecida"), 0);
});

test("google_product_category: todos os itens do feed recebem categoria e o feed publicado leva o campo em cada item", () => {
  const without = feed.filter((product) => !googleProductCategory(product.category, product.title));
  assert.deepEqual(without.map((product) => product.slug), []);
  const xml = read("public/merchant-feed.xml");
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  assert.equal(items.length, feed.length);
  const ids = items.map((item) => item.match(/<g:google_product_category>(\d+)<\/g:google_product_category>/)?.[1]);
  assert.ok(ids.every(Boolean), "item sem google_product_category");
  for (const id of ids) assert.ok(taxonomy[id], `id ${id} fora da taxonomia`);
  assert.equal(new Set(ids).size > 100, true);
  const categories = new Map(ids.map((id) => [id, (taxonomy[id] ?? "").split(" > ")[0]]));
  assert.ok([...categories.values()].includes("Casa e jardim") && [...categories.values()].includes("Eletrônicos"));
});

test("buildFeed: item com google_product_category, preço, frete grátis e sem custo ou nota do fornecedor", () => {
  const product = { ...catalog[0], category: "Eletrônicos, Áudio e Vídeo > Áudio", title: "Caixa de Som Bluetooth " };
  const { feed: xml, categorized } = buildFeed([product], {});
  assert.equal(categorized, 1);
  assert.match(xml, /<g:google_product_category>2154<\/g:google_product_category>/);
  assert.match(xml, /<g:shipping>\n\s*<g:country>BR<\/g:country>\n\s*<g:service>Nacional 4 a 8 dias úteis<\/g:service>\n\s*<g:price>0.00 BRL<\/g:price>\n\s*<\/g:shipping>/);
  assert.match(xml, /<g:brand>MeLLi Max Shop<\/g:brand>/);
  assert.doesNotMatch(xml, /cost|supplier|rating|orders_count|multiplicador|margem|lucro/);
  assert.match(xml, /<g:image_link>[^<]*\.jpg[^<]*<\/g:image_link>/);
});

test("buildFeed: feed do Merchant completo com identificador, frete por origem, marca real quando existe e imagens adicionais", () => {
  const china = { ...catalog.find((product) => product.origin_badge === "CN"), title: "Lige relógio masculino à prova d'água" };
  const branded = buildFeed([china], { [china.slug]: { intro: ["Relógio com pulseira de aço."], sections: [], images: ["https://ae01.alicdn.com/kf/a.jpg", "https://ae01.alicdn.com/kf/b.jpg"], brand: "Lige", model: "M8", gtin: "7891234567895", mpn: "" } });
  assert.equal(branded.branded, 1);
  assert.match(branded.feed, /<g:brand>Lige<\/g:brand>/);
  assert.match(branded.feed, /<g:gtin>7891234567895<\/g:gtin>/);
  assert.doesNotMatch(branded.feed, /<g:identifier_exists>/);
  assert.doesNotMatch(branded.feed, /<g:mpn>/);
  assert.match(branded.feed, /<g:shipping_label>Importado<\/g:shipping_label>/);
  assert.match(branded.feed, /<g:ships_from_country>CN<\/g:ships_from_country>/);
  assert.match(branded.feed, /<g:service>Importado 12 a 22 dias úteis<\/g:service>/);
  assert.equal((branded.feed.match(/<g:additional_image_link>/g) ?? []).length, 1);
  const plain = buildFeed([{ ...china, origin_badge: "BR" }], { [china.slug]: { intro: ["Produto nacional."], sections: [], brand: "Genérica", gtin: "123", mpn: "ABC-1" } });
  assert.match(plain.feed, /<g:brand>MeLLi Max Shop<\/g:brand>/);
  assert.match(plain.feed, /<g:identifier_exists>no<\/g:identifier_exists>/);
  assert.match(plain.feed, /<g:shipping_label>Nacional<\/g:shipping_label>/);
  assert.match(plain.feed, /<g:ships_from_country>BR<\/g:ships_from_country>/);
  assert.match(plain.feed, /<g:service>Nacional 4 a 8 dias úteis<\/g:service>/);
  assert.match(plain.feed, /<g:condition>new<\/g:condition>/);
  assert.doesNotMatch(plain.feed, /<g:mpn>|<g:gtin>/);
  assert.equal(feedFields({ origin_badge: "CN" }, {}).brand, "MeLLi Max Shop");
  assert.equal(feedFields({ origin_badge: "XX" }, {}).shippingService, SHIPPING_SERVICES.CN);
});

test("buildSitemap: até 50.000 URLs fica um urlset único com home, blog, posts, institucionais e produtos", () => {
  const products = Array.from({ length: 40 }, (_, i) => ({ slug: `produto-${i}` }));
  const posts = [{ slug: "post-1", date: "2026-12-02" }, { slug: "post-2", date: "2026-12-01", updated: "2026-12-05" }];
  const result = buildSitemap(products, posts);
  assert.equal(result.index, false);
  assert.equal(result.total, 51);
  assert.deepEqual(result.files.map((file) => file.name), ["sitemap.xml"]);
  assert.match(result.files[0].xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  assert.equal((result.files[0].xml.match(/<url>/g) ?? []).length, 51);
  assert.match(result.files[0].xml, /<loc>https:\/\/mellimax\.shop\/ai-info<\/loc>/);
  for (const route of ["/privacidade", "/termos", "/contato"]) assert.ok(result.files[0].xml.includes(`<loc>https://mellimax.shop${route}</loc>`), route);
  assert.match(result.files[0].xml, /<loc>https:\/\/mellimax\.shop\/produto\/produto-39<\/loc>/);
  assert.match(result.files[0].xml, /<loc>https:\/\/mellimax\.shop\/blog\/post-2<\/loc>\n    <lastmod>2026-12-05<\/lastmod>/);
  assert.doesNotMatch(result.files[0].xml, /painel-mx/);
});

test("buildSitemap: acima de 50.000 URLs vira sitemapindex com arquivos de até 50.000 URLs", () => {
  const products = Array.from({ length: 2 * MAX_SITEMAP_URLS + 7 }, (_, i) => ({ slug: `produto-${i}` }));
  const posts = [{ slug: "post-1", date: "2026-12-02" }];
  const result = buildSitemap(products, posts);
  assert.equal(result.index, true);
  assert.equal(result.total, 2 * MAX_SITEMAP_URLS + 17);
  assert.deepEqual(result.files.map((file) => file.name), ["sitemap-1.xml", "sitemap-2.xml", "sitemap-3.xml", "sitemap.xml"]);
  const parts = result.files.slice(0, 3);
  assert.deepEqual(
    parts.map((part) => (part.xml.match(/<url>/g) ?? []).length),
    [MAX_SITEMAP_URLS, MAX_SITEMAP_URLS, 17],
  );
  for (const part of parts) assert.match(part.xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset /);
  const index = result.files[3].xml;
  assert.match(index, /<sitemapindex xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  assert.deepEqual(index.match(/<loc>[^<]+<\/loc>/g), ["<loc>https://mellimax.shop/sitemap-1.xml</loc>", "<loc>https://mellimax.shop/sitemap-2.xml</loc>", "<loc>https://mellimax.shop/sitemap-3.xml</loc>"]);
  assert.match(index, /<loc>https:\/\/mellimax\.shop\/sitemap-1\.xml<\/loc>\n    <lastmod>2026-12-02<\/lastmod>/);
  assert.equal(index.includes("/produto/"), false);
  assert.ok(parts.every((part) => Buffer.byteLength(part.xml) < 50 * 1024 * 1024));
});

test("validatePosts: aceita tags e destaques opcionais e recusa os inválidos", () => {
  const slugs = new Set(catalog.map((product) => product.slug));
  const base = {
    slug: "post-valido",
    title: "Título",
    subtitle: "Subtítulo",
    date: "2026-12-08",
    category: "Tecnologia",
    image: "https://img.example/a.jpg",
    products: [catalog[0].slug],
    body: ["Parágrafo um.", "Parágrafo dois.", "Parágrafo três."],
  };
  assert.deepEqual(validatePosts([base], slugs), []);
  assert.deepEqual(validatePosts([{ ...base, tags: ["fone de ouvido", "tecnologia"], highlights: ["Destaque um", "Destaque dois"] }], slugs), []);
  assert.match(validatePosts([{ ...base, tags: [] }], slugs)[0], /tags inválidas/);
  assert.match(validatePosts([{ ...base, tags: ["ok", "  "] }], slugs)[0], /tags inválidas/);
  assert.match(validatePosts([{ ...base, highlights: ["só um", 42] }], slugs)[0], /destaques inválidos/);
  assert.match(validatePosts([{ ...base, products: ["nao-existe"] }], slugs)[0], /produto inexistente/);
  assert.match(validatePosts([base, { ...base }], slugs)[0], /slug duplicado/);
});

test("sitemap e posts publicados: urlset único hoje, com cada post do blog e sem painel", () => {
  const posts = JSON.parse(read("public/data/posts.json"));
  const xml = read("public/sitemap.xml");
  assert.match(xml, /<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  for (const post of posts) assert.ok(xml.includes(`<loc>${STORE.url}/blog/${post.slug}</loc>`), post.slug);
  assert.doesNotMatch(xml, /painel-mx/);
  assert.equal(fs.existsSync(new URL("../../public/sitemap-1.xml", import.meta.url)), false);
});

test("buildRobots: rastreadores de IA liberados com as mesmas regras do resto do site, /painel-mx e /api/ fechados", () => {
  const robots = buildRobots();
  const groups = robots.split(/(?=^User-agent: )/m).map((block) => block.split("\n\n")[0]);
  const agents = groups.map((block) => block.split("\n")[0].replace("User-agent: ", ""));
  assert.equal(agents[0], "*");
  assert.deepEqual(agents.slice(1), ["OAI-SearchBot", "ChatGPT-User", "GPTBot", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "Applebot-Extended"]);
  for (const block of groups) {
    assert.deepEqual(block.split("\n").slice(1), ["Disallow: /painel-mx", "Disallow: /api/", "Disallow: /minha-conta", "Disallow: /checkout", "Disallow: /pedido/", "Disallow: /avaliar/", "Allow: /"]);
  }
  assert.ok(robots.endsWith("Sitemap: https://mellimax.shop/sitemap.xml\n"));
  assert.equal(read("public/robots.txt"), robots);
  assert.equal(read("public/llms.txt"), buildLlms());
});

test("buildLlms: ficha da loja em texto puro com departamentos, políticas, contato e links canônicos", () => {
  const llms = buildLlms();
  assert.ok(llms.startsWith("# MeLLi Max Shop\n\n> Importação direta e estoque no Brasil com frete grátis.\n"));
  assert.ok(llms.includes("https://mellimax.shop/ai-info"));
  for (const section of AI_INFO.sections) assert.ok(llms.includes(`\n## ${section.heading}\n`), section.heading);
  for (const path of ["/", "/faq", "/envios", "/trocas", "/blog"]) assert.ok(llms.includes(`](https://mellimax.shop${path})`), path);
  assert.match(llms, /frete grátis/i);
  assert.match(llms, /7 dias após o recebimento para desistir da compra/);
  assert.match(llms, /suporte@mellimax\.shop/);
  assert.doesNotMatch(llms, /NETUNO|CNPJ|painel-mx|mercado|peritocatalani/i);
});
