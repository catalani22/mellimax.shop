import { loadAssetJson, mergePosts, publishedPosts } from "../_lib/blog.js";
import { json } from "../_lib/http.js";

const CACHE = { "Cache-Control": "public, max-age=60, s-maxage=600, stale-while-revalidate=600" };

export async function onRequestGet(context) {
  try {
    const staticPosts = await loadAssetJson(context.env, "/data/posts.json");
    if (!Array.isArray(staticPosts)) throw new Error("posts.json indisponível");
    let dynamic = [];
    try {
      dynamic = await publishedPosts(context.env.DB);
    } catch (error) {
      console.error("blog: posts dinâmicos indisponíveis, servindo apenas os estáticos", error?.message ?? error);
    }
    return json(mergePosts(staticPosts, dynamic), 200, CACHE);
  } catch (error) {
    console.error("blog: falha ao montar a lista de posts", error?.message ?? error);
    return json({ error: "Falha ao carregar o blog." }, 503, { "Cache-Control": "no-store" });
  }
}
