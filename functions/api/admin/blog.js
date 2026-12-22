import { blogConfig, generateArticle, loadAssetJson, postView } from "../_lib/blog.js";
import { ApiError } from "../_lib/auth.js";
import { handle, json } from "../_lib/http.js";
import { groqKeys } from "../../../src/lib/groqEngine.js";

const LIST_COLUMNS = "id, slug, title, date, category, image, products_json, status, created_at, updated_at";

export const onRequestGet = handle(async ({ env }) => {
  const { results } = await env.DB.prepare(`SELECT ${LIST_COLUMNS} FROM blog_posts ORDER BY id DESC LIMIT 30`).all();
  return json({ posts: (Array.isArray(results) ? results : []).map((row) => ({ id: Number(row.id), ...postView(row) })), config: blogConfig(env) });
});

export const onRequestPost = handle(async (context) => {
  const { env } = context;
  const keys = groqKeys(env);
  if (!keys.length) throw new ApiError(503, "A geração por IA usa as chaves do Groq, que só estão configuradas em produção.");
  const result = await generateArticle({ db: env.DB, loadJson: (path) => loadAssetJson(env, path), keys, env });
  return json({ post: result.post, attempts: result.attempts, usage: result.usage, indexNow: result.indexNow, config: blogConfig(env) }, 201);
});
