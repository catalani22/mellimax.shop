import fs from "node:fs";
import path from "node:path";
import { shardPath, shardOf } from "../../../src/lib/shards.js";

export const title = "Galeria via shard, blog diário e feed do Merchant";
const ROOT = path.resolve(new URL("../../..", import.meta.url).pathname);
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const detailsOf = (product) => JSON.parse(read(`public/data/details/${path.basename(shardPath(product.slug))}`))[product.slug];
const GROUP = 'div[role="group"][aria-label="Fotos do produto"]';
const THUMBS = `${GROUP} > button`;
const PLACEHOLDERS = `${GROUP} > span[aria-hidden="true"]`;
const COUNTER = 'span[aria-live="polite"]';
const MAIN = "div.aspect-square img, div.aspect-square video";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RECORDER = `(() => {
  window.__tops = [];
  window.__sawPlaceholder = false;
  const tick = () => {
    const el = document.querySelector('#buy-now');
    if (el) {
      const top = Math.round((el.getBoundingClientRect().top + window.scrollY) * 10) / 10;
      if (window.__tops.at(-1) !== top) window.__tops.push(top);
    }
    if (document.querySelector(${JSON.stringify(PLACEHOLDERS)})) window.__sawPlaceholder = true;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;
const visit = (page, slug) => page.evaluate(`(() => { history.pushState({}, '', ${JSON.stringify(`/produto/${slug}`)}); window.dispatchEvent(new PopStateEvent('popstate')); return true; })()`);
const shardRequests = (page) => page.requests.map((request) => new URL(request.url).pathname).filter((pathname) => pathname.startsWith("/data/details/"));
const jsonLd = "[...document.querySelectorAll('script[type=\"application/ld+json\"]')].map((s) => JSON.parse(s.textContent)).find((d) => d['@type'] === 'Product') ?? null";
const settled = (product) => `document.querySelectorAll(${JSON.stringify(THUMBS)}).length === ${product.image_count + (product.video_url ? 1 : 0)} && document.querySelectorAll(${JSON.stringify(PLACEHOLDERS)}).length === 0`;

async function openProduct(page, product, { latency = 0 } = {}) {
  await page.send("Network.emulateNetworkConditions", { offline: false, latency, downloadThroughput: -1, uploadThroughput: -1 });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: RECORDER });
  await page.goto(`/produto/${product.slug}`);
  await page.waitFor(`${settled(product)} && !!document.querySelector('#buy-now')`, { label: `galeria de ${product.slug.slice(0, 30)}`, timeout: 40000 });
  await pause(500);
  await page.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
}

export default async function run({ base, newPage, check, shots }) {
  const catalog = JSON.parse(read("public/data/catalog.json"));
  const posts = JSON.parse(read("public/data/posts.json"));
  const taxonomy = JSON.parse(read("tests/fixtures/google-product-category.json"));
  const generated = posts.filter((post) => Array.isArray(post.tags) && post.tags.length);
  const active = catalog.filter((product) => product.active === 1);
  const eligible = active.filter((product) => product.images.length);
  const rich = catalog.find((product) => product.image_count === 4 && product.video_url);
  const single = catalog.find((product) => product.image_count === 1 && !product.video_url);
  const other = catalog.find((product) => product.image_count === 4 && product.video_url && product.slug !== rich.slug);
  const [first, second] = generated;

  const feed = await fetch(`${base}/merchant-feed.xml`).then((response) => response.text());
  const items = feed.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const categories = items.map((item) => item.match(/<g:google_product_category>(\d+)<\/g:google_product_category>/)?.[1] ?? "");
  check("feed: todo produto ativo entra (um item por produto), todos com google_product_category numérico da taxonomia", items.length === eligible.length && categories.every(Boolean) && categories.every((id) => taxonomy[id]), `${items.length} x ${eligible.length} | sem categoria: ${categories.filter((id) => !id).length}`);
  check("feed: categorias variadas e coerentes com o departamento", new Set(categories).size > 100 && categories.every((id) => taxonomy[id]) && categories.filter((id) => taxonomy[id].startsWith("Casa e jardim")).length > 500, `${new Set(categories).size} categorias distintas`);
  const fone = catalog.find((product) => eligible.includes(product) && /fones? de ouvido/i.test(product.title));
  const foneItem = items.find((item) => item.includes(`<g:id>${fone.sku}</g:id>`));
  check("feed: fone de ouvido na categoria de áudio do Google", Boolean(fone) && /<g:google_product_category>(543626|505771)<\/g:google_product_category>/.test(foneItem ?? ""), foneItem?.match(/<g:google_product_category>\d+<\/g:google_product_category>/)?.[0] ?? "item não encontrado");

  const sitemap = await fetch(`${base}/sitemap.xml`).then((response) => response.text());
  const urls = sitemap.match(/<loc>[^<]+<\/loc>/g) ?? [];
  check("sitemap: urlset único com home, blog, posts, institucionais e produtos, incluindo os posts novos", /^<\?xml[^>]*>\n<urlset /.test(sitemap) && urls.length === 1 + 1 + posts.length + 7 + active.length && generated.every((post) => sitemap.includes(`https://mellimax.shop/blog/${post.slug}</loc>`)), `${urls.length} URLs`);

  check("blog diário: posts gerados pelo motor no posts.json (2 ou mais), com destaques, tags e produtos reais", generated.length >= 2 && generated.every((post) => post.highlights.length >= 2 && post.tags.length >= 3 && post.products.every((slug) => catalog.some((product) => product.slug === slug && product.active === 1)) && post.body.length >= 3 && post.body.length <= 4), `${generated.length} posts`);

  const page = await newPage({});
  await page.goto("/blog");
  await page.waitFor(`[...document.querySelectorAll('a[href^="/blog/"]')].length >= ${posts.length}`, { label: "listagem do blog" });
  const blog = await page.evaluate(`(() => ({
    links: [...document.querySelectorAll('main a[href^="/blog/"]')].map((a) => a.getAttribute('href')),
    featured: document.querySelector('main a[href^="/blog/"]')?.getAttribute('href') ?? '',
    dates: document.querySelectorAll('time[datetime="2026-12-08"]').length,
    overflow: document.documentElement.scrollWidth - window.innerWidth
  }))()`);
  check("blog: lista os posts novos com a data de hoje, sem duplicar link", generated.every((post) => blog.links.includes(`/blog/${post.slug}`)) && new Set(blog.links).size === blog.links.length && blog.dates === 2 && blog.overflow <= 0, JSON.stringify(blog));
  check("blog: o mais recente (destaque) é um dos posts gerados hoje", generated.some((post) => blog.featured === `/blog/${post.slug}`), blog.featured);
  check("blog anônimo: só a chamada dos artigos do painel", page.apiCalls().every((call) => call === "GET /api/blog/posts"), page.apiCalls().join(", "));

  await page.goto(`/blog/${first.slug}`);
  await page.waitFor(`document.querySelector('h1')?.textContent.trim() === ${JSON.stringify(first.title)} && document.querySelectorAll('#produtos-da-noticia ~ div a[href^="/produto/"]').length >= 1`, { label: "post gerado" });
  const article = await page.evaluate(`(() => ({
    title: document.querySelector('h1')?.textContent.trim(),
    subtitle: document.querySelector('article header p.text-lg')?.textContent.trim(),
    paragraphs: [...document.querySelectorAll('article > div.space-y-5 > p')].map((p) => p.textContent),
    highlights: [...document.querySelectorAll('#destaques-do-produto ~ ul li')].map((li) => li.textContent.trim()),
    tags: [...document.querySelectorAll('ul[aria-label="Tags"] a')].map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') })),
    products: [...document.querySelectorAll('#produtos-da-noticia ~ div a[href^="/produto/"]')].map((a) => a.getAttribute('href')),
    jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)).find((d) => d['@type'] === 'Article') ?? null,
    robots: document.querySelector('meta[name="robots"]')?.content ?? ''
  }))()`);
  check("post gerado: título, subtítulo e parágrafos iguais aos do posts.json", article.title === first.title && article.subtitle === first.subtitle && JSON.stringify(article.paragraphs) === JSON.stringify(first.body), `${article.title} | ${article.paragraphs.length} parágrafos`);
  check("post gerado: destaques reais em lista e tags com link para a busca", JSON.stringify(article.highlights) === JSON.stringify(first.highlights) && article.tags.length === first.tags.length && article.tags.every((tag, index) => tag.text === first.tags[index] && tag.href === `/?q=${encodeURIComponent(first.tags[index])}`), JSON.stringify(article.tags));
  check("post gerado: cards dos produtos citados, Article em JSON-LD com a data de hoje e sem preço no texto", JSON.stringify(article.products) === JSON.stringify(first.products.map((slug) => `/produto/${slug}`)) && article.jsonLd?.headline === first.title && article.jsonLd?.datePublished === "2026-12-08" && article.jsonLd?.inLanguage === "pt-BR" && !/R\$|reais/.test([article.title, article.subtitle, ...article.paragraphs].join(" ")) && !article.paragraphs.slice(0, -1).some((p) => /frete|5% OFF/.test(p)), `${article.products.length} cards | ${article.paragraphs.length} parágrafos | ${JSON.stringify(article.jsonLd).slice(0, 120)}`);
  check("post gerado: autor e editora no JSON-LD trazem a razão social da SLU", article.jsonLd?.author?.legalName === "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA" && article.jsonLd?.publisher?.legalName === "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA" && article.jsonLd?.publisher?.logo?.["@type"] === "ImageObject", JSON.stringify(article.jsonLd?.author));
  check("post gerado: sem promessa proibida no texto", !/cura|emagrec|garantido|100%|milagre|o melhor/i.test([article.title, article.subtitle, ...article.paragraphs, ...article.highlights, ...article.tags.map((tag) => tag.text)].join(" ")));
  check("post gerado anônimo: sem noindex e só a chamada dos artigos do painel", article.robots !== "noindex" && page.apiCalls().every((call) => call === "GET /api/blog/posts"), `${article.robots} | ${page.apiCalls().join(", ")}`);
  await shots(page, "14-blog-post-desktop");
  await page.click('ul[aria-label="Tags"] a');
  await page.waitFor(`location.search.startsWith('?q=') && document.querySelectorAll('a[href^="/produto/"]').length >= 1`, { label: "busca pela tag" });
  const tagged = await page.evaluate(`[...document.querySelectorAll('a[href^="/produto/"]')].length`);
  check("post gerado: clicar numa tag abre a vitrine com produtos daquele termo", tagged >= 1, `${await page.url()} → ${tagged}`);

  await page.goto(`/blog/${second.slug}`);
  await page.waitFor(`document.querySelector('h1')?.textContent.trim() === ${JSON.stringify(second.title)}`, { label: "segundo post gerado" });
  check("segundo post gerado: abre com os destaques e as tags", (await page.count("#destaques-do-produto ~ ul li")) === second.highlights.length && (await page.count('ul[aria-label="Tags"] a')) === second.tags.length);

  await openProduct(page, rich, { latency: 700 });
  const richDetails = detailsOf(rich);
  const total = rich.image_count + 1;
  const gallery = await page.evaluate(`({
    thumbs: document.querySelectorAll(${JSON.stringify(THUMBS)}).length,
    counter: document.querySelector(${JSON.stringify(COUNTER)})?.textContent.trim(),
    alt: document.querySelector(${JSON.stringify(MAIN)})?.getAttribute('alt'),
    src: document.querySelector(${JSON.stringify(MAIN)})?.getAttribute('src'),
    jsonLd: (${jsonLd})?.image,
    tops: window.__tops, sawPlaceholder: window.__sawPlaceholder,
    requests: performance.getEntriesByType('resource').filter((e) => e.name.includes('/data/details/')).length
  })`);
  check("PDP desktop: galeria completa pelo shard (4 fotos + vídeo), com a capa certa e o total no contador", gallery.thumbs === total && gallery.counter === `1 / ${total}` && gallery.alt === `${rich.title} — foto 1 de 4` && gallery.src?.startsWith(rich.images[0]) && gallery.requests === 1 && page.hits(/\/data\/produtos\//) === 0, JSON.stringify({ ...gallery, tops: undefined, jsonLd: undefined }));
  check("PDP desktop: JSON-LD lista as 4 fotos do shard", JSON.stringify(gallery.jsonLd) === JSON.stringify(richDetails.images.map((u) => u)), JSON.stringify(gallery.jsonLd));
  check("PDP desktop: sem pulo de layout enquanto o shard chega (700 ms de latência simulada)", gallery.sawPlaceholder && Math.max(...gallery.tops) - Math.min(...gallery.tops) <= 1, JSON.stringify(gallery.tops));
  await page.click(`button[aria-label="Ver foto 3 de 4"]`);
  await pause(200);
  const third = await page.evaluate(`({ counter: document.querySelector(${JSON.stringify(COUNTER)})?.textContent.trim(), src: document.querySelector(${JSON.stringify(MAIN)})?.getAttribute('src') })`);
  check("PDP desktop: miniatura leva à foto 3 do shard", third.counter === `3 / ${total}` && third.src?.startsWith(richDetails.images[2]), JSON.stringify(third));
  await page.click('button[aria-label="Assistir vídeo do produto"]');
  await pause(300);
  const video = await page.evaluate(`({ counter: document.querySelector(${JSON.stringify(COUNTER)})?.textContent.trim(), el: document.querySelector(${JSON.stringify(MAIN)})?.tagName, poster: document.querySelector('video')?.getAttribute('poster') })`);
  check("PDP desktop: miniatura do vídeo abre o player na última posição, sem baixar .mp4", video.counter === `${total} / ${total}` && video.el === "VIDEO" && video.poster?.startsWith(rich.images[0]) && page.hits(/\.mp4/) === 0, JSON.stringify(video));
  await shots(page, "14-pdp-galeria-desktop");
  await page.click('button[aria-label="Próxima"]');
  await pause(200);
  check("PDP desktop: após o vídeo a seta volta à capa", (await page.text(COUNTER)) === `1 / ${total}`);

  await visit(page, single.slug);
  await page.waitFor(`document.querySelector('h1')?.textContent.trim() === ${JSON.stringify(single.title)} && !!document.querySelector('#buy-now')`, { label: "produto de foto única" });
  await pause(300);
  const singleState = await page.evaluate(`({ thumbs: document.querySelectorAll(${JSON.stringify(GROUP)}).length, next: document.querySelectorAll('button[aria-label="Próxima"]').length, alt: document.querySelector(${JSON.stringify(MAIN)})?.getAttribute('alt') })`);
  check("PDP desktop: produto com uma foto só não tem miniaturas nem setas", singleState.thumbs === 0 && singleState.next === 0 && singleState.alt === `${single.title} — foto 1 de 1`, JSON.stringify(singleState));
  await visit(page, rich.slug);
  await page.waitFor(`document.querySelector('h1')?.textContent.trim() === ${JSON.stringify(rich.title)} && ${settled(rich)}`, { label: "volta ao produto com vídeo" });
  const back = await page.evaluate(`({ counter: document.querySelector(${JSON.stringify(COUNTER)})?.textContent.trim(), thumbs: document.querySelectorAll(${JSON.stringify(THUMBS)}).length, shards: performance.getEntriesByType('resource').filter((e) => e.name.includes(${JSON.stringify(shardPath(rich.slug))})).length })`);
  check("PDP desktop: voltar ao produto reinicia a galeria na capa sem baixar o mesmo shard de novo", back.counter === `1 / ${total}` && back.thumbs === total && back.shards === 1, JSON.stringify(back));

  const mobile = await newPage({ mobile: true });
  await openProduct(mobile, other, { latency: 700 });
  const otherDetails = detailsOf(other);
  const phone = await mobile.evaluate(`({
    thumbs: document.querySelectorAll(${JSON.stringify(THUMBS)}).length,
    counter: document.querySelector(${JSON.stringify(COUNTER)})?.textContent.trim(),
    srcs: [...document.querySelectorAll(${JSON.stringify(`${THUMBS} img`)})].map((img) => img.getAttribute('src')),
    alt: document.querySelector(${JSON.stringify(MAIN)})?.getAttribute('alt'),
    jsonLd: (${jsonLd})?.image?.length,
    tops: window.__tops, sawPlaceholder: window.__sawPlaceholder,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    width: document.querySelector(${JSON.stringify(GROUP)})?.getBoundingClientRect().width,
    groupRight: document.querySelector(${JSON.stringify(GROUP)})?.getBoundingClientRect().right,
    inner: window.innerWidth
  })`);
  const otherTotal = other.image_count + (other.video_url ? 1 : 0);
  check("PDP mobile: galeria completa via shard, com capa, miniaturas e contador certos", phone.thumbs === otherTotal && phone.counter === `1 / ${otherTotal}` && phone.alt === `${other.title} — foto 1 de ${other.image_count}` && phone.srcs.every((src, index) => src?.startsWith(otherDetails.images[index])) && phone.jsonLd === other.image_count, JSON.stringify({ ...phone, tops: undefined, srcs: phone.srcs?.length }));
  check("PDP mobile: sem pulo de layout do botão Comprar enquanto o shard chega", phone.sawPlaceholder && Math.max(...phone.tops) - Math.min(...phone.tops) <= 1, JSON.stringify(phone.tops));
  check("PDP mobile: fileira de miniaturas cabe na tela sem rolagem horizontal", phone.overflow <= 0 && phone.groupRight <= phone.inner, JSON.stringify({ overflow: phone.overflow, right: phone.groupRight, inner: phone.inner }));
  await mobile.click('button[aria-label="Próxima"]');
  await pause(250);
  const next = await mobile.evaluate(`({ counter: document.querySelector(${JSON.stringify(COUNTER)})?.textContent.trim(), src: document.querySelector(${JSON.stringify(MAIN)})?.getAttribute('src'), api: 0 })`);
  check("PDP mobile: seta passa para a foto 2 do shard sem chamada de API", next.counter === `2 / ${otherTotal}` && next.src?.startsWith(otherDetails.images[1]) && mobile.apiCalls().length === 0 && shardRequests(mobile).length === 1, JSON.stringify({ ...next, expected: otherDetails.images.slice(0, 3), calls: mobile.apiCalls(), shards: shardRequests(mobile), slug: other.slug }));
  await shots(mobile, "14-pdp-galeria-mobile");

  await mobile.goto(`/blog/${first.slug}`);
  await mobile.waitFor(`document.querySelector('h1')?.textContent.trim() === ${JSON.stringify(first.title)} && document.querySelectorAll('#produtos-da-noticia ~ div a[href^="/produto/"]').length >= 1`, { label: "post no celular" });
  const phonePost = await mobile.evaluate(`({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    highlights: document.querySelectorAll('#destaques-do-produto ~ ul li').length,
    tags: document.querySelectorAll('ul[aria-label="Tags"] a').length,
    cards: document.querySelectorAll('#produtos-da-noticia ~ div a[href^="/produto/"]').length
  })`);
  check("blog mobile: post gerado abre com destaques, tags e cards dos produtos, sem rolagem horizontal", phonePost.overflow <= 0 && phonePost.highlights === first.highlights.length && phonePost.tags === first.tags.length && phonePost.cards === first.products.length, JSON.stringify(phonePost));
  await shots(mobile, "14-blog-post-mobile");
}
