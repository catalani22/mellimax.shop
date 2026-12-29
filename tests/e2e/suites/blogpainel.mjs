import http from "node:http";
import fs from "node:fs";

export const title = "Blog GEO 1 clique";

const PORT = Number(process.env.E2E_MOCK_PORT ?? 8799);
const staticPosts = JSON.parse(fs.readFileSync(new URL("../../../public/data/posts.json", import.meta.url), "utf8")).length;
const clean = (value) => String(value ?? "").replace(/\s/g, " ").trim();
const STOP = new Set(["com", "para", "sem", "uma", "dos", "das", "pelo", "pela", "ate", "que", "mais"]);
const words = (title) => {
  const tokens = [...new Set(title.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean))];
  const size = (min) => tokens.filter((token) => token.length >= min && !STOP.has(token));
  return [...size(4), ...size(3), ...size(2)].slice(0, 3);
};
const articleFor = (user) => {
  const main = user.produto_principal;
  const fact = (Array.isArray(main.fatos) ? main.fatos : [])[0] ?? main.titulo;
  const category = String(user.categoria_sugerida ?? "Tecnologia");
  return {
    title: `Guia de uso: ${main.titulo}`.slice(0, 80),
    subtitle: "Entenda para que serve este produto, como usar bem no dia a dia e o que observar antes de comprar.",
    paragraphs: [
      `${main.titulo} é indicado para quem busca praticidade no dia a dia, servindo tanto para uso em casa quanto fora dela.`,
      `Entre os destaques reais está ${fact.toLowerCase()}, que ajuda no uso diário sem complicações.`,
      "Para escolher bem, confira o espaço disponível, o tipo de uso e o material antes de comprar o seu.",
      "Ao comprar na loja, você conta com frete grátis para todo o Brasil e 5% OFF no Pix ou Cripto.",
    ],
    highlights: [main.titulo, fact, `${main.titulo} com uso prático`],
    tags: words(main.titulo).filter((tag) => tag !== category.toLowerCase()),
    category,
    product_slugs: [main.slug],
  };
};

export default async function run({ base, check, newPage, adminToken, shots }) {
  const json = (response) => response.json().catch(() => null);
  const seen = [];
  const mock = http.createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const payload = body ? JSON.parse(body) : {};
      const user = payload.messages?.[1]?.content ? JSON.parse(payload.messages[1].content) : {};
      seen.push({ url: request.url, auth: request.headers.authorization, model: payload.model, slug: user.produto_principal?.slug, category: user.categoria_sugerida });
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(articleFor(user)) }, finish_reason: "stop" }], usage: { prompt_tokens: 500, completion_tokens: 400 } }));
    });
  });
  await new Promise((resolve) => mock.listen(PORT, "127.0.0.1", resolve));

  const admin = async (route, method = "POST", body) =>
    fetch(`${base}/api/admin${route}`, { method, headers: { Authorization: `Bearer ${adminToken}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(async (response) => ({ status: response.status, data: await json(response) }));

  try {
    const before = await admin("/blog", "GET");
    check("painel do blog lista configuração e artigos do painel", before.status === 200 && before.data?.config?.groq === 1 && before.data?.config?.cooldownSeconds === 60 && Array.isArray(before.data?.posts), JSON.stringify(before.data));
    check("IndexNow sob demanda não envia fora de produção", (await admin("/indexnow", "POST", {})).status === 409);

    const page = await newPage({});
    await page.goto("/painel-mx");
    await page.waitFor("!!document.querySelector('#admin-token')", { label: "login do painel" });
    await page.type("#admin-token", adminToken);
    await page.click("#admin-login");
    await page.waitFor("!!document.querySelector('#admin-tab-blog')", { label: "painel aberto" });
    await page.click("#admin-tab-blog");
    await page.waitFor("!!document.querySelector('#blog-generate') && !!document.querySelector('[data-blog-groq]') && !!document.querySelector('[data-blog-indexnow]')", { label: "aba Blog & SEO" });
    check("aba Blog & SEO mostra o estado do Groq e do IndexNow e nenhum artigo do painel", /1 chave\(s\) pronta\(s\)/.test(await page.text("[data-blog-groq]")) && /IndexNow: só em produção/.test(await page.text("[data-blog-indexnow]")) && (await page.count("[data-blog-post]")) === 0 && !(await page.evaluate("document.querySelector('#blog-generate').disabled")));
    await page.click("#indexnow-submit");
    await page.waitFor("document.body.textContent.includes('só é enviado em produção')", { label: "aviso do IndexNow" });
    check("botão do IndexNow explica que só envia em produção", true);

    await page.click("#blog-generate");
    await page.waitFor("!!document.querySelector('#blog-outcome')?.textContent.includes('Artigo publicado:')", { timeout: 60000, label: "artigo gerado" });
    const outcome = clean(await page.text("#blog-outcome"));
    check("1 clique gera, valida e publica o artigo e explica o resultado do IndexNow", /IndexNow só em produção\.|IndexNow avisado\./.test(outcome), outcome);
    await page.waitFor("document.querySelectorAll('[data-blog-post]').length === 1", { label: "artigo na lista do painel" });
    const postId = Number(await page.evaluate("document.querySelector('[data-blog-post]').dataset.blogPost"));
    check("artigo aparece na lista do painel como publicado", postId > 0 && (await page.evaluate("document.querySelector('[data-blog-post]').dataset.blogStatus")) === "published");
    await shots(page, "blogpainel-gerado");

    const list = await fetch(`${base}/api/blog/posts`).then(async (response) => ({ status: response.status, data: await response.json() }));
    const post = list.data?.[0];
    check("lista pública do blog recebe o artigo novo na frente dos estáticos", list.status === 200 && post?.title?.startsWith("Guia de uso: ") && post?.products?.length === 1 && /^https:\/\//.test(post?.image ?? "") && Array.isArray(post?.body) && post.body.length === 4 && post.tags.length >= 3 && list.data.length === staticPosts + 1, JSON.stringify(post && [post.title, post.category, post.products, post.tags]));
    check("o artigo citou um produto real e saiu sem preço nem prazo", typeof seen[0].slug === "string" && post?.products?.[0] === seen[0].slug && !/R\$|dias úteis|mercado livre|aliexpress/i.test(JSON.stringify(post)));
    check("Groq foi chamado com a chave, o modelo oficial e o produto do catálogo", seen.length === 1 && seen[0].auth === "Bearer e2e-groq-chave-1" && seen[0].model === "openai/gpt-oss-120b" && typeof seen[0].slug === "string" && seen[0].category === post?.category, JSON.stringify(seen[0]));

    const sitemap = await fetch(`${base}/sitemap.xml`).then((response) => response.text());
    check("sitemap.xml passa a listar o artigo do painel", sitemap.includes(`<loc>https://mellimax.shop/blog/${post?.slug}</loc>`) && sitemap.includes(`<lastmod>${post?.date}</lastmod>`));
    const raw = await fetch(`${base}/blog/${post?.slug}`).then(async (response) => ({ status: response.status, html: await response.text() }));
    check("HTML inicial do artigo novo já vem com título, canonical e corpo sem JavaScript", raw.status === 200 && raw.html.includes(`<h1 id="ssr-title">${post?.title}</h1>`) && raw.html.includes(`/blog/${post?.slug}">`) && raw.html.includes("Produtos desta notícia"), `${raw.status} ${post?.slug}`);

    const cooldown = await admin("/blog", "POST", {});
    check("segundo clique imediato é segurado pelo intervalo de 1 minuto", cooldown.status === 409 && /Aguarde um minuto/.test(cooldown.data?.error ?? ""), JSON.stringify(cooldown.data));

    await page.goto(`/blog/${post?.slug}`);
    await page.waitFor(`!!document.querySelector('h1')?.textContent.includes(${JSON.stringify(post?.title.slice(0, 30))})`, { label: "artigo no navegador" });
    await page.waitFor(`document.querySelectorAll('a[href^="/produto/"]').length > 0 && document.body.textContent.includes(${JSON.stringify("Produtos desta notícia")})`, { label: "produtos do artigo linkados" }).catch(() => {});
    check("artigo novo abre no navegador com título, texto e os produtos linkados", (await page.count('a[href^="/produto/"]')) > 0 && (await page.text("h1")) === post?.title && /Ao comprar na loja/.test(await page.text("main")));
    await shots(page, "blogpainel-artigo");

    const archived = await admin(`/blog/${postId}/status`, "POST", { status: "archived" });
    check("artigo pode ser arquivado pelo painel", archived.status === 200 && archived.data?.post?.status === "archived", JSON.stringify(archived.data));
    let gone = 0;
    for (let attempt = 0; attempt < 40 && gone !== 404; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      gone = (await fetch(`${base}/blog/${post?.slug}`)).status;
    }
    const afterList = await fetch(`${base}/api/blog/posts`).then((response) => response.json());
    const afterSitemap = await fetch(`${base}/sitemap.xml`).then((response) => response.text());
    check("artigo arquivado sai do ar: 404 real, fora da lista e do sitemap", gone === 404 && afterList.length === staticPosts && !afterSitemap.includes(`/blog/${post?.slug}<`), `${gone} ${afterList.length}`);
    check("IndexNow key file é servido na raiz", (await fetch(`${base}/${(await import("../../../src/lib/indexNow.js")).INDEXNOW_KEY}.txt`).then((response) => response.text())).trim().length === 32);

    await page.goto("/painel-mx");
    await page.waitFor("!!document.querySelector('#admin-tab-blog')", { label: "painel aberto" });
    await page.click("#admin-tab-blog");
    await page.waitFor("document.querySelector('[data-blog-post]')?.dataset.blogStatus === 'archived'", { label: "artigo arquivado na lista" });
    check("painel mostra o artigo arquivado com a opção de publicar de novo", /fora do ar/.test(clean(await page.text("[data-blog-post]"))) && (await page.text(`#blog-archive-${postId}`)) === "Republicar");
  } finally {
    await new Promise((resolve) => mock.close(resolve));
  }
}
