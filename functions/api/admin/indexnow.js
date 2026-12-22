import { loadAssetJson, publishedPosts } from "../_lib/blog.js";
import { ApiError } from "../_lib/auth.js";
import { handle, json } from "../_lib/http.js";
import { indexNowActive, submitToIndexNow } from "../../../src/lib/indexNow.js";
import { AI_INFO } from "../../../src/lib/aiInfo.js";
import { STORE } from "../../../src/lib/store.js";

const MAX_POSTS = 200;

export const onRequestPost = handle(async ({ env }) => {
  if (!indexNowActive(env)) throw new ApiError(409, "O aviso IndexNow só é enviado em produção.");
  const [staticPosts, dynamic] = await Promise.all([loadAssetJson(env, "/data/posts.json"), publishedPosts(env.DB)]);
  const urls = [
    `${STORE.url}/`,
    `${STORE.url}/blog`,
    `${STORE.url}${AI_INFO.path}`,
    ...(Array.isArray(staticPosts) ? staticPosts : []).map((post) => `${STORE.url}/blog/${post?.slug}`),
    ...dynamic.map((post) => `${STORE.url}/blog/${post.slug}`),
  ].slice(0, MAX_POSTS);
  return json({ indexNow: await submitToIndexNow(env, urls) });
});
