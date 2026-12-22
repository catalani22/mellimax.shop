import { buildMessages, callGroq, chatWithRotation, factsOf, parseArticle, saoPauloDate, toPost, uniqueSlug, validateArticle } from "../../../src/lib/blogEngine.js";
import { departmentOf } from "../../../src/lib/departments.js";
import { groqKeys } from "../../../src/lib/groqEngine.js";
import { submitToIndexNow } from "../../../src/lib/indexNow.js";
import { ApiError } from "./auth.js";
import { shardPath } from "../../../src/lib/shards.js";
import { STORE } from "../../../src/lib/store.js";

export const BLOG_COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 2;
const CALL_TIMEOUT_MS = 40000;
const CANDIDATE_POOL = 400;
const RECENT_DEPARTMENTS = 2;
const STORE_HOST = new URL(STORE.url).hostname;
const POST_COLUMNS = "slug, title, subtitle, date, category, image, video, products_json, body_json, highlights_json, tags_json, status, created_at, updated_at";

const list = (value) => {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};
const text = (value) => (typeof value === "string" ? value : "");

export const postFromRow = (row) => ({
  slug: row.slug,
  title: row.title,
  subtitle: row.subtitle ?? "",
  date: row.date,
  category: row.category ?? "",
  image: row.image ?? "",
  ...(row.video ? { video: row.video } : {}),
  products: list(row.products_json).map(String),
  body: list(row.body_json),
  highlights: list(row.highlights_json),
  tags: list(row.tags_json).map(String),
});

export const postView = (row) => ({ ...postFromRow(row), status: row.status ?? "published", createdAt: row.created_at ?? "", updatedAt: row.updated_at ?? "" });

export const postUrl = (slug) => `${STORE.url}/blog/${slug}`;

export async function publishedPosts(db) {
  const { results } = await db.prepare(`SELECT ${POST_COLUMNS} FROM blog_posts WHERE status = 'published' ORDER BY date DESC, id DESC LIMIT 100`).all();
  return (Array.isArray(results) ? results : []).map(postFromRow);
}

export async function findPost(db, slug) {
  const { results } = await db.prepare(`SELECT ${POST_COLUMNS} FROM blog_posts WHERE slug = ? AND status = 'published'`).bind(slug).all();
  return Array.isArray(results) && results[0] ? postFromRow(results[0]) : null;
}

const light = (row) => ({
  slug: row.slug,
  title: row.title,
  category: row.category ?? "",
  price_brl: Number(row.price_brl ?? 0),
  images: list(row.images_json).filter((image) => typeof image === "string" && /^https?:\/\//.test(image)),
  video_url: "",
  origin_badge: row.origin_badge === "BR" ? "BR" : "CN",
  active: Number(row.active ?? 1),
  merchant_eligible: Number(row.merchant_eligible ?? 1),
});

const detailsFor = async (loadJson, slugs) => {
  const details = {};
  for (const shard of new Set(slugs.map(shardPath))) {
    const data = await loadJson(shard);
    if (!data || typeof data !== "object") continue;
    for (const slug of slugs) if (data[slug] && typeof data[slug] === "object") details[slug] = data[slug];
  }
  return details;
};

const pickCandidate = (pool, published, recentDepartments) => {
  const fresh = pool.filter((row) => !published.has(row.slug) && row.images.length && departmentOf(row.category).id);
  const department = (row) => departmentOf(row.category).id;
  return fresh.find((row) => !recentDepartments.has(department(row))) ?? fresh[0] ?? null;
};

const RELATED_QUERY = "SELECT slug, title, category, price_brl, images_json, origin_badge FROM products WHERE active = 1 AND merchant_eligible = 1 AND category IN (%s) AND slug <> ? ORDER BY ABS(price_brl - ?), id LIMIT 60";
const rowsOf = (result) => (Array.isArray(result?.results) ? result.results : []).map(light);
const nearest = (product) => (left, right) => Math.abs(left.price_brl - product.price_brl) - Math.abs(right.price_brl - product.price_brl) || left.slug.localeCompare(right.slug);

async function relatedOf(db, product) {
  const own = rowsOf(await db.prepare(RELATED_QUERY.replace("%s", "?")).bind(product.category, product.slug, product.price_brl).all());
  const department = departmentOf(product.category).id;
  const categories = (await db.prepare("SELECT DISTINCT category FROM products WHERE active = 1").all()).results?.map((row) => row.category).filter((category) => category !== product.category && departmentOf(category).id === department) ?? [];
  const near = rowsOf(categories.length ? await db.prepare(RELATED_QUERY.replace("%s", categories.map(() => "?").join(", "))).bind(...categories, product.slug, product.price_brl).all() : { results: [] });
  return [...own.sort(nearest(product)), ...near.sort(nearest(product))].slice(0, 3);
}

export async function generateArticle({ db, loadJson, keys, fetcher, now = new Date(), env = {}, log = console.error }) {
  const call = fetcher ?? (typeof env?.GROQ_FETCH === "function" ? env.GROQ_FETCH : fetch);
  const endpoint = typeof env?.GROQ_API_BASE === "string" && env.ENVIRONMENT !== "production" && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/\S+$/.test(env.GROQ_API_BASE) ? env.GROQ_API_BASE : undefined;
  const recent = await db.prepare("SELECT slug, products_json FROM blog_posts ORDER BY id DESC LIMIT 50").all();
  const recentRows = Array.isArray(recent.results) ? recent.results : [];
  const cooldown = await db.prepare("SELECT 1 AS recent FROM blog_posts WHERE created_at > datetime('now', ?)").bind(`-${BLOG_COOLDOWN_SECONDS} seconds`).first();
  if (cooldown) throw new ApiError(409, "Um artigo acaba de ser gerado. Aguarde um minuto antes de gerar o próximo.");

  const [staticPosts, pool, titles] = await Promise.all([
    loadJson("/data/posts.json"),
    db.prepare("SELECT slug, title, category, price_brl, images_json, origin_badge FROM products WHERE active = 1 AND merchant_eligible = 1 ORDER BY (origin_badge = 'BR') DESC, price_brl DESC, id LIMIT ?").bind(CANDIDATE_POOL).all(),
    db.prepare("SELECT title FROM products WHERE active = 1").all(),
  ]);
  const published = new Set([...(Array.isArray(staticPosts) ? staticPosts : []).flatMap((post) => (Array.isArray(post?.products) ? post.products : [])), ...recentRows.flatMap((row) => list(row.products_json))]);
  const categoryOf = new Map((Array.isArray(pool.results) ? pool.results : []).map((row) => [row.slug, row.category]));
  const recentDepartments = new Set(recentRows.slice(0, RECENT_DEPARTMENTS).flatMap((row) => list(row.products_json).slice(0, 1)).filter((slug) => categoryOf.has(slug)).map((slug) => departmentOf(categoryOf.get(slug)).id));
  const candidates = (Array.isArray(pool.results) ? pool.results : []).map(light);
  const product = pickCandidate(candidates, published, recentDepartments);
  if (!product) throw new ApiError(409, "Todos os produtos elegíveis já têm artigo no blog.");

  const related = await relatedOf(db, product);
  const details = await detailsFor(loadJson, [product.slug, ...related.map((item) => item.slug)]);
  const facts = factsOf(product, details);
  const searchCatalog = (Array.isArray(titles.results) ? titles.results : []).map((row) => ({ active: 1, title: row.title }));
  const taken = new Set([...(Array.isArray(staticPosts) ? staticPosts : []).map((post) => post?.slug), ...recentRows.map((row) => row.slug)]);
  const context = { cursor: 0 };
  const usage = { requests: 0, promptTokens: 0, completionTokens: 0 };
  let value = null;
  let attempts = 0;
  const feedback = [];
  for (; attempts < MAX_ATTEMPTS && !value; attempts++) {
    let result;
    try {
      result = await chatWithRotation(keys, buildMessages({ product, related, details, feedback, catalog: searchCatalog }), context, { fetcher: call, call: (key, messages, options) => callGroq(key, messages, { ...options, timeout: CALL_TIMEOUT_MS, endpoint }) });
    } catch (error) {
      log(`blog: Groq sem resposta: ${error.message}`);
      throw new ApiError(502, `A IA do Groq não respondeu agora (${String(error?.message ?? "erro de rede").slice(0, 200)}). Tente de novo em um minuto.`);
    }
    usage.requests++;
    usage.promptTokens += result.usage?.prompt_tokens ?? 0;
    usage.completionTokens += result.usage?.completion_tokens ?? 0;
    if (result.finishReason === "length") {
      feedback.push("a resposta foi cortada antes do fim do JSON; escreva um artigo mais curto");
      continue;
    }
    const parsed = parseArticle(result.content);
    if (!parsed.article) {
      feedback.push(parsed.problem);
      continue;
    }
    const validation = validateArticle(parsed.article, { product, allowedSlugs: [product.slug, ...related.map((item) => item.slug)], facts, products: searchCatalog });
    feedback.push(...validation.problems.slice(0, 4));
    if (!validation.problems.length) value = validation.value;
  }
  if (!value) throw new ApiError(422, `O artigo não passou na validação em ${attempts} tentativa(s) e não foi publicado. Motivos: ${[...new Set(feedback)].slice(-3).join(" · ").slice(0, 400) || "sem resposta do Groq"}`);

  const post = toPost(value, product, { date: saoPauloDate(now), slug: uniqueSlug(value.title, taken) });
  const store = (slug) =>
    db
      .prepare("INSERT INTO blog_posts (slug, title, subtitle, date, category, image, video, products_json, body_json, highlights_json, tags_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(slug, post.title, post.subtitle, post.date, post.category, post.image, post.video ?? "", JSON.stringify(post.products), JSON.stringify(post.body), JSON.stringify(post.highlights), JSON.stringify(post.tags))
      .run();
  try {
    await store(post.slug);
  } catch (error) {
    const fallback = uniqueSlug(`${post.slug}-2`, taken);
    await store(fallback);
    post.slug = fallback;
  }
  const indexNow = await submitToIndexNow(env, [postUrl(post.slug), `${STORE.url}/blog`]);
  return { post, attempts, usage, indexNow };
}

export const blogConfig = (env) => ({ groq: groqKeys(env).length, indexNow: typeof env?.INDEXNOW_FETCH === "function" || env?.ENVIRONMENT === "production", cooldownSeconds: BLOG_COOLDOWN_SECONDS });

const TTL_MS = 10 * 60 * 1000;
const memories = new WeakMap();
export async function loadAssetJson(env, path) {
  if (typeof env?.ASSETS?.fetch !== "function") return null;
  let memory = memories.get(env);
  if (!memory) memories.set(env, (memory = new Map()));
  const hit = memory.get(path);
  if (hit && hit.expires > Date.now()) return hit.value;
  const response = await env.ASSETS.fetch(`https://${STORE_HOST}${path}`);
  if (!response.ok) return null;
  const data = await response.json();
  if (!data || typeof data !== "object") return null;
  if (memory.size >= 100) memory.clear();
  memory.set(path, { value: data, expires: Date.now() + TTL_MS });
  return data;
}

export function mergePosts(staticPosts, dynamicPosts) {
  const base = Array.isArray(staticPosts) ? staticPosts : [];
  const known = new Set(base.map((post) => post?.slug));
  return [...base, ...(Array.isArray(dynamicPosts) ? dynamicPosts : []).filter((post) => post && !known.has(post.slug))].sort((left, right) => String(right?.date ?? "").localeCompare(String(left?.date ?? "")) || String(left?.slug ?? "").localeCompare(String(right?.slug ?? "")));
}
