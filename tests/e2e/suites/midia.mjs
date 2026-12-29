import fs from "node:fs";
import path from "node:path";
import { HERO_VIDEO_VERSION } from "../../../src/lib/heroVideos.js";
import { VIDEO_GROUPS, heroVideo, weekGroup } from "../../../src/lib/heroCampaign.js";
import { RETURN_DAYS } from "../../../src/lib/structuredData.js";
import { shardFile, shardOf } from "../../../src/lib/shards.js";

export const title = "Mídia R2, Mega Banner, SEO e quarentena";

const ROOT = path.resolve(new URL("../../..", import.meta.url).pathname);
const BLURAY = /blu[\s-]?ray/i;
const READER = /leitor|gravador|reprodutor|unidade|drive|writer|burner|player/i;
const REMOVED_SLUG = "leitor-de-blu-ray-externo-usb-3-0-e-usb-c-gravador";
const NEXT = '[aria-label="Próximo slide"]';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const bytesOf = (buffer) => new Uint8Array(buffer);
const HANDLING = JSON.stringify({ "@type": "QuantitativeValue", minValue: 0, maxValue: 1, unitCode: "DAY" });
const detailsOf = (product) => JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "details", shardFile(shardOf(product.slug))), "utf8"))[product.slug];
const adminCookieOf = async (page, base) => {
  const { cookies } = await page.send("Network.getCookies", { urls: [`${base}/api/admin/kpis`] });
  const cookie = cookies.find((item) => item.name === "mx_admin");
  return cookie ? `mx_admin=${cookie.value}` : "";
};

const GEOMETRY = `(() => {
  const slide = document.querySelector('[data-slide]');
  const extent = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
    return rects.length ? { left: Math.min(...rects.map((rect) => rect.left)), right: Math.max(...rects.map((rect) => rect.right)), top: Math.min(...rects.map((rect) => rect.top)), bottom: Math.max(...rects.map((rect) => rect.bottom)) } : null;
  };
  const items = [...slide.querySelectorAll('h2, p, a')].filter((el) => !(el.tagName === 'A' && el.querySelector('img') && !el.textContent.trim())).map((el) => ({ el, box: el.tagName === 'A' ? el.getBoundingClientRect() : extent(el) })).filter((item) => item.box);
  const controls = [...document.querySelectorAll('button[aria-label="Slide anterior"], button[aria-label="Próximo slide"], button[aria-label="Ativar som"], button[aria-label="Desativar som"], [aria-label="Escolher slide"]')].map((el) => [el.getAttribute('aria-label'), el.getBoundingClientRect()]);
  const hits = [];
  for (const { el, box } of items) {
    for (const [label, control] of controls) {
      const overlapX = Math.min(box.right, control.right) - Math.max(box.left, control.left);
      const overlapY = Math.min(box.bottom, control.bottom) - Math.max(box.top, control.top);
      if (overlapX > 0.5 && overlapY > 0.5) hits.push(el.tagName + ' ' + el.textContent.trim().slice(0, 18) + ' × ' + label);
    }
  }
  const previous = document.querySelector('button[aria-label="Slide anterior"]').getBoundingClientRect();
  const banner = document.querySelector('[aria-roledescription="carrossel"] > div').getBoundingClientRect();
  const title = items.find((item) => item.el.tagName === 'H2');
  return {
    id: slide.dataset.slide,
    hits,
    textItems: items.length,
    gutter: title ? Math.round(title.box.left - previous.right) : null,
    inside: items.every(({ box }) => box.left >= banner.left && box.right <= banner.right && box.top >= banner.top && box.bottom <= banner.bottom + 0.5),
    overflow: document.documentElement.scrollWidth - window.innerWidth
  };
})()`;

const bannerVideo = `(() => {
  const video = document.querySelector('[data-slide] video');
  if (!video) return null;
  const slide = video.closest('[data-slide]');
  const requests = performance.getEntriesByType('resource').filter((entry) => /\\.mp4([?#]|$)/.test(entry.name)).map((entry) => entry.name);
  return {
    index: Number(slide.dataset.index),
    slide: slide.dataset.slide,
    src: video.querySelector('source').getAttribute('src'),
    current: video.currentSrc,
    ready: video.readyState,
    width: video.videoWidth,
    loop: video.loop,
    title: slide.querySelector('h2')?.textContent.trim() ?? '',
    link: slide.querySelector('a')?.getAttribute('href') ?? '',
    external: requests.filter((url) => !url.startsWith(location.origin + '/media/hero/')),
    overflow: document.documentElement.scrollWidth - window.innerWidth
  };
})()`;

const jsonLd = `(() => {
  const script = document.querySelector('script[type="application/ld+json"]');
  return script ? JSON.parse(script.textContent) : null;
})()`;

const decoded = "(() => { const video = document.querySelector('[data-slide] video'); return !!video && video.readyState >= 2 && video.videoWidth > 0; })()";

async function walkBanner(page) {
  const seen = new Map();
  for (let i = 0; i < 10 && seen.size < 3; i++) {
    await page.click(NEXT);
    await page.waitFor("!!document.querySelector('[data-slide]')", { label: "slide" });
    if (!(await page.evaluate("!!document.querySelector('[data-slide] video')"))) continue;
    await page.waitFor(decoded, { label: "vídeo do banner decodificado", timeout: 20000 });
    const state = await page.evaluate(bannerVideo);
    if (state?.src.startsWith("/media/hero/")) seen.set(state.index, state);
  }
  return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([, state]) => state);
}

async function auditBanner(page) {
  const states = [];
  for (let index = 1; index < 5; index++) {
    await page.click(`[aria-label="Ir para o slide ${index + 1}"]`);
    await page.waitFor(`document.querySelector('[data-slide]')?.dataset.index === '${index}'`, { label: `slide ${index}` });
    if (index < 4) await page.waitFor("(() => { const video = document.querySelector('[data-slide] video'); return !!video && video.readyState >= 1 && video.videoWidth > 0; })()", { label: "vídeo com dimensões", timeout: 20000 });
    await pause(300);
    const state = await page.evaluate(GEOMETRY);
    if (state.textItems > 0) states.push(state);
  }
  return states;
}

const auditJsonLd = (data, product) => {
  if (!data || data["@type"] !== "Product") return false;
  const offers = data.offers ?? {};
  const shipping = offers.shippingDetails ?? {};
  const policy = offers.hasMerchantReturnPolicy ?? {};
  return (
    data.name === product.title &&
    data.sku === product.sku &&
    data.mpn === product.sku &&
    data.brand?.name === "MeLLi Max Shop" &&
    offers.price === product.price_brl.toFixed(2) &&
    offers.priceCurrency === "BRL" &&
    JSON.stringify(shipping.deliveryTime?.handlingTime) === HANDLING &&
    shipping.deliveryTime?.transitTime?.minValue === 4 &&
    shipping.deliveryTime?.transitTime?.maxValue === 8 &&
    policy.applicableCountry === "BR" &&
    policy.merchantReturnDays === RETURN_DAYS &&
    policy.returnPolicyCategory === "https://schema.org/MerchantReturnFiniteReturnWindow" &&
    policy.returnMethod === "https://schema.org/ReturnByMail" &&
    policy.returnFees === "https://schema.org/FreeReturn" &&
    !("review" in data) &&
    !("aggregateRating" in data)
  );
};

export default async function run({ base, newPage, check, shots, adminToken }) {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "catalog.json"), "utf8"));
  const fixture = fs.readFileSync(path.join(ROOT, "tests", "e2e", "fixtures", "hero.mp4"));
  const group = weekGroup(new Date());
  const slugs = VIDEO_GROUPS[group];
  const len = fixture.length;
  const hero = heroVideo(group, 1);

  check("versão dos vídeos do banner preenchida", /^[0-9a-f]{8}$/.test(HERO_VIDEO_VERSION) && HERO_VIDEO_VERSION !== "00000000", HERO_VIDEO_VERSION);
  for (const slot of [1, 2, 3]) {
    const response = await fetch(`${base}${heroVideo(group, slot)}`);
    check(`/media/hero/w${group}-${slot}.mp4 responde 200 com cache imutável`, response.status === 200 && response.headers.get("Cache-Control") === "public, max-age=31536000, immutable" && response.headers.get("Accept-Ranges") === "bytes", `${response.status} ${response.headers.get("Cache-Control")}`);
  }

  const full = await fetch(`${base}${hero}`);
  const fullBytes = bytesOf(await full.arrayBuffer());
  check("/media: GET devolve o vídeo inteiro com o tipo e o tamanho certos", full.status === 200 && full.headers.get("Content-Type") === "video/mp4" && full.headers.get("Content-Length") === String(len) && fullBytes.length === len && fullBytes.every((byte, i) => byte === fixture[i]), `${full.status} ${full.headers.get("Content-Type")} ${fullBytes.length}/${len}`);
  check("/media: cabeçalhos de segurança e ETag presentes", full.headers.get("X-Content-Type-Options") === "nosniff" && Boolean(full.headers.get("ETag")), "");

  const partial = await fetch(`${base}${hero}`, { headers: { Range: "bytes=100-215" } });
  const partialBytes = bytesOf(await partial.arrayBuffer());
  check("/media: Range bytes=100-215 devolve 206 com os bytes pedidos", partial.status === 206 && partial.headers.get("Content-Range") === `bytes 100-215/${len}` && partial.headers.get("Content-Length") === "116" && partialBytes.length === 116 && partialBytes.every((byte, i) => byte === fixture[100 + i]), `${partial.status} ${partial.headers.get("Content-Range")}`);

  const suffix = await fetch(`${base}${hero}`, { headers: { Range: "bytes=-50" } });
  check("/media: Range de sufixo devolve os últimos 50 bytes", suffix.status === 206 && suffix.headers.get("Content-Range") === `bytes ${len - 50}-${len - 1}/${len}` && (await suffix.arrayBuffer()).byteLength === 50, `${suffix.status} ${suffix.headers.get("Content-Range")}`);

  const open = await fetch(`${base}${hero}`, { headers: { Range: `bytes=${len - 300}-` } });
  check("/media: Range aberto vai até o fim do arquivo", open.status === 206 && open.headers.get("Content-Range") === `bytes ${len - 300}-${len - 1}/${len}`, `${open.status} ${open.headers.get("Content-Range")}`);

  const multi = await fetch(`${base}${hero}`, { headers: { Range: "bytes=0-1,5-9" } });
  check("/media: Range múltiplo devolve o arquivo inteiro", multi.status === 200 && (await multi.arrayBuffer()).byteLength === len, String(multi.status));

  const unsatisfiable = await fetch(`${base}${hero}`, { headers: { Range: "bytes=999999-" } });
  check("/media: Range fora do arquivo devolve 416", unsatisfiable.status === 416 && unsatisfiable.headers.get("Content-Range") === `bytes */${len}`, `${unsatisfiable.status} ${unsatisfiable.headers.get("Content-Range")}`);

  const head = await fetch(`${base}${hero}`, { method: "HEAD" });
  check("/media: HEAD devolve o tamanho sem corpo", head.status === 200 && head.headers.get("Content-Length") === String(len) && (await head.text()) === "", String(head.status));

  const post = await fetch(`${base}${hero}`, { method: "POST" });
  check("/media: POST devolve 405", post.status === 405 && post.headers.get("Allow") === "GET, HEAD", String(post.status));

  for (const [label, url] of [
    ["arquivo inexistente", "/media/hero/w9-9.mp4"],
    ["extensão não permitida", "/media/hero/w0-1.txt"],
    ["sem arquivo", "/media"],
    ["acima da pasta", "/media/hero/%2e%2e/w0-1.mp4"],
    ["fora da pasta hero", "/media/w0-1.mp4"],
  ]) {
    const response = await fetch(`${base}${url}`);
    check(`/media: ${label} devolve 404`, response.status === 404, `${url} ${response.status}`);
  }

  const served = await fetch(`${base}/data/catalog.json`).then((response) => response.json());
  const blocked = served.filter((product) => BLURAY.test(product.title) && READER.test(product.title));
  check("catálogo publicado sem leitor de Blu-ray", served.length === catalog.length && blocked.length === 0 && !served.some((product) => product.slug === REMOVED_SLUG), `${served.length} x ${catalog.length} bloqueados=${blocked.length}`);
  const sitemap = await fetch(`${base}/sitemap.xml`).then((response) => response.text());
  const feed = await fetch(`${base}/merchant-feed.xml`).then((response) => response.text());
  check("sitemap e feed sem leitor de Blu-ray", sitemap.includes("/produto/") && !BLURAY.test(sitemap) && !BLURAY.test(feed), "");
  const robots = await fetch(`${base}/robots.txt`).then((response) => response.text());
  check("robots.txt bloqueia painel, conta, checkout, pedido e api", ["/painel-mx", "/minha-conta", "/checkout", "/pedido/", "/api/"].every((rule) => robots.split("\n").includes(`Disallow: ${rule}`)) && !robots.includes("/admin"), robots.replace(/\n/g, " | "));
  const panel = await fetch(`${base}/painel-mx`);
  check("/painel-mx segue com X-Robots-Tag", /noindex, ?nofollow/i.test(panel.headers.get("x-robots-tag") ?? "") && panel.status === 200, String(panel.status));

  const page = await newPage({});
  await page.goto("/");
  await page.waitFor("document.querySelectorAll('a[href^=\"/produto/\"]').length >= 20", { label: "vitrine" });
  check("home: nenhum card do leitor de Blu-ray", (await page.evaluate(`[...document.querySelectorAll('a[href^="/produto/"]')].filter((a) => /blu-ray/i.test(a.getAttribute('href') + a.textContent)).length`)) === 0);

  const visited = await walkBanner(page);
  check("banner desktop: Mega Banner usa os vídeos próprios em /media/hero", visited.length === 3 && visited.every((state) => state.src === heroVideo(group, state.index) && state.current === `${base}${heroVideo(group, state.index)}` && state.slide === slugs[state.index - 1] && state.link === `/produto/${slugs[state.index - 1]}`), JSON.stringify(visited.map((state) => [state.index, state.src, state.current, state.link])));
  check("banner desktop: vídeo do R2 carrega, decodifica e fica em loop", visited.every((state) => state.ready >= 2 && state.width > 0 && state.loop), JSON.stringify(visited.map((state) => [state.ready, state.width, state.loop])));
  check("banner desktop: título de cada vídeo é o do produto do slot", visited.every((state) => state.title === catalog.find((product) => product.slug === slugs[state.index - 1]).title), JSON.stringify(visited.map((state) => state.title.slice(0, 40))));
  check("banner desktop: nenhuma requisição de vídeo fora de /media/hero", visited.every((state) => state.external.length === 0), JSON.stringify(visited.flatMap((state) => state.external).slice(0, 3)));
  await shots(page, "12-banner-video-desktop");

  const imageSlide = "(() => { const img = document.querySelector('[data-slide] img'); return img?.complete && img.naturalWidth > 0 ? { slide: img.closest('[data-slide]').dataset.slide, src: img.currentSrc, width: img.naturalWidth, type: img.closest('[data-slide]').querySelector('source')?.type } : null; })()";
  for (let step = 0; step < 6 && (await page.evaluate("document.querySelector('[data-slide]')?.dataset.slide")) !== "fechamento"; step++) {
    await page.click(NEXT);
    await pause(250);
  }
  await page.waitFor("document.querySelector('[data-slide]')?.dataset.slide === 'fechamento'", { label: "slide de fechamento" });
  await page.waitFor(imageSlide, { label: "banner azul carregado" });
  const closing = await page.evaluate(imageSlide);
  await page.click(NEXT);
  await page.waitFor("document.querySelector('[data-slide]')?.dataset.slide === 'abertura'", { label: "slide de abertura, fechando o loop" });
  await page.waitFor(imageSlide, { label: "banner amarelo carregado" });
  const opening = await page.evaluate(imageSlide);
  check(
    "banner desktop: depois dos vídeos vem o banner azul e o loop volta ao banner amarelo",
    closing.slide === "fechamento" && /hero-fechamento-\d+\.webp$/.test(closing.src ?? "") && closing.width >= 1000 && closing.type === "image/webp" && opening.slide === "abertura" && /hero-abertura\.svg$/.test(opening.src ?? "") && opening.width > 0 && opening.type === "image/svg+xml",
    JSON.stringify({ closing, opening }),
  );
  const geometry = await auditBanner(page);
  check(
    "banner desktop: nos 3 vídeos com texto, nada fica atrás das setas, do botão de som ou dos indicadores",
    geometry.length === 3 && geometry.every((state) => state.hits.length === 0 && state.textItems >= 3),
    JSON.stringify(geometry.filter((state) => state.hits.length).map((state) => [state.id, state.hits])),
  );
  check(
    "banner desktop: título começa depois da seta anterior e o conteúdo fica dentro do banner",
    geometry.every((state) => state.gutter >= 8 && state.inside && state.overflow <= 0),
    JSON.stringify(geometry.map((state) => [state.id, state.gutter, state.inside, state.overflow])),
  );

  const product = catalog.find((item) => item.origin_badge === "BR" && !detailsOf(item).brand);
  await page.goto(`/produto/${product.slug}`);
  await page.waitFor("!!document.querySelector('#add-to-cart') && !!document.querySelector('script[type=\"application/ld+json\"]')", { label: "JSON-LD da página do produto" });
  const data = await page.evaluate(jsonLd);
  check("JSON-LD desktop: frete grátis, manuseio de 0 a 1 dia, prazo, devolução de 7 dias, marca e mpn", auditJsonLd(data, product), JSON.stringify(data?.offers ?? data).slice(0, 260));
  check("JSON-LD desktop: URL da oferta é a página do produto", data?.offers?.url === `${base}/produto/${product.slug}`, data?.offers?.url);
  await shots(page, "12-pdp-jsonld-desktop");

  await page.goto(`/produto/${REMOVED_SLUG}`);
  await page.waitFor("document.body.innerText.includes('Produto não encontrado')", { label: "produto removido" });
  check("leitor de Blu-ray: página do produto não existe mais", (await page.evaluate("document.querySelectorAll('script[type=\"application/ld+json\"]').length")) === 0 && (await page.url()).endsWith(`/produto/${REMOVED_SLUG}`), "");

  await page.goto("/");
  await page.waitFor("document.querySelectorAll('a[href^=\"/produto/\"]').length >= 20", { label: "vitrine" });
  await page.type('input[role="combobox"]', "blu-ray");
  await page.waitFor("!!document.querySelector('#search-suggestions')", { label: "sugestões de busca", timeout: 4000 }).catch(() => {});
  await pause(1500);
  const options = await page.evaluate(`[...document.querySelectorAll('#search-suggestions [role="option"]')].map((el) => el.textContent.trim())`);
  check("leitor de Blu-ray: não aparece nas sugestões de busca", options.filter((text) => BLURAY.test(text) && !/nenhum/i.test(text)).length === 0, options.map((text) => text.slice(0, 40)).join(" | "));
  await page.press("Escape");

  const mobile = await newPage({ mobile: true });
  await mobile.goto("/");
  await mobile.waitFor("document.querySelectorAll('a[href^=\"/produto/\"]').length >= 20", { label: "vitrine mobile" });
  check("mobile: largura da tela de 390", (await mobile.evaluate("window.innerWidth")) === 390);
  const phoneVisited = await walkBanner(mobile);
  check("banner mobile: Mega Banner usa os vídeos próprios e decodifica", phoneVisited.length === 3 && phoneVisited.every((state) => state.src === heroVideo(group, state.index) && state.ready >= 2 && state.width > 0), JSON.stringify(phoneVisited.map((state) => [state.index, state.src, state.ready])));
  check("banner mobile: sem rolagem horizontal e sem vídeo externo", phoneVisited.every((state) => state.overflow <= 0 && state.external.length === 0), JSON.stringify(phoneVisited.map((state) => state.overflow)));
  await shots(mobile, "12-banner-video-mobile");
  const phoneGeometry = await auditBanner(mobile);
  check(
    "banner mobile: nos 3 vídeos com texto, o título de duas linhas não fica atrás das setas, do botão de som ou dos indicadores",
    phoneGeometry.length === 3 && phoneGeometry.every((state) => state.hits.length === 0 && state.textItems >= 3 && state.overflow <= 0),
    JSON.stringify(phoneGeometry.filter((state) => state.hits.length).map((state) => [state.id, state.hits])),
  );
  check(
    "banner mobile: texto começa depois da seta anterior e termina antes da próxima",
    phoneGeometry.every((state) => state.gutter >= 8 && state.inside),
    JSON.stringify(phoneGeometry.map((state) => [state.id, state.gutter, state.inside])),
  );

  await mobile.goto(`/produto/${product.slug}`);
  await mobile.waitFor("!!document.querySelector('#add-to-cart') && !!document.querySelector('script[type=\"application/ld+json\"]')", { label: "JSON-LD mobile" });
  check("JSON-LD mobile: mesmos campos na tela de 390", auditJsonLd(await mobile.evaluate(jsonLd), product) && (await mobile.evaluate("document.documentElement.scrollWidth - window.innerWidth")) <= 0, "");

  await mobile.goto("/painel-mx");
  await mobile.waitFor("!!document.querySelector('#admin-token')", { label: "login do painel" });
  check("/painel-mx mobile: tela de login sem rolagem horizontal", (await mobile.evaluate("document.documentElement.scrollWidth - window.innerWidth")) <= 0 && (await mobile.evaluate("window.innerWidth")) === 390);
  await mobile.type("#admin-token", adminToken);
  await mobile.click("#admin-login");
  await mobile.waitFor("document.querySelectorAll('[data-kpi]').length >= 4", { label: "KPIs do painel" });
  check("/painel-mx mobile: login com a chave abre os KPIs sem rolagem horizontal", (await mobile.evaluate("document.querySelectorAll('[data-kpi]').length")) >= 4 && (await mobile.evaluate("document.documentElement.scrollWidth - window.innerWidth")) <= 0);
  await shots(mobile, "12-painel-mobile");
  const mobileCookie = await adminCookieOf(mobile, base);
  await mobile.click("#admin-logout");
  await mobile.waitFor("!!document.querySelector('#admin-token')", { label: "logout" });
  check("/painel-mx mobile: sair volta para o login", (await mobile.value("#admin-token")) === "");
  const replayMobile = await fetch(`${base}/api/admin/kpis`, { headers: { Cookie: mobileCookie } });
  const browserStatus = await mobile.evaluate("fetch('/api/admin/kpis').then((response) => response.status)");
  check(
    "painel mobile: depois de sair, o cookie antigo é recusado pelo servidor e some do navegador",
    /^mx_admin=\S+\.\S+\.\S+$/.test(mobileCookie) && replayMobile.status === 401 && browserStatus === 401 && (await adminCookieOf(mobile, base)) === "",
    `cookie=${mobileCookie.length} replay=${replayMobile.status} navegador=${browserStatus}`,
  );
  check("páginas públicas: nenhuma chamada /api/admin", page.apiCalls().every((call) => !call.includes("/api/admin/")), page.apiCalls().join(","));
}
