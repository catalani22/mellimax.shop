export async function onRequest(context) {
  const url = new URL(context.request.url);
  const response = await context.env.ASSETS.fetch(new Request(`${url.origin}/index.html`, { headers: { Accept: "text/html" } }));
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
