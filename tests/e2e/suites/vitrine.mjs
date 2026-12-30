import fs from "node:fs";
import path from "node:path";

export const title = "Vitrine: tarja e Pix";

const ROOT = path.resolve(new URL("../../..", import.meta.url).pathname);
const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value).replace(/\s/g, " ");
const clean = (value) => String(value ?? "").replace(/\s/g, " ").trim();
const cents = (value) => Math.round(value * 100);
const pix = (price) => (cents(price) - Math.round((cents(price) * 5) / 100)) / 100;
const oldPix = (price) => Math.round(cents(price) * 0.95) / 100;
const BR_STRIP = "Entrega em todo Brasil de 4 a 8 dias úteis";
const CN_STRIP = (product) => `Importação • Entrega em ${String(product.delivery_days).replace("-", " a ")}`;

const readCards = `(() => [...document.querySelectorAll('a[href^="/produto/"]:not([data-slide] a)')].slice(0, 12).map((card) => {
  const strip = card.querySelector('span.absolute.inset-x-0');
  const box = strip.getBoundingClientRect();
  const style = getComputedStyle(strip);
  return {
    slug: card.getAttribute('href').split('/').pop(),
    strip: strip.textContent.trim(),
    h: Math.round(box.height * 10) / 10,
    w: Math.round(box.width),
    textH: box.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
    over: strip.scrollWidth > strip.clientWidth,
    inside: box.bottom <= card.querySelector('.aspect-square').getBoundingClientRect().bottom + 0.5,
    price: (card.querySelector('p.text-lg')?.textContent ?? '').replace(/\\s/g, ' ').trim(),
    pix: (card.querySelector('p.text-selo-verde')?.textContent ?? '').replace(/\\s/g, ' ').trim()
  };
}))()`;

const readPdp = `(() => ({
  price: (document.querySelector('main p.text-4xl')?.textContent ?? '').replace(/\\s/g, ' ').trim(),
  pix: (document.querySelector('main span.text-2xl.text-selo-verde')?.textContent ?? '').replace(/\\s/g, ' ').trim(),
  badge: document.querySelector('main span.inline-block.rounded-lg')?.textContent.trim() ?? '',
  delivery: document.querySelector('main span.inline-block.rounded-lg')?.parentElement.querySelector('p')?.textContent.trim() ?? '',
  overflow: document.documentElement.scrollWidth - window.innerWidth
}))()`;

const audit = (cards, catalog, mobile) => {
  const bySlug = new Map(catalog.map((product) => [product.slug, product]));
  const products = cards.map((card) => bySlug.get(card.slug)).filter(Boolean);
  return {
    text: cards.length >= 8 && cards.every((card) => card.strip === BR_STRIP),
    heights: new Set(cards.map((card) => card.h)).size === 1,
    widths: new Set(cards.map((card) => card.w)).size === 1,
    lines: cards.every((card) => card.textH <= (mobile ? 30 : 32)),
    twoLines: !mobile || cards.every((card) => card.textH >= 26),
    fits: cards.every((card) => !card.over && card.inside),
    prices: products.length >= 8 && products.every((product) => cards.find((card) => card.slug === product.slug).price === money(product.price_brl)),
    pix: products.length >= 8 && products.every((product) => cards.find((card) => card.slug === product.slug).pix.startsWith(`${money(pix(product.price_brl))} no Pix`)),
    fixed: products.some((product) => oldPix(product.price_brl) !== pix(product.price_brl) && cards.find((card) => card.slug === product.slug).pix.startsWith(money(pix(product.price_brl)))),
  };
};

const noPanelLinks = "[...document.querySelectorAll('a[href*=\"painel-mx\"]')].length === 0 && !document.body.innerHTML.includes('painel-mx')";

export default async function run({ base, newPage, check, shots }) {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  const differs = catalog.find((product) => oldPix(product.price_brl) !== pix(product.price_brl));
  const same = catalog.find((product) => product.origin_badge === "BR" && product.price_brl > 100 && !product.variant_groups) ?? differs;

  const robots = await fetch(`${base}/robots.txt`).then((response) => response.text());
  const sitemap = await fetch(`${base}/sitemap.xml`).then((response) => response.text());
  check("robots.txt bloqueia /painel-mx", /Disallow: \/painel-mx/.test(robots) && !/Disallow: \/admin\b/.test(robots), robots.replace(/\n/g, " | "));
  check("sitemap.xml não lista /painel-mx", sitemap.includes("/produto/") && !sitemap.includes("painel-mx"));

  const page = await newPage({});
  await page.goto("/");
  await page.waitFor("document.querySelectorAll('a[href^=\"/produto/\"]').length >= 20", { label: "vitrine" });
  const desktop = audit(await page.evaluate(readCards), catalog, false);
  check("desktop: tarja verde com o texto novo em todos os cards", desktop.text, JSON.stringify(desktop));
  check("desktop: tarjas com a mesma altura e largura, sem estourar", desktop.heights && desktop.widths && desktop.fits && desktop.lines, JSON.stringify(desktop));
  check("desktop: preço do cartão e preço Pix de cada card batem com a fórmula única", desktop.prices && desktop.pix, JSON.stringify(desktop));
  check("desktop: card onde a fórmula antiga diferia mostra o valor do priceBreakdown", desktop.fixed, `${money(differs.price_brl)}: ${money(pix(differs.price_brl))} x ${money(oldPix(differs.price_brl))}`);
  check("desktop: nenhum link para /painel-mx na home", await page.evaluate(noPanelLinks));
  await shots(page, "11-vitrine-desktop");

  for (const route of ["/envios", "/faq", "/blog", "/trocas"]) {
    await page.goto(route);
    await page.waitFor("!!document.querySelector('main h1')", { label: route });
    check(`desktop: nenhum link para /painel-mx em ${route}`, await page.evaluate(noPanelLinks));
  }
  await page.goto("/envios");
  await page.waitFor("document.querySelectorAll('h2.text-white').length === 2", { label: "selos de envio" });
  const envios = await page.evaluate(`[...document.querySelectorAll('h2.text-white')].map((el) => el.textContent.trim())`);
  check("/envios mostra a tarja verde com o texto novo", envios[0] === `${BR_STRIP} • Frete Grátis` && envios[1] === "Importação • Entrega em 12 a 22 dias úteis • Tributos inclusos • Frete Grátis", envios.join(" | "));
  check("/envios: título e descrição com prazo e transportadora", /entrega em 4 a 8 dias úteis pela J&T Express/i.test(await page.evaluate("document.querySelector('meta[name=\"description\"]')?.content ?? ''")) && /10 a 16 dias úteis \(12 a 22 dias úteis/.test(await page.evaluate("document.querySelector('meta[name=\"description\"]')?.content ?? ''")) && (await page.evaluate("document.querySelector('h1')?.textContent.trim()")) === "Política de Frete e Envios", await page.evaluate("document.querySelector('h1')?.textContent.trim()"));

  await page.type('input[role="combobox"]', differs.title.slice(0, 14));
  await page.waitFor("document.querySelectorAll('#search-suggestions [role=\"option\"]').length >= 1", { label: "sugestões de busca" });
  const suggestions = await page.evaluate(`[...document.querySelectorAll('#search-suggestions [role="option"]')].map((el) => ({ slug: (el.querySelector('a')?.getAttribute('href') ?? '').split('/').pop(), text: el.querySelector('.text-selo-verde').textContent.replace(/\\s+/g, ' ').trim() }))`);
  const bySlug = new Map(catalog.map((product) => [product.slug, product]));
  check(
    "sugestões de busca mostram o mesmo preço Pix",
    suggestions.length >= 1 && suggestions.filter((option) => bySlug.has(option.slug)).every((option) => option.text.startsWith(`${money(pix(bySlug.get(option.slug).price_brl))} no Pix`)),
    suggestions.slice(0, 3).map((option) => option.text).join(" | "),
  );
  await page.press("Escape");

  await page.goto(`/produto/${differs.slug}`);
  await page.waitFor("!!document.querySelector('#add-to-cart')", { label: "página do produto" });
  const pdp = await page.evaluate(readPdp);
  check("PDP: preço do cartão e preço Pix batem com o card", pdp.price === money(differs.price_brl) && pdp.pix === money(pix(differs.price_brl)), JSON.stringify(pdp));
  check("PDP: tarja verde com o texto novo e o prazo", pdp.badge === `${BR_STRIP} • Frete Grátis` && /4 a 8 dias úteis/.test(pdp.delivery) && !/Envio Brasil/.test(pdp.badge), `${pdp.badge} | ${pdp.delivery}`);
  check("PDP: Pix nunca passa do desconto de 5% com o arredondamento antigo (todo preço termina em ,90)", money(pix(same.price_brl)) <= money(oldPix(same.price_brl)) && Math.round(same.price_brl * 100) % 100 === 90);

  await page.click("#add-to-cart");
  await page.waitFor("!!document.querySelector('#cart-pix')", { label: "drawer do carrinho" });
  check("carrinho: total no Pix igual ao Pix da PDP", clean(await page.text("#cart-pix")) === `${money(pix(differs.price_brl))} no Pix ou Cripto (5% OFF)`, await page.text("#cart-pix"));
  await page.click('[data-action="increase"]');
  await page.waitFor("document.querySelector('#cart-count')?.textContent.trim() === '2'", { label: "quantidade 2" });
  check("carrinho: Pix com 2 unidades segue a mesma fórmula", clean(await page.text("#cart-pix")) === `${money(pix(differs.price_brl * 2))} no Pix ou Cripto (5% OFF)`, `${await page.text("#cart-pix")} x ${money(pix(differs.price_brl * 2))}`);
  await page.press("Escape");
  await page.waitFor("!document.querySelector('#cart-drawer')");
  await page.goto("/checkout");
  await page.waitFor("!!document.querySelector('#checkout-total')", { label: "resumo do checkout" });
  check("checkout: total no Pix idêntico ao do carrinho e da PDP", clean(await page.text("#checkout-total")) === money(pix(differs.price_brl * 2)), `${await page.text("#checkout-total")} x ${money(pix(differs.price_brl * 2))}`);
  const summary = clean(await page.text('aside[aria-labelledby="summary-title"]'));
  check("checkout: prazo com o texto novo", summary.includes(`Entrega em todo Brasil de 4 a 8 dias úteis.`), summary.slice(-160));
  check("checkout anônimo: nenhuma chamada além de /api/auth/config (e a do blog já visitado)", page.apiCalls().every((call) => call === "GET /api/auth/config" || call === "GET /api/blog/posts"), page.apiCalls().join(","));
  await shots(page, "11-checkout-desktop");

  const fast = catalog.find((product) => product.origin_badge === "CN" && product.delivery_days === "10-16 dias úteis" && product.image_count === 6);
  const slow = catalog.find((product) => product.origin_badge === "CN" && product.delivery_days === "12-22 dias úteis");
  const readChina = `(() => ({
    badge: document.querySelector('main span.inline-block.rounded-lg')?.textContent.trim() ?? '',
    delivery: document.querySelector('main span.inline-block.rounded-lg')?.parentElement.querySelector('p')?.textContent.trim() ?? '',
    thumbs: document.querySelectorAll('button[aria-label^="Ver foto"]').length,
    counter: document.querySelector('span[aria-live="polite"]')?.textContent.trim() ?? '',
    fields: [...document.querySelectorAll('main dl dt, main dl dd')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()).join(' '),
    transit: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)).find((d) => d['@type'] === 'Product')?.offers?.shippingDetails?.deliveryTime?.transitTime ?? null,
    price: (document.querySelector('main p.text-4xl')?.textContent ?? '').replace(/\\s/g, ' ').trim(),
    pix: (document.querySelector('main span.text-2xl.text-selo-verde')?.textContent ?? '').replace(/\\s/g, ' ').trim(),
    overflow: document.documentElement.scrollWidth - window.innerWidth
  }))()`;
  await page.goto(`/produto/${fast.slug}`);
  await page.waitFor("!!document.querySelector('#add-to-cart') && document.querySelectorAll('button[aria-label^=\"Ver foto\"]').length >= 6", { label: "produto da China" });
  const fastPdp = await page.evaluate(readChina);
  check(
    "PDP China: selo vermelho com o prazo do próprio produto (10 a 16 dias úteis)",
    fastPdp.badge === "Importação • Entrega em 10 a 16 dias úteis • Tributos inclusos • Frete Grátis" && /Entrega em 10 a 16 dias úteis/.test(fastPdp.delivery) && fastPdp.overflow <= 0,
    `${fastPdp.badge} | ${fastPdp.delivery} | ${fastPdp.overflow}`,
  );
  check(
    "PDP China: galeria completa de 6 fotos, SKU CN-, marca e modelo, preço e Pix do catálogo",
    fastPdp.thumbs === 6 && fastPdp.counter === "1 / 6" && fastPdp.fields.includes(`SKU CN-${fast.sku.slice(3)}`) && / Categoria \S/.test(fastPdp.fields) && / Marca \S/.test(fastPdp.fields) && / Modelo \S/.test(fastPdp.fields) && fastPdp.price === money(fast.price_brl) && fastPdp.pix === money(pix(fast.price_brl)),
    JSON.stringify(fastPdp),
  );
  check("JSON-LD China: frete grátis com trânsito de 10 a 16 dias", fastPdp.transit?.minValue === 10 && fastPdp.transit?.maxValue === 16, JSON.stringify(fastPdp.transit));
  await page.goto(`/produto/${slow.slug}`);
  await page.waitFor("!!document.querySelector('#add-to-cart')", { label: "produto da China com prazo padrão" });
  const slowPdp = await page.evaluate(readChina);
  check("PDP China: produto com prazo de 12 a 22 dias mantém o texto padrão", slowPdp.badge === "Importação • Entrega em 12 a 22 dias úteis • Tributos inclusos • Frete Grátis" && slowPdp.transit?.maxValue === 22, JSON.stringify(slowPdp));

  await page.goto("/?departamento=relogios");
  await page.waitFor("document.querySelectorAll('a[href^=\"/produto/\"]').length >= 8", { label: "departamento Relógios & Smartwatches" });
  const watchCards = await page.evaluate(readCards);
  const watchProducts = watchCards.map((card) => bySlug.get(card.slug));
  check(
    "vitrine mista: tarja vermelha da China com o prazo de cada produto e tarja verde do Brasil, sem estourar",
    watchProducts.length >= 8 && watchProducts.every((product, index) => product && watchCards[index].strip === (product.origin_badge === "CN" ? CN_STRIP(product) : BR_STRIP)) && watchCards.every((card) => !card.over && card.inside && card.textH <= 32 && card.pix.startsWith(`${money(pix(bySlug.get(card.slug).price_brl))} no Pix`)),
    JSON.stringify(watchCards.map((card, index) => `${card.strip} h=${card.textH}`)),
  );

  const mobile = await newPage({ mobile: true });
  await mobile.goto("/");
  await mobile.waitFor("document.querySelectorAll('a[href^=\"/produto/\"]').length >= 20", { label: "vitrine mobile" });
  const phone = audit(await mobile.evaluate(readCards), catalog, true);
  check("mobile 2 colunas: tarja verde com o texto novo em todos os cards", phone.text, JSON.stringify(phone));
  check("mobile 2 colunas: tarja em 2 linhas, mesma altura e sem estourar nem desalinhar", phone.heights && phone.widths && phone.fits && phone.lines && phone.twoLines, JSON.stringify(phone));
  check("mobile 2 colunas: preços do cartão e do Pix batem com a fórmula única", phone.prices && phone.pix && phone.fixed, JSON.stringify(phone));
  check("mobile: home sem rolagem horizontal", (await mobile.evaluate("document.documentElement.scrollWidth - window.innerWidth")) <= 0);
  check("mobile: nenhum link para /painel-mx na home", await mobile.evaluate(noPanelLinks));
  await mobile.evaluate("window.scrollTo(0, document.querySelector('a[href^=\"/produto/\"]').getBoundingClientRect().top + window.scrollY - 90); true");
  await shots(mobile, "11-vitrine-mobile");

  await mobile.goto(`/produto/${same.slug}`);
  await mobile.waitFor("!!document.querySelector('#add-to-cart')", { label: "produto mobile" });
  const mobilePdp = await mobile.evaluate(readPdp);
  check("mobile PDP: preço Pix e tarja com o texto novo", mobilePdp.pix === money(pix(same.price_brl)) && mobilePdp.badge === `${BR_STRIP} • Frete Grátis` && mobilePdp.overflow <= 0, JSON.stringify(mobilePdp));
  await mobile.evaluate("document.querySelector('#add-to-cart').click(); true");
  await mobile.waitFor("!!document.querySelector('#cart-pix')", { label: "drawer mobile" });
  check("mobile carrinho: total no Pix igual ao da PDP", clean(await mobile.text("#cart-pix")) === `${money(pix(same.price_brl))} no Pix ou Cripto (5% OFF)`, await mobile.text("#cart-pix"));
  check("mobile: drawer do carrinho sem rolagem horizontal", (await mobile.evaluate("document.documentElement.scrollWidth - window.innerWidth")) <= 0);
  await shots(mobile, "11-carrinho-mobile");
  await mobile.send("Emulation.setDeviceMetricsOverride", { width: 320, height: 800, deviceScaleFactor: 3, mobile: true });
  await mobile.goto(`/produto/${fast.slug}`);
  await mobile.waitFor("!!document.querySelector('#add-to-cart') && document.querySelectorAll('button[aria-label^=\"Ver foto\"]').length >= 6", { label: "produto com 6 fotos em 320 px" });
  const narrow = await mobile.evaluate(
    "(() => { const group = document.querySelector('[role=\"group\"][aria-label=\"Fotos do produto\"]'); return { overflow: document.documentElement.scrollWidth - window.innerWidth, thumbs: group.querySelectorAll('button[aria-label^=\"Ver foto\"]').length, style: getComputedStyle(group).overflowX, scrolls: group.scrollWidth > group.clientWidth, width: window.innerWidth }; })()",
  );
  check("mobile 320 px: as 6 miniaturas da China rolam dentro da galeria, sem rolar a página", narrow.width === 320 && narrow.thumbs === 6 && narrow.style === "auto" && narrow.overflow <= 0, JSON.stringify(narrow));
  await shots(mobile, "11-produto-china-320");
  await mobile.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
}
