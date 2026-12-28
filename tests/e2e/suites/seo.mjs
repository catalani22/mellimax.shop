import fs from "node:fs";
import path from "node:path";
import { shardPath } from "../../../src/lib/shards.js";

export const title = "SEO: HTML inicial";

const ROOT = path.resolve(new URL("../../..", import.meta.url).pathname);
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
const posts = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/posts.json"), "utf8"));
const products = catalog.slice(0, 60).filter((item) => item.active === 1 && item.images.length);
const [first, second] = [products[0], products.find((item) => item.origin_badge !== products[0].origin_badge) ?? products[1]];
const post = posts[0];
const MISSING = "/produto/nao-existe-e2e";
const STORE = "https://mellimax.shop";
const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
const detailsOf = (slug) => JSON.parse(fs.readFileSync(path.join(ROOT, "public", shardPath(slug)), "utf8"))[slug];

const decode = (value) =>
  String(value ?? "").replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)).replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16))).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

const get = async (base, urlPath) => {
  const response = await fetch(`${base}${urlPath}`, { redirect: "manual" });
  const text = await response.text();
  const tag = (attr, key) => text.match(new RegExp(`<meta\\s+${attr}="${key}"[^>]*>`))?.[0] ?? null;
  const content = (attr, key) => (tag(attr, key) ? decode(tag(attr, key).match(/ content="([^"]*)"/)?.[1]) : null);
  return {
    status: response.status,
    headers: response.headers,
    text,
    bytes: Buffer.byteLength(text),
    title: decode(text.match(/<title>([^<]*)<\/title>/)?.[1]),
    meta: content,
    canonical: [...text.matchAll(/<link rel="canonical"[^>]*href="([^"]*)"/g)].map((match) => decode(match[1])),
    jsonLd: [...text.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1])),
    twitter: (key) => content("name", `twitter:${key}`),
    root: decode(text.match(/<div id="root">([\s\S]*?)<\/div>/)?.[1] ?? ""),
    location: response.headers.get("location"),
  };
};

const head = (page) =>
  page.evaluate(`(() => {
    const meta = (attr, key) => document.head.querySelector('meta[' + attr + '="' + key + '"]')?.getAttribute('content') ?? null;
    return {
      title: document.title,
      description: meta('name', 'description'),
      image: meta('property', 'og:image'),
      type: meta('property', 'og:type'),
      robots: meta('name', 'robots'),
      twitterImage: meta('name', 'twitter:image'),
      canonical: [...document.querySelectorAll('link[rel="canonical"]')].map((el) => el.getAttribute('href')),
      jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)),
      ssr: document.head.querySelectorAll('[data-ssr]').length + document.head.querySelectorAll('meta[data-ssr-default]').length + document.querySelectorAll('#ssr-content').length,
      h1: document.querySelector('h1')?.textContent.trim() ?? ''
    };
  })()`);

const navigate = (page, urlPath) =>
  page.evaluate(`(() => { history.pushState({}, '', ${JSON.stringify(urlPath)}); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); return location.pathname; })()`);

const CAPA = `${STORE}/brand/capa-1-1600.webp`;
const DEFAULT_DESCRIPTION = "MeLLi Max Shop — importação direta e estoque no Brasil com frete grátis.";

export default async function ({ base, check, newPage }) {
  for (const product of [first, second]) {
    const details = detailsOf(product.slug);
    const url = `${STORE}/produto/${product.slug}`;
    const description = details.intro[0].trim().slice(0, 155);
    const page = await get(base, `/produto/${product.slug}`);
    check(`produto ${product.slug.slice(0, 32)}: HTML inicial responde 200`, page.status === 200 && (page.headers.get("content-type") ?? "").includes("text/html"), `${page.status}`);
    check(`produto ${product.slug.slice(0, 32)}: <title> e meta description próprios`, page.title === `${product.title} | MeLLi Max Shop` && page.meta("name", "description") === description, `${page.title} | ${page.meta("name", "description")?.slice(0, 80)}`);
    check(
      `produto ${product.slug.slice(0, 32)}: og:title, og:description, og:image, og:url e twitter com a imagem real`,
      page.meta("property", "og:title") === `${product.title} | MeLLi Max Shop` &&
        page.meta("property", "og:description") === description &&
        page.meta("property", "og:image") === product.images[0] &&
        page.meta("property", "og:url") === url &&
        page.meta("property", "og:type") === "website" &&
        page.twitter("card") === "summary_large_image" &&
        page.twitter("image") === product.images[0],
      `${page.meta("property", "og:image")} | ${page.meta("property", "og:url")} | ${page.twitter("image")}`,
    );
    check(`produto ${product.slug.slice(0, 32)}: canonical único sem barra final`, page.canonical.length === 1 && page.canonical[0] === url, page.canonical.join(", "));
    const productLd = page.jsonLd.filter((node) => node["@type"] === "Product");
    check(
      `produto ${product.slug.slice(0, 32)}: um único JSON-LD de Produto com nome, sku, preço e a URL canônica`,
      page.jsonLd.length === 1 && productLd.length === 1 && productLd[0].name === product.title && productLd[0].sku === product.sku && productLd[0].offers.price === product.price_brl.toFixed(2) && productLd[0].offers.url === url && productLd[0].image[0].startsWith("https://"),
      page.jsonLd.map((node) => node["@type"]).join(","),
    );
    const root = page.root.replace(/<style[^>]*>.*?<\/style>/, "");
    check(
      `produto ${product.slug.slice(0, 32)}: conteúdo legível no HTML (nome, preço, estoque, descrição, ficha)`,
      root.includes(`<h1 id="ssr-title">${product.title.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)}</h1>`) &&
        root.includes(`<p class="preco">${money(product.price_brl)}</p>`) &&
        root.includes(product.origin_badge === "BR" ? "Em estoque no Brasil" : "Disponível para pedido") &&
        root.includes("Frete grátis para todo o Brasil") &&
        details.intro.every((paragraph) => root.includes(paragraph.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`))) &&
        details.sections.every((section) => !section.heading || root.includes(section.heading.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`))) &&
        root.includes('<a href="/trocas">Trocas e devoluções</a>'),
      root.slice(0, 200),
    );
    check(`produto ${product.slug.slice(0, 32)}: HTML enxuto e sem custo, margem ou marca proibida`, page.bytes > 3000 && page.bytes < 40000 && !/cost_brl|custo_brl|multiplicador|margem|mercado\s*(livre|pago)|peritocatalani/i.test(page.text.replace(/https?:\/\/\S+/g, "")), String(page.bytes));
  }

  const missing = await get(base, MISSING);
  check(
    "slug inexistente: HTTP 404 real com noindex, sem canonical, sem JSON-LD e com a página de não encontrada no HTML",
    missing.status === 404 &&
      missing.meta("name", "robots") === "noindex, follow" &&
      missing.canonical.length === 0 &&
      missing.jsonLd.length === 0 &&
      missing.title === "Produto não encontrado | MeLLi Max Shop" &&
      missing.root.includes("<h1 id=\"ssr-title\">Produto não encontrado</h1>") &&
      missing.meta("property", "og:image") === CAPA,
    `${missing.status} | ${missing.meta("name", "robots")} | ${missing.canonical.join(",")}`,
  );
  const missingPost = await get(base, "/blog/nao-existe-e2e");
  check("post inexistente: HTTP 404 real", missingPost.status === 404 && missingPost.title === "Notícia não encontrada | MeLLi Max Shop" && missingPost.root.includes("Notícia não encontrada") && missingPost.root.includes("Esta página do blog não existe mais."), `${missingPost.status} | ${missingPost.title}`);
  check("slug fora do padrão: HTTP 404 sem consultar o catálogo", (await get(base, "/produto/Slug%20Invalido")).status === 404);

  const article = await get(base, `/blog/${post.slug}`);
  check(
    "post do blog: título, resumo, imagem, canonical, tipo artigo e JSON-LD Article no HTML inicial",
    article.status === 200 &&
      article.title === `${post.title} | MeLLi Max Shop` &&
      article.meta("name", "description") === post.subtitle.slice(0, 160) &&
      article.meta("property", "og:image") === post.image &&
      article.meta("property", "og:type") === "article" &&
      article.canonical.join() === `${STORE}/blog/${post.slug}` &&
      article.jsonLd.length === 1 &&
      article.jsonLd[0]["@type"] === "Article" &&
      article.jsonLd[0].headline === post.title &&
      article.root.includes(`<h1 id="ssr-title">${post.title.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)}</h1>`) &&
      article.root.includes(`<time datetime="${post.date}">`) &&
      article.root.includes(`<a href="/produto/${post.products[0]}">`) &&
      post.body.every((paragraph) => article.root.includes(paragraph.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`))),
    `${article.title} | ${article.canonical.join(",")} | ${article.jsonLd.map((node) => node["@type"]).join(",")}`,
  );

  const info = await get(base, "/ai-info");
  check(
    "/ai-info: HTML inicial com título, canonical, grafo JSON-LD e conteúdo da ficha da loja",
    info.status === 200 &&
      info.title === "Informações sobre a loja | MeLLi Max Shop" &&
      info.canonical.join() === `${STORE}/ai-info` &&
      info.jsonLd.length === 1 &&
      info.jsonLd[0]["@graph"].map((node) => node["@type"]).join() === "WebPage,Organization,FAQPage" &&
      info.jsonLd[0]["@graph"][2].mainEntity.length >= 5 &&
      info.root.includes("<h2>Departamentos</h2>") &&
      info.root.includes("O frete é grátis para todo o Brasil") &&
      !/NETUNO|CNPJ|mercado/i.test(info.root),
    `${info.title} | ${info.canonical.join(",")}`,
  );

  const LEGAL = [
    ["/privacidade", "Política de Privacidade", "WebPage", "Páginas relacionadas"],
    ["/termos", "Termos de Uso e de Compra", "WebPage", "Páginas relacionadas"],
    ["/contato", "Contato", "ContactPage", "Páginas de ajuda"],
  ];
  for (const [urlPath, heading, type, lastSection] of LEGAL) {
    const legal = await get(base, urlPath);
    check(
      `${urlPath}: HTML inicial com título, canonical, JSON-LD e o texto completo da página legal`,
      legal.status === 200 &&
        legal.title === `${heading} | MeLLi Max Shop` &&
        (legal.meta("name", "description") ?? "").length >= 70 &&
        legal.meta("property", "og:title") === `${heading} | MeLLi Max Shop` &&
        legal.canonical.join() === `${STORE}${urlPath}` &&
        legal.jsonLd.length === 1 &&
        legal.jsonLd[0]["@graph"].map((node) => node["@type"]).join() === `${type},Organization` &&
        legal.jsonLd[0]["@graph"][0].url === `${STORE}${urlPath}` &&
        legal.root.startsWith("<!--email_off-->") &&
        legal.root.endsWith("<!--/email_off-->") &&
        legal.root.includes(`<h1 id="ssr-title">${heading}</h1>`) &&
        legal.root.includes(`<h2>${lastSection}</h2>`) &&
        legal.root.includes("NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA") &&
        legal.root.includes("70.543.694/0001-99") &&
        legal.root.includes("Última atualização: 22 de dezembro de 2026") &&
        !/mercado\s*(livre|pago|envios)|aliexpress|shopee|amazon|a definir|em cadastro/i.test(legal.root) &&
        !/\b(TODO|TBD|FIXME)\b/.test(legal.root),
      `${legal.status} | ${legal.title} | ${legal.canonical.join(",")} | ${legal.jsonLd.map((node) => node["@graph"]?.map((n) => n["@type"]).join()).join(";")}`,
    );
  }

  for (const [urlPath, expected] of [
    [`/produto/${first.slug}/`, `/produto/${first.slug}`],
    ["/blog/", "/blog"],
  ]) {
    const response = await fetch(`${base}${urlPath}`, { redirect: "manual" });
    check(`${urlPath}: barra final é tolerada no servidor local (o 301 é testado na unidade e em produção)`, response.status === 200 || (response.status === 301 && (response.headers.get("location") ?? "").endsWith(expected)), `${response.status}`);
  }

  for (const urlPath of ["/", "/blog", "/faq", "/envios", "/trocas", "/minha-conta"]) {
    const page = await get(base, urlPath);
    check(`${urlPath}: página estática segue intacta, sem pré-render nem canonical`, page.status === 200 && page.root === "" && page.canonical.length === 0 && page.title === "MeLLi Max Shop", `${page.status} | ${page.title} | ${page.root.slice(0, 60)}`);
  }

  const robots = await fetch(`${base}/robots.txt`).then((response) => response.text());
  const groups = robots.split(/(?=^User-agent: )/m);
  check(
    "robots.txt: 9 grupos (todos os rastreadores + 8 de IA) com as mesmas regras e /painel-mx e /api/ fechados",
    groups.length === 9 && groups.every((group) => ["Disallow: /painel-mx", "Disallow: /api/", "Allow: /"].every((rule) => group.split("\n").includes(rule))) && robots.trim().endsWith("Sitemap: https://mellimax.shop/sitemap.xml"),
    robots.replace(/\n/g, " | ").slice(0, 200),
  );
  const llms = await fetch(`${base}/llms.txt`);
  const llmsText = await llms.text();
  check(
    "llms.txt: arquivo de texto com a ficha da loja e os links canônicos",
    llms.status === 200 && (llms.headers.get("content-type") ?? "").includes("text/plain") && llmsText.startsWith("# MeLLi Max Shop") && ["/ai-info", "/faq", "/envios", "/trocas", "/blog", "/privacidade", "/termos", "/contato"].every((route) => llmsText.includes(`https://mellimax.shop${route}`)) && !/painel-mx|NETUNO|mercado/i.test(llmsText),
    `${llms.status} ${llms.headers.get("content-type")}`,
  );
  const sitemap = await fetch(`${base}/sitemap.xml`).then((response) => response.text());
  check("sitemap.xml: inclui /ai-info e as páginas legais e mantém todos os produtos", sitemap.includes("<loc>https://mellimax.shop/ai-info</loc>") && ["/privacidade", "/termos", "/contato"].every((route) => sitemap.includes(`<loc>https://mellimax.shop${route}</loc>`)) && (sitemap.match(/<loc>https:\/\/mellimax\.shop\/produto\//g) ?? []).length === catalog.filter((item) => item.active === 1).length && !sitemap.includes("painel-mx"));

  const page = await newPage({});
  await page.goto(`/produto/${first.slug}`);
  const expectedDescription = detailsOf(first.slug).intro[0].slice(0, 155);
  await page.waitFor(`!!document.querySelector('#add-to-cart') && document.querySelector('meta[name="description"]')?.getAttribute('content') === ${JSON.stringify(expectedDescription)}`, {
    label: "página do produto montada com a descrição detalhada",
  });
  const afterMount = await head(page);
  check(
    "navegador: depois do React, sobra um JSON-LD de Produto, um canonical e nenhuma tag do HTML inicial duplicada",
    afterMount.title === `${first.title} | MeLLi Max Shop` &&
      afterMount.canonical.join() === `${STORE}/produto/${first.slug}` &&
      afterMount.jsonLd.length === 1 &&
      afterMount.jsonLd[0]["@type"] === "Product" &&
      afterMount.ssr === 0 &&
      afterMount.image === first.images[0] &&
      afterMount.description === expectedDescription &&
      afterMount.robots === null,
    JSON.stringify({ title: afterMount.title, image: afterMount.image, esperado: first.images[0], description: afterMount.description, robots: afterMount.robots }),
  );
  check("navegador: conteúdo estático do HTML inicial dá lugar ao da aplicação sem chamadas de API (só a de avaliações)", (await page.evaluate("!!document.querySelector('#ssr-content')")) === false && page.apiCalls().filter((call) => !/^GET \/api\/products\/\d+\/reviews$/.test(call)).length === 0, page.apiCalls().join(", "));

  await navigate(page, "/");
  await page.waitFor("!!document.querySelector('section[aria-labelledby=\"departamentos\"]')", { label: "home montada" });
  const home = await head(page);
  check(
    "navegação interna para a home: canonical, imagem e descrição voltam aos padrões da loja",
    home.canonical.join() === `${STORE}/` && home.image === CAPA && home.description === DEFAULT_DESCRIPTION && home.jsonLd.map((node) => node["@type"]).join() === "Organization" && home.ssr === 0,
    JSON.stringify({ canonical: home.canonical, image: home.image, ld: home.jsonLd.map((node) => node["@type"]), ssr: home.ssr }),
  );

  await navigate(page, `/produto/${second.slug}`);
  await page.waitFor(`!!document.querySelector('#add-to-cart') && document.querySelector('link[rel="canonical"]')?.getAttribute('href') === ${JSON.stringify(`${STORE}/produto/${second.slug}`)}`, { label: "segundo produto montado" });
  const secondHead = await head(page);
  check(
    "navegação interna para outro produto: metas, canonical e JSON-LD trocam sem sobras do anterior",
    secondHead.canonical.length === 1 &&
      secondHead.canonical[0] === `${STORE}/produto/${second.slug}` &&
      secondHead.jsonLd.length === 1 &&
      secondHead.jsonLd[0].sku === second.sku &&
      secondHead.image === second.images[0] &&
      secondHead.ssr === 0 &&
      secondHead.title === `${second.title} | MeLLi Max Shop`,
    JSON.stringify({ canonical: secondHead.canonical, skus: secondHead.jsonLd.map((node) => node.sku), ssr: secondHead.ssr }),
  );

  await navigate(page, MISSING);
  await page.waitFor(`document.querySelector('h1')?.textContent.trim() === 'Produto não encontrado'`, { label: "produto não encontrado" });
  const notFound = await head(page);
  check("navegação interna para slug inexistente: a aplicação mostra “Produto não encontrado” sem canonical nem JSON-LD", notFound.canonical.length === 0 && notFound.jsonLd.length === 0 && notFound.h1 === "Produto não encontrado", JSON.stringify(notFound));

  await page.goto(MISSING);
  await page.waitFor(`document.querySelector('h1')?.textContent.trim() === 'Produto não encontrado'`, { label: "404 direta" });
  const direct = await head(page);
  check("acesso direto ao slug inexistente: aplicação monta a página de não encontrado por cima do HTML inicial, mantendo o noindex", direct.h1 === "Produto não encontrado" && direct.ssr === 0 && direct.canonical.length === 0 && direct.robots === "noindex, follow", JSON.stringify({ h1: direct.h1, ssr: direct.ssr, robots: direct.robots }));

  await page.goto("/ai-info");
  await page.waitFor(`document.querySelector('h1')?.textContent.trim() === 'Informações sobre a loja'`, { label: "página /ai-info" });
  const infoPage = await head(page);
  const footerLink = await page.evaluate("document.querySelector('footer a[href=\"/ai-info\"]')?.textContent.trim() ?? ''");
  check(
    "/ai-info no navegador: título, canonical, JSON-LD único com FAQPage e link no rodapé",
    infoPage.title === "Informações sobre a loja | MeLLi Max Shop" &&
      infoPage.canonical.join() === `${STORE}/ai-info` &&
      infoPage.jsonLd.length === 1 &&
      ["WebPage", "Organization", "FAQPage"].every((type) => infoPage.jsonLd[0]["@graph"].some((node) => node["@type"] === type)) &&
      footerLink === "Informações da Loja" &&
      infoPage.ssr === 0,
    JSON.stringify({ title: infoPage.title, ld: infoPage.jsonLd.map((node) => node["@type"] ?? node["@graph"]?.map((n) => n["@type"]).join()), footerLink, ssr: infoPage.ssr }),
  );

  await page.goto("/privacidade");
  await page.waitFor(`document.querySelector('h1')?.textContent.trim() === 'Política de Privacidade'`, { label: "página /privacidade" });
  const privacy = await head(page);
  const privacyText = await page.evaluate("document.querySelector('main')?.textContent.replace(/\\s+/g, ' ') ?? ''");
  const footerLegal = await page.evaluate("['/contato', '/privacidade', '/termos'].map((href) => document.querySelector('footer a[href=\"' + href + '\"]')?.textContent.trim() ?? '')");
  check(
    "/privacidade no navegador: título, canonical, JSON-LD único, razão social e CNPJ visíveis e links legais no rodapé",
    privacy.title === "Política de Privacidade | MeLLi Max Shop" &&
      privacy.canonical.join() === `${STORE}/privacidade` &&
      privacy.jsonLd.length === 1 &&
      privacy.jsonLd[0]["@graph"].map((node) => node["@type"]).join() === "WebPage,Organization" &&
      privacy.ssr === 0 &&
      privacyText.includes("NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA") &&
      privacyText.includes("70.543.694/0001-99") &&
      privacyText.includes("Última atualização: 22 de dezembro de 2026") &&
      JSON.stringify(footerLegal) === JSON.stringify(["Contato", "Política de Privacidade", "Termos de Uso"]),
    JSON.stringify({ title: privacy.title, canonical: privacy.canonical, ld: privacy.jsonLd.map((node) => node["@type"] ?? node["@graph"]?.map((n) => n["@type"]).join()), ssr: privacy.ssr, footerLegal }),
  );

  await page.evaluate("(() => { [...document.querySelectorAll('main a')].find((anchor) => anchor.textContent.trim() === 'Termos de Uso e de Compra')?.click(); })()");
  await page.waitFor(`location.pathname === '/termos' && document.querySelector('h1')?.textContent.trim() === 'Termos de Uso e de Compra'`, { label: "link da Política para os Termos" });
  const terms = await head(page);
  const termsText = await page.evaluate("document.querySelector('main')?.textContent.replace(/\\s+/g, ' ') ?? ''");
  check(
    "link interno da Política leva aos Termos sem recarregar a página, com canonical e JSON-LD próprios",
    terms.title === "Termos de Uso e de Compra | MeLLi Max Shop" &&
      terms.canonical.join() === `${STORE}/termos` &&
      terms.jsonLd.length === 1 &&
      terms.jsonLd[0]["@graph"].map((node) => node["@type"]).join() === "WebPage,Organization" &&
      terms.ssr === 0 &&
      termsText.includes("4 a 8 dias úteis") &&
      termsText.includes("12 a 22 dias úteis") &&
      termsText.includes("30 dias de garantia"),
    JSON.stringify({ title: terms.title, canonical: terms.canonical, ld: terms.jsonLd.map((node) => node["@type"] ?? node["@graph"]?.map((n) => n["@type"]).join()), ssr: terms.ssr }),
  );

  await page.goto("/contato");
  await page.waitFor(`document.querySelector('h1')?.textContent.trim() === 'Contato'`, { label: "página /contato" });
  const contact = await head(page);
  const contactLinks = await page.evaluate("[...document.querySelectorAll('main a')].map((anchor) => anchor.getAttribute('href'))");
  check(
    "/contato no navegador: e-mail, WhatsApp e as três redes oficiais como links, com dados da empresa",
    contact.title === "Contato | MeLLi Max Shop" &&
      contact.canonical.join() === `${STORE}/contato` &&
      contact.jsonLd.length === 1 &&
      contact.jsonLd[0]["@graph"].map((node) => node["@type"]).join() === "ContactPage,Organization" &&
      contact.ssr === 0 &&
      contactLinks.includes("mailto:suporte@mellimax.shop") &&
      contactLinks.includes("https://wa.me/5521986271011") &&
      ["https://instagram.com/mellimax.shop", "https://facebook.com/mellimax.shop", "https://tiktok.com/@mellimax.shop"].every((href) => contactLinks.includes(href)),
    JSON.stringify({ title: contact.title, canonical: contact.canonical, ld: contact.jsonLd.map((node) => node["@type"] ?? node["@graph"]?.map((n) => n["@type"]).join()), links: contactLinks }),
  );
}
