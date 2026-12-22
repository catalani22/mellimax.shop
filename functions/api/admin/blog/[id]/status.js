import { blogConfig, postView } from "../../../_lib/blog.js";
import { ApiError } from "../../../_lib/auth.js";
import { handle, json, readJson } from "../../../_lib/http.js";

const STATUSES = new Set(["published", "archived"]);

export const onRequestPost = handle(async ({ request, env, params }) => {
  const id = String(params.id ?? "");
  if (!/^\d{1,9}$/.test(id)) throw new ApiError(404, "Artigo não encontrado.");
  const { status } = await readJson(request, 256);
  if (!STATUSES.has(status)) throw new ApiError(400, "Situação inválida.");
  const updated = await env.DB.prepare("UPDATE blog_posts SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, Number(id)).run();
  if (Number(updated.meta?.changes) !== 1) throw new ApiError(404, "Artigo não encontrado.");
  const row = await env.DB.prepare("SELECT * FROM blog_posts WHERE id = ?").bind(Number(id)).first();
  return json({ post: { id: Number(id), ...postView(row) }, config: blogConfig(env) });
});
