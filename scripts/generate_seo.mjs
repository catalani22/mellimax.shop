import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { productImage } from "../src/lib/images.js";
import { SHARD_COUNT, shardFile } from "../src/lib/shards.js";
import { STORE } from "../src/lib/store.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "public", "data");
const SHARDS_DIR = path.join(DATA_DIR, "details");
const STATIC_LASTMOD = "2026-12-02";
const MAX_TITLE = 150;
const MAX_DESCRIPTION = 500;
const MAX_SITEMAP_URLS = 50000;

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

const loadDetails = () => Object.assign({}, ...Array.from({ length: SHARD_COUNT }, (_, index) => readJson(path.join(SHARDS_DIR, shardFile(index)))));

function productDescription(details, slug) {
  const entry = details[slug];
  if (!entry) return "";
  const parts = [...(entry.intro ?? []), ...((entry.sections ?? []).flatMap((s) => [s.heading, ...s.items]))];
  return cleanText(parts.filter(Boolean).join(" "));
}

function buildFeed(products, details) {
  const items = products.map((p) => {
    const title = truncate(p.title, MAX_TITLE);
    const description = truncate(productDescription(details, p.slug) || title, MAX_DESCRIPTION);
    return [
      "    <item>",
      `      <g:id>${escapeXml(p.sku)}</g:id>`,
      `      <g:title>${escapeXml(title)}</g:title>`,
      `      <g:description>${escapeXml(description)}</g:description>`,
      `      <g:link>${escapeXml(`${STORE.url}/produto/${p.slug}`)}</g:link>`,
      `      <g:image_link>${escapeXml(productImage(p.images[0], 960))}</g:image_link>`,
      "      <g:availability>in_stock</g:availability>",
      `      <g:price>${p.price_brl.toFixed(2)} BRL</g:price>`,
      "      <g:condition>new</g:condition>",
      `      <g:brand>${escapeXml(STORE.name)}</g:brand>`,
      "      <g:identifier_exists>no</g:identifier_exists>",
      "      <g:shipping>BR:::0.00 BRL</g:shipping>",
      `      <g:product_type>${escapeXml(p.category)}</g:product_type>`,
      "    </item>",
    ].join("\n");
  });
  return [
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
}

function buildSitemap(products, posts) {
  const staticPages = [
    { loc: `${STORE.url}/`, lastmod: STATIC_LASTMOD, changefreq: "daily", priority: "1.0" },
    { loc: `${STORE.url}/blog`, lastmod: posts[0]?.date ?? STATIC_LASTMOD, changefreq: "daily", priority: "0.9" },
    ...posts.map((post) => ({ loc: `${STORE.url}/blog/${post.slug}`, lastmod: post.updated ?? post.date, changefreq: "monthly", priority: "0.8" })),
    ...["/faq", "/envios", "/trocas"].map((p) => ({ loc: `${STORE.url}${p}`, lastmod: STATIC_LASTMOD, changefreq: "monthly", priority: "0.5" })),
    ...products.map((p) => ({ loc: `${STORE.url}/produto/${p.slug}`, lastmod: STATIC_LASTMOD, changefreq: "weekly", priority: "0.8" })),
  ];
  if (staticPages.length > MAX_SITEMAP_URLS) {
    console.error(`ERRO: sitemap com ${staticPages.length} URLs excede ${MAX_SITEMAP_URLS} — dividir em sitemapindex.`);
    process.exit(1);
  }
  const urls = staticPages.map(
    (u) => `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
  );
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, "</urlset>", ""].join("\n");
}

function buildRobots() {
  return [
    "User-agent: *",
    "Disallow: /painel-mx",
    "Disallow: /api/",
    "Disallow: /minha-conta",
    "Disallow: /checkout",
    "Disallow: /pedido/",
    "Allow: /",
    "",
    `Sitemap: ${STORE.url}/sitemap.xml`,
    "",
  ].join("\n");
}

function validatePosts(posts, slugs) {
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
  }
  return problems;
}

function main() {
  const catalog = readJson(path.join(DATA_DIR, "catalog.json"));
  const posts = readJson(path.join(DATA_DIR, "posts.json"));
  if (!Array.isArray(posts) || !posts.length) {
    console.error("ERRO: public/data/posts.json deve ser um array com ao menos 1 post.");
    process.exit(1);
  }
  const problems = validatePosts(posts, new Set(catalog.map((p) => p.slug)));
  if (problems.length) {
    console.error(`ERRO: posts.json inválido (${problems.length} problemas):\n- ${problems.join("\n- ")}`);
    process.exit(1);
  }

  const active = catalog.filter((p) => p.active === 1);
  const products = active.filter((p) => p.merchant_eligible === 1 && p.images.length);
  const feed = buildFeed(products, loadDetails());
  const sitemap = buildSitemap(active, posts);
  const robots = buildRobots();

  fs.writeFileSync(path.join(ROOT, "public", "merchant-feed.xml"), feed);
  fs.writeFileSync(path.join(ROOT, "public", "sitemap.xml"), sitemap);
  fs.writeFileSync(path.join(ROOT, "public", "robots.txt"), robots);

  const kb = (s) => `${(Buffer.byteLength(s) / 1024).toFixed(0)} KB`;
  console.log(`merchant-feed.xml: ${products.length} itens (catálogo ativo=${active.length}, excluídos=${active.length - products.length}) | ${kb(feed)}`);
  console.log(`sitemap.xml: ${1 + 1 + posts.length + 3 + active.length} URLs (home, blog, ${posts.length} posts, 3 institucionais, ${active.length} produtos) | ${kb(sitemap)}`);
  console.log(`robots.txt: ${kb(robots)} | sitemap=${STORE.url}/sitemap.xml`);
}

main();
