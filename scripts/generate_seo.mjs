import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isValidGtin, realBrand } from "../src/lib/contentRules.js";
import { apparelAttributes, isApparelCategory } from "../src/lib/feedAttributes.js";
import { googleProductCategory } from "../src/lib/googleCategory.js";
import { AI_INFO, AI_INFO_URL } from "../src/lib/aiInfo.js";
import { LEGAL_PAGES } from "../src/lib/legal.js";
import { productImage } from "../src/lib/images.js";
import { INDEXNOW_KEY } from "../src/lib/indexNow.js";
import { SHARD_COUNT, shardFile } from "../src/lib/shards.js";
import { STORE } from "../src/lib/store.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "public", "data");
const PUBLIC_DIR = path.join(ROOT, "public");
const STATIC_LASTMOD = "2026-12-02";
const MAX_TITLE = 150;
const MAX_DESCRIPTION = 500;
export const MAX_SITEMAP_URLS = 50000;
const MAX_SITEMAP_BYTES = 50 * 1024 * 1024;

const escapeXml = (value) =>
  String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const cleanText = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

const truncate = (value, max) => {
  const text = cleanText(value);
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const boundary = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(" "));
  return `${cut.slice(0, boundary >= Math.floor(max * 0.6) ? boundary : max - 1).trimEnd()}…`;
};

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

export const loadDetails = (dir = path.join(DATA_DIR, "details")) =>
  Object.assign({}, ...Array.from({ length: SHARD_COUNT }, (_, index) => readJson(path.join(dir, shardFile(index)))));

export const loadCatalog = (dir = DATA_DIR) => readJson(path.join(dir, "catalog.json"));
export const loadPosts = (dir = DATA_DIR) => readJson(path.join(dir, "posts.json"));

function productDescription(details, slug) {
  const entry = details[slug];
  if (!entry) return "";
  const parts = [...(entry.intro ?? []), ...((entry.sections ?? []).flatMap((s) => [s.heading, ...s.items]))];
  return cleanText(parts.filter(Boolean).join(" "));
}

export const SHIPPING_SERVICES = Object.freeze({ BR: "Nacional 4 a 8 dias úteis", CN: "Importado 12 a 22 dias úteis" });
export const SHIPPING_LABELS = Object.freeze({ BR: "Nacional", CN: "Importado" });
const MAX_ADDITIONAL_IMAGES = 9;
const FEED_EXCLUSIONS_FILE = path.join(ROOT, "db", "feed_exclusions.json");
export const ALL_DESTINATIONS = Object.freeze(["Shopping ads", "Display ads", "Free listings"]);

export const loadFeedExclusions = (file = FEED_EXCLUSIONS_FILE) => {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? Object.fromEntries(Object.entries(data).filter(([sku, reason]) => /^[\w.-]{3,60}$/.test(sku) && typeof reason === "string" && reason.trim())) : {};
  } catch {
    return {};
  }
};

export function feedFields(product, entry = {}) {
  const gtin = isValidGtin(entry.gtin) ? String(entry.gtin).replace(/\D/g, "") : "";
  const brand = realBrand(entry.brand);
  const mpn = brand && entry.mpn ? String(entry.mpn).trim() : "";
  return {
    brand: brand || STORE.name,
    gtin,
    mpn,
    identifierExists: Boolean(gtin || mpn),
    shippingLabel: SHIPPING_LABELS[product.origin_badge] ?? SHIPPING_LABELS.CN,
    shipsFromCountry: product.origin_badge === "BR" ? "BR" : "CN",
    shippingService: SHIPPING_SERVICES[product.origin_badge] ?? SHIPPING_SERVICES.CN,
  };
}

export function buildFeed(products, details, { exclusions = {} } = {}) {
  let categorized = 0;
  let branded = 0;
  let described = 0;
  let attributed = 0;
  let excluded = 0;
  const items = products.map((p) => {
    const entry = details[p.slug] ?? {};
    const title = truncate(p.title, MAX_TITLE);
    const full = productDescription(details, p.slug);
    const description = truncate(full || title, MAX_DESCRIPTION);
    if (full) described++;
    const gallery = Array.isArray(entry.feedImages) && entry.feedImages.length ? entry.feedImages : Array.isArray(entry.images) ? entry.images : [];
    const categoryId = googleProductCategory(p.category, p.title);
    if (categoryId) categorized++;
    const fields = feedFields(p, entry);
    if (fields.brand !== STORE.name) branded++;
    const facts = [...(entry.intro ?? []), ...((entry.sections ?? []).flatMap((section) => [section.heading, ...(section.items ?? [])]))];
    const attributes = apparelAttributes({ title: p.title, category: p.category, facts });
    if (isApparelCategory(p.category)) attributed++;
    const banned = typeof exclusions[p.sku] === "string" ? exclusions[p.sku] : "";
    if (banned) excluded++;
    return [
      "    <item>",
      `      <g:id>${escapeXml(p.sku)}</g:id>`,
      `      <g:title>${escapeXml(title)}</g:title>`,
      `      <g:description>${escapeXml(description)}</g:description>`,
      `      <g:link>${escapeXml(`${STORE.url}/produto/${p.slug}`)}</g:link>`,
      `      <g:image_link>${escapeXml(productImage(p.images[0], 960))}</g:image_link>`,
      ...gallery.slice(1, MAX_ADDITIONAL_IMAGES + 1).map((image) => `      <g:additional_image_link>${escapeXml(productImage(image, 960))}</g:additional_image_link>`),
      "      <g:availability>in_stock</g:availability>",
      `      <g:price>${p.price_brl.toFixed(2)} BRL</g:price>`,
      "      <g:condition>new</g:condition>",
      `      <g:brand>${escapeXml(fields.brand)}</g:brand>`,
      ...(fields.gtin ? [`      <g:gtin>${escapeXml(fields.gtin)}</g:gtin>`] : []),
      ...(fields.mpn ? [`      <g:mpn>${escapeXml(fields.mpn)}</g:mpn>`] : []),
      ...(fields.identifierExists ? [] : ["      <g:identifier_exists>no</g:identifier_exists>"]),
      `      <g:shipping_label>${escapeXml(fields.shippingLabel)}</g:shipping_label>`,
      `      <g:ships_from_country>${escapeXml(fields.shipsFromCountry)}</g:ships_from_country>`,
      "      <g:shipping>",
      "        <g:country>BR</g:country>",
      `        <g:service>${escapeXml(fields.shippingService)}</g:service>`,
      "        <g:price>0.00 BRL</g:price>",
      "      </g:shipping>",
      ...(categoryId ? [`      <g:google_product_category>${categoryId}</g:google_product_category>`] : []),
      ...(attributes.color ? [`      <g:color>${escapeXml(attributes.color)}</g:color>`] : []),
      ...(attributes.gender ? [`      <g:gender>${attributes.gender}</g:gender>`, `      <g:age_group>${attributes.age_group}</g:age_group>`] : []),
      ...(attributes.size ? [`      <g:size>${escapeXml(attributes.size)}</g:size>`] : []),
      `      <g:product_type>${escapeXml(p.category)}</g:product_type>`,
      ...(banned ? ALL_DESTINATIONS.map((destination) => `      <g:excluded_destination>${destination}</g:excluded_destination>`) : []),
      "    </item>",
    ].join("\n");
  });
  const feed = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    `    <title>${escapeXml(`${STORE.name} — Produtos`)}</title>`,
    `    <link>${escapeXml(STORE.url)}</link>`,
    `    <description>${escapeXml(`${STORE.name}: ${STORE.tagline}`)}</description>`,
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
  return { feed, categorized, branded, described, attributed, excluded, shipping: products.filter((p) => p.origin_badge === "BR").length };
}

const urlEntry = (u) => `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`;
const urlset = (urls) => ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls.map(urlEntry), "</urlset>", ""].join("\n");
const sitemapindex = (entries) =>
  [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries.map((entry) => `  <sitemap>\n    <loc>${escapeXml(`${STORE.url}/${entry.name}`)}</loc>\n    <lastmod>${entry.lastmod}</lastmod>\n  </sitemap>`),
    "</sitemapindex>",
    "",
  ].join("\n");

export function buildSitemap(products, posts) {
  const pages = [
    { loc: `${STORE.url}/`, lastmod: STATIC_LASTMOD, changefreq: "daily", priority: "1.0" },
    { loc: `${STORE.url}/blog`, lastmod: posts[0]?.date ?? STATIC_LASTMOD, changefreq: "daily", priority: "0.9" },
    ...posts.map((post) => ({ loc: `${STORE.url}/blog/${post.slug}`, lastmod: post.updated ?? post.date, changefreq: "monthly", priority: "0.8" })),
    ...["/faq", "/envios", "/trocas", AI_INFO.path, ...LEGAL_PAGES.map((page) => page.path)].map((p) => ({ loc: `${STORE.url}${p}`, lastmod: STATIC_LASTMOD, changefreq: "monthly", priority: "0.5" })),
  ];
  const items = [
    ...pages,
    ...products.map((p) => ({ loc: `${STORE.url}/produto/${p.slug}`, lastmod: STATIC_LASTMOD, changefreq: "weekly", priority: "0.8" })),
  ];
  if (items.length <= MAX_SITEMAP_URLS) {
    return { index: false, total: items.length, files: [{ name: "sitemap.xml", xml: urlset(items) }] };
  }
  const parts = [];
  for (let start = 0; start < items.length; start += MAX_SITEMAP_URLS) {
    const slice = items.slice(start, start + MAX_SITEMAP_URLS);
    parts.push({ name: `sitemap-${parts.length + 1}.xml`, lastmod: slice.map((u) => u.lastmod).sort().at(-1), xml: urlset(slice) });
  }
  return { index: true, total: items.length, files: [...parts, { name: "sitemap.xml", xml: sitemapindex(parts) }] };
}

const ROBOTS_BLOCKED = ["/painel-mx", "/api/", "/minha-conta", "/checkout", "/pedido/", "/avaliar/"];
const AI_CRAWLERS = ["OAI-SearchBot", "ChatGPT-User", "GPTBot", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "Applebot-Extended"];

export function buildRobots() {
  const group = (agent) => [`User-agent: ${agent}`, ...ROBOTS_BLOCKED.map((rule) => `Disallow: ${rule}`), "Allow: /", ""].join("\n");
  return [group("*"), "# Assistentes de IA: mesmo acesso dos demais rastreadores", ...AI_CRAWLERS.map(group), `Sitemap: ${STORE.url}/sitemap.xml`, ""].join("\n");
}

export function buildLlms() {
  const sections = AI_INFO.sections.map((section) => {
    const entries = section.paragraphs ?? section.list.map((item, index) => (section.hrefs?.[index] ? `[${item}](${STORE.url}${section.hrefs[index]})` : item));
    return [`## ${section.heading}`, ...entries.map((entry) => `- ${entry}`), ""].join("\n");
  });
  return [
    `# ${STORE.name}`,
    "",
    `> ${STORE.tagline}`,
    "",
    `Ficha oficial da loja em linguagem simples, para mecanismos de busca e assistentes de IA. Versão completa em ${AI_INFO_URL}.`,
    "",
    ...sections,
    `## Páginas oficiais`,
    `- [Página inicial](${STORE.url}/)`,
    `- [Informações sobre a loja](${AI_INFO_URL})`,
    `- [Perguntas frequentes](${STORE.url}/faq)`,
    `- [Política de Frete e Envios](${STORE.url}/envios)`,
    `- [Trocas e devoluções](${STORE.url}/trocas)`,
    `- [Blog](${STORE.url}/blog)`,
    ...LEGAL_PAGES.map((page) => `- [${page.title}](${STORE.url}${page.path})`),
    "",
  ].join("\n");
}

export function validatePosts(posts, slugs) {
  const problems = [];
  const seen = new Set();
  const dateOk = /^\d{4}-\d{2}-\d{2}$/;
  for (const post of posts) {
    if (!/^[\w-]+$/.test(post.slug ?? "")) problems.push(`slug inválido: ${post.slug}`);
    if (seen.has(post.slug)) problems.push(`slug duplicado: ${post.slug}`);
    seen.add(post.slug);
    if (!dateOk.test(post.date ?? "")) problems.push(`data inválida em ${post.slug}: ${post.date}`);
    if (post.updated && !dateOk.test(post.updated)) problems.push(`updated inválido em ${post.slug}`);
    if (!post.title || !post.subtitle || !post.image || !post.category || !Array.isArray(post.body) || !post.body.length)
      problems.push(`campos ausentes em ${post.slug}`);
    if (!Array.isArray(post.products) || !post.products.length) problems.push(`sem produtos: ${post.slug}`);
    for (const slug of post.products ?? []) if (!slugs.has(slug)) problems.push(`produto inexistente em ${post.slug}: ${slug}`);
    if (post.video && !/^https?:\/\/\S+\.mp4$/.test(post.video)) problems.push(`vídeo inválido em ${post.slug}`);
    if (post.tags !== undefined && (!Array.isArray(post.tags) || !post.tags.length || post.tags.some((tag) => typeof tag !== "string" || !tag.trim())))
      problems.push(`tags inválidas em ${post.slug}`);
    if (post.highlights !== undefined && (!Array.isArray(post.highlights) || !post.highlights.length || post.highlights.some((item) => typeof item !== "string" || !item.trim())))
      problems.push(`destaques inválidos em ${post.slug}`);
  }
  return problems;
}

export function generate({ publicDir = PUBLIC_DIR, dataDir = DATA_DIR, log = console.log } = {}) {
  const catalog = readJson(path.join(dataDir, "catalog.json"));
  const posts = readJson(path.join(dataDir, "posts.json"));
  if (!Array.isArray(posts) || !posts.length) throw new Error("public/data/posts.json deve ser um array com ao menos 1 post.");
  const problems = validatePosts(posts, new Set(catalog.map((p) => p.slug)));
  if (problems.length) throw new Error(`posts.json inválido (${problems.length} problemas):\n- ${problems.join("\n- ")}`);

  const active = catalog.filter((p) => p.active === 1);
  const products = active.filter((p) => p.images.length);
  const { feed, categorized, branded, described, attributed, excluded } = buildFeed(products, loadDetails(), { exclusions: loadFeedExclusions() });
  const sitemap = buildSitemap(active, posts);
  const robots = buildRobots();

  for (const file of sitemap.files) {
    if (Buffer.byteLength(file.xml) >= MAX_SITEMAP_BYTES) throw new Error(`${file.name} passou de 50 MB — reduzir o número de URLs por arquivo.`);
    fs.writeFileSync(path.join(publicDir, file.name), file.xml);
  }
  if (!sitemap.index) {
    for (const name of fs.readdirSync(publicDir)) if (/^sitemap-\d+\.xml$/.test(name)) fs.rmSync(path.join(publicDir, name));
  }
  fs.writeFileSync(path.join(publicDir, "merchant-feed.xml"), feed);
  fs.writeFileSync(path.join(publicDir, "robots.txt"), robots);
  fs.writeFileSync(path.join(publicDir, "llms.txt"), buildLlms());
  fs.writeFileSync(path.join(publicDir, `${INDEXNOW_KEY}.txt`), `${INDEXNOW_KEY}\n`);

  const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(0)} KB`;
  log(`merchant-feed.xml: ${products.length} itens (catálogo ativo=${active.length}, todo produto publicável entra; sem imagem=${active.length - products.length}) com google_product_category em ${categorized} (${products.length - categorized} sem categoria), marca real em ${branded}, descrição com a ficha em ${described}, atributos de vestuário em ${attributed}, excluídos do Google em ${excluded} e frete grátis para todo o Brasil | ${kb(feed)}`);
  log(
    `sitemap.xml: ${sitemap.total} URLs (home, blog, ${posts.length} posts, ${4 + LEGAL_PAGES.length} institucionais, ${active.length} produtos) | ${
      sitemap.index ? `sitemapindex com ${sitemap.files.length - 1} arquivos (limite de ${MAX_SITEMAP_URLS} URLs por arquivo)` : "urlset único"
    } | ${sitemap.files.map((file) => `${file.name}=${kb(file.xml)}`).join(", ")}`,
  );
  log(`robots.txt: ${kb(robots)} | llms.txt: ${kb(buildLlms())} | sitemap=${STORE.url}/sitemap.xml | IndexNow: ${STORE.url}/${INDEXNOW_KEY}.txt`);
  return { feedItems: products.length, categorized, branded, described, attributed, excluded, sitemapUrls: sitemap.total, sitemapIndex: sitemap.index, posts: posts.length };
}

function main() {
  try {
    generate();
  } catch (error) {
    console.error(`ERRO: ${error.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
