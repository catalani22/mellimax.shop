import { publishedPosts } from "./api/_lib/blog.js";
import { STORE } from "../src/lib/store.js";

const escapeXml = (value) => String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const entry = (post) => `  <url>\n    <loc>${STORE.url}/blog/${escapeXml(post.slug)}</loc>\n    <lastmod>${escapeXml(post.date)}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;

export async function onRequest(context) {
  const response = await context.next();
  if (response.status !== 200 || typeof context.env?.DB?.prepare !== "function") return response;
  let posts = [];
  try {
    posts = await publishedPosts(context.env.DB);
  } catch {
    return response;
  }
  if (!posts.length) return response;
  const xml = await response.text();
  if (!xml.includes("</urlset>")) return new Response(xml, { status: response.status, headers: response.headers });
  const headers = new Headers(response.headers);
  headers.delete("etag");
  headers.delete("last-modified");
  headers.set("Cache-Control", "public, max-age=900, s-maxage=3600");
  return new Response(`${xml.replace("</urlset>", `${posts.map(entry).join("")}</urlset>`)}`, { status: 200, headers });
}
