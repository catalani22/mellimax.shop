import { applyOps, canonicalRedirect, headOps, infoContent, notFoundContent, pageTarget, postContent, productContent, productFromRow, productReviews, SITE_HOST, SLUG_PATTERN } from "../_lib/seo.js";
import { shardPath } from "../../src/lib/shards.js";
import { findPost } from "../api/_lib/blog.js";
import { sweepReviewRequests } from "../api/_lib/reviews.js";

const TTL = 10 * 60 * 1000;
const DYNAMIC_TTL = 20 * 1000;
const REVIEWS_TTL = 5 * 60 * 1000;
const MAX_ENTRIES = 600;
const MAX_RELATED = 24;
const PRODUCT_QUERY =
  "SELECT id, slug, sku, title, category, brand, origin_badge, delivery_days, price_brl, pix_price_brl, images_json, variants_json, active FROM products WHERE slug = ?";
const memories = new WeakMap();
const memoryOf = (env) => {
  let memory = memories.get(env);
  if (!memory) memories.set(env, (memory = new Map()));
  return memory;
};

function cached(env, key) {
  const hit = memoryOf(env).get(key);
  return hit && hit.expires > Date.now() ? hit.value : undefined;
}

function remember(env, key, value, ttl = TTL) {
  const memory = memoryOf(env);
  if (memory.size >= MAX_ENTRIES) memory.clear();
  memory.set(key, { value, expires: Date.now() + ttl });
  return value;
}

const hasDatabase = (env) => typeof env.DB?.prepare === "function";

async function queryAll(env, sql, values = []) {
  if (!hasDatabase(env)) return [];
  const { results } = await env.DB.prepare(sql).bind(...values).all();
  return Array.isArray(results) ? results : [];
}

async function loadJson(env, path) {
  if (typeof env.ASSETS?.fetch !== "function") return null;
  const key = `json:${path}`;
  const hit = cached(env, key);
  if (hit !== undefined) return hit;
  const response = await env.ASSETS.fetch(`https://${SITE_HOST}${path}`);
  if (!response.ok) return null;
  const data = await response.json();
  return data && typeof data === "object" ? remember(env, key, data) : null;
}

async function productOf(env, slug) {
  const key = `product:${slug}`;
  const hit = cached(env, key);
  if (hit !== undefined) return hit;
  const [row] = await queryAll(env, PRODUCT_QUERY, [slug]);
  const product = productFromRow(row);
  return product ? remember(env, key, product) : null;
}

async function detailsOf(env, slug) {
  try {
    const details = (await loadJson(env, shardPath(slug)))?.[slug];
    return details && typeof details === "object" ? details : null;
  } catch {
    return null;
  }
}

const SWEEP_INTERVAL_MS = 10 * 60 * 1000;
let lastSweepAt = 0;
function sweepLater(context, env) {
  if (typeof context.waitUntil !== "function" || !hasDatabase(env) || Date.now() - lastSweepAt < SWEEP_INTERVAL_MS) return;
  lastSweepAt = Date.now();
  context.waitUntil(sweepReviewRequests(context, env).catch((error) => console.error(`avaliações: varredura falhou: ${error?.message ?? error}`)));
}

async function dynamicPostOf(env, slug) {
  if (!hasDatabase(env)) return null;
  const key = `post:${slug}`;
  const hit = cached(env, key);
  if (hit !== undefined) return hit;
  const post = await findPost(env.DB, slug);
  return post ? remember(env, key, post, DYNAMIC_TTL) : remember(env, key, null, DYNAMIC_TTL);
}

async function reviewsSummaryOf(env, product) {
  const key = `reviews:${product.id ?? product.slug}`;
  const hit = cached(env, key);
  if (hit !== undefined) return hit;
  return remember(env, key, await productReviews(env.DB, product), REVIEWS_TTL);
}

async function titlesOf(env, slugs) {
  const rows = await queryAll(env, `SELECT slug, title FROM products WHERE active = 1 AND slug IN (${slugs.map(() => "?").join(", ")})`, slugs);
  return rows.filter((row) => SLUG_PATTERN.test(String(row.slug)) && typeof row.title === "string" && row.title.trim());
}

async function build(env, target) {
  if (target.kind === "info") return infoContent(target.path);
  if (target.slug.length > 200 || !SLUG_PATTERN.test(target.slug)) return notFoundContent(target.kind);
  if (target.kind === "product") {
    const product = await productOf(env, target.slug);
    return product ? productContent(product, await detailsOf(env, target.slug), await reviewsSummaryOf(env, product)) : notFoundContent("product");
  }
  const posts = await loadJson(env, "/data/posts.json");
  const post = (Array.isArray(posts) ? posts : []).find((entry) => entry?.slug === target.slug && typeof entry.title === "string") ?? (await dynamicPostOf(env, target.slug));
  if (!post) return notFoundContent("post");
  const slugs = (Array.isArray(post.products) ? post.products : []).map(String).filter((slug) => SLUG_PATTERN.test(slug)).slice(0, MAX_RELATED);
  return postContent(post, slugs.length ? await titlesOf(env, slugs) : []);
}

async function render(context, page) {
  const response = await context.next();
  if (response.status !== 200 || !(response.headers.get("content-type") ?? "").includes("text/html")) return response;
  const rewriter = new HTMLRewriter();
  try {
    applyOps(rewriter, headOps(page));
  } catch (error) {
    console.error("seo: falha ao preparar a reescrita do HTML", error?.message);
    return response;
  }
  const headers = new Headers(response.headers);
  headers.delete("etag");
  headers.delete("last-modified");
  return rewriter.transform(new Response(response.body, { status: page.status, headers }));
}

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "GET" && request.method !== "HEAD") return context.next();
  const url = new URL(request.url);
  const location = canonicalRedirect(url);
  if (location) return Response.redirect(location, 301);
  const target = pageTarget(url.pathname);
  if (!target) return context.next();
  let page = null;
  try {
    page = await build(env, target);
  } catch (error) {
    console.error(`seo: falha ao montar a página ${target.kind}`, error?.message);
  }
  if (page) sweepLater(context, env);
  return page ? render(context, page) : context.next();
}
