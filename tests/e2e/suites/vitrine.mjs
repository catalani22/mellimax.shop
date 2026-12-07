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

const readCards = `(() => [...document.querySelectorAll('a[href^="/produto/"]')].slice(0, 12).map((card) => {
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
  const same = catalog.find((product) => oldPix(product.price_brl) === pix(product.price_brl));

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
  check("/envios: descrição da página com o prazo novo", /entrega em todo Brasil de 4 a 8 dias úteis/i.test(await page.evaluate("document.querySelector('meta[name=\"description\"]')?.content ?? ''")), "");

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
  check("PDP: Pix de produto que não mudou continua igual", money(pix(same.price_brl)) === money(oldPix(same.price_brl)));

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
  check("checkout anônimo: nenhuma chamada além de /api/auth/config", page.apiCalls().every((call) => call === "GET /api/auth/config"), page.apiCalls().join(","));
  await shots(page, "11-checkout-desktop");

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
}
