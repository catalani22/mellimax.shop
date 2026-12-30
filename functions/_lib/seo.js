import { AI_INFO, aiInfoJsonLd } from "../../src/lib/aiInfo.js";
import { SITE_PAGES, infoJsonLd, sitePage, sitePageUrl } from "../../src/lib/legal.js";
import { articleJsonLd, productJsonLd, WARRANTY_DAYS } from "../../src/lib/structuredData.js";
import { reviewsOf } from "../api/_lib/reviews.js";
import { STORE } from "../../src/lib/store.js";
import { originFor } from "../../src/lib/origin.js";
import { productImage } from "../../src/lib/images.js";
import { formatBRL, formatDate } from "../../src/lib/format.js";
import { variantAttributes } from "../../src/lib/variants.js";

export const SITE_HOST = "mellimax.shop";
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const INSTALLMENTS = 12;
const MAX_RELATED = 24;
const EMAIL_OPT_OUT = ["<!--email_off-->", "<!--/email_off-->"];

const STYLE =
  '#ssr-content{box-sizing:border-box;max-width:960px;margin:0 auto;padding:16px;background:#fff;color:#282F6F;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.6}' +
  "#ssr-content h1{margin:8px 0;color:#012B82;font-size:clamp(1.5rem,4vw,2.25rem);line-height:1.2}" +
  "#ssr-content h2{margin:24px 0 8px;color:#012B82;font-size:1.25rem}" +
  "#ssr-content nav{font-size:12px}" +
  "#ssr-content a{color:#0F6AFD}" +
  "#ssr-content .preco{margin:0;font-size:2rem;font-weight:800;color:#012B82}" +
  "#ssr-content .pix{margin:4px 0;font-size:1.25rem;font-weight:700}" +
  "#ssr-content ul{margin:8px 0;padding-left:20px}" +
  "#ssr-content .selos{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:8px}" +
  "#ssr-content .selos li{border:1px solid #dbe3f5;border-radius:999px;padding:4px 10px;font-size:13px;background:#F5F6FA}" +
  "#ssr-content img{display:block;max-width:100%;height:auto;margin-top:24px;border-radius:12px}";

export const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
export const jsonScript = (data) => JSON.stringify(data).replace(/</g, "\\u003c");
export const httpsUrl = (value) => (typeof value === "string" && /^https:\/\/\S+$/.test(value) ? value : null);

const text = (value) => (typeof value === "string" ? value.trim() : "");
const list = (value) => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
const parseJson = (value) => {
  if (typeof value !== "string" || !value) return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
};

export const cleanPath = (pathname) => (pathname !== "/" && pathname.endsWith("/") ? pathname.replace(/\/+$/, "") || "/" : pathname);

export function canonicalRedirect(url) {
  if (url.hostname !== SITE_HOST && url.hostname !== `www.${SITE_HOST}`) return null;
  const path = cleanPath(url.pathname);
  if (url.hostname === SITE_HOST && path === url.pathname) return null;
  return `${STORE.url}${path}${url.search}`;
}

export function pageTarget(pathname) {
  const path = cleanPath(pathname);
  const product = /^\/produto\/([^/]+)$/.exec(path);
  if (product) return { kind: "product", slug: product[1] };
  const post = /^\/blog\/([^/]+)$/.exec(path);
  if (post) return { kind: "post", slug: post[1] };
  const info = SITE_PAGES.find((page) => page.path === path);
  if (info) return { kind: "info", path: info.path };
  return null;
}

export function productFromRow(row) {
  if (!row || Number(row.active) !== 1) return null;
  const price = Number(row.price_brl);
  if (!Number.isFinite(price) || price <= 0 || !text(row.title) || !SLUG_PATTERN.test(String(row.slug))) return null;
  const images = parseJson(row.images_json);
  return {
    id: Number(row.id ?? 0) || null,
    slug: String(row.slug),
    sku: String(row.sku ?? ""),
    title: row.title.trim(),
    category: String(row.category ?? ""),
    brand: text(row.brand),
    origin_badge: row.origin_badge,
    delivery_days: String(row.delivery_days ?? ""),
    price_brl: price,
    pix_price_brl: Number(row.pix_price_brl),
    images: (Array.isArray(images) ? images : []).map(httpsUrl).filter(Boolean),
    variants: parseJson(row.variants_json),
  };
}

export function describeProduct(product, details) {
  const title = String(product.title ?? "").replace(/[.;\s]+$/, "");
  const intro = details ? list(details.intro) : [`${title}. ${originFor(product).full}. Garantia de ${WARRANTY_DAYS} dias contra defeitos de fabricação.`];
  const sections = (details && Array.isArray(details.sections) ? details.sections : [])
    .map((section) => ({ heading: text(section?.heading), items: list(section?.items) }))
    .filter((section) => section.heading || section.items.length);
  const description = [...intro, ...sections.map((section) => [section.heading, ...section.items].join(" "))].join("\n\n");
  return { intro, sections, description, meta: (intro[0] ?? "").trim().slice(0, 155) || null };
}

export function productBodyHtml(product, intro, sections) {
  const e = escapeHtml;
  const origin = originFor(product);
  const options = variantAttributes(product.variants).filter(([, values]) => values.length > 1);
  const pix = Number.isFinite(product.pix_price_brl) && product.pix_price_brl > 0 ? product.pix_price_brl : null;
  const description = [
    ...intro.map((paragraph) => `<p>${e(paragraph)}</p>`),
    ...sections.map((block) => `${block.heading ? `<h2>${e(block.heading)}</h2>` : ""}${block.items.length ? `<ul>${block.items.map((item) => `<li>${e(item)}</li>`).join("")}</ul>` : ""}`),
  ].join("");
  const image = product.images[0] ? `<img src="${e(productImage(product.images[0], 640))}" alt="${e(product.title)}" loading="lazy" decoding="async" />` : "";
  return [
    `<section id="ssr-content" aria-labelledby="ssr-title" data-ssr-page="produto"><style data-ssr="1">${STYLE}</style>`,
    `<nav aria-label="Você está em"><a href="/">Início</a> › ${e(product.category)}</nav>`,
    `<h1 id="ssr-title">${e(product.title)}</h1>`,
    `<p class="preco">${e(formatBRL(product.price_brl))}</p>`,
    pix ? `<p class="pix">${e(formatBRL(pix))} no Pix ou Cripto (5% OFF)</p>` : "",
    `<p>No cartão de crédito em até ${INSTALLMENTS}x de ${e(formatBRL(product.price_brl / INSTALLMENTS))} (simulação; as condições ficam no checkout).</p>`,
    `<ul class="selos"><li>${product.origin_badge === "BR" ? "Em estoque no Brasil" : "Disponível para pedido"}</li><li>Frete grátis para todo o Brasil</li><li>${e(origin.days)}</li><li>Garantia de ${WARRANTY_DAYS} dias</li><li>7 dias para se arrepender</li>${product.brand ? `<li>Marca: ${e(product.brand)}</li>` : ""}</ul>`,
    `<p>${e(origin.full)}</p>`,
    options.length ? `<h2>Variações disponíveis</h2><ul>${options.map(([name, values]) => `<li>${e(name)}: ${e(values.join(", "))}</li>`).join("")}</ul>` : "",
    `<h2>Descrição</h2>${description || '<p>A descrição detalhada deste produto não está disponível no momento.</p>'}`,
    `<h2>Entrega, pagamento e garantia</h2><ul><li>Frete grátis para todo o Brasil, sem valor mínimo de compra, entregue no endereço do pedido.</li><li>5% de desconto pagando no Pix ou em criptomoeda; cartão de crédito em até ${INSTALLMENTS}x.</li><li>Garantia de ${WARRANTY_DAYS} dias contra defeitos de fabricação e 7 dias após o recebimento para desistir da compra.</li><li>Código de rastreio enviado por e-mail quando o pedido é despachado.</li></ul>`,
    image,
    `<p><a href="/envios">Política de Frete e Envios</a> · <a href="/trocas">Trocas e devoluções</a> · <a href="/faq">Perguntas frequentes</a></p>`,
    "</section>",
  ].join("");
}

export async function productReviews(db, product) {
  if (!db || !product?.id) return null;
  try {
    return await reviewsOf(db, product.id);
  } catch (error) {
    console.error("seo: avaliações indisponíveis", error?.message ?? error);
    return null;
  }
}

export function productContent(product, details, reviews = null) {
  const url = `${STORE.url}/produto/${product.slug}`;
  const { intro, sections, description, meta } = describeProduct(product, details);
  const images = list(details?.images).map(httpsUrl).filter(Boolean);
  return {
    status: 200,
    title: `${product.title} | ${STORE.name}`,
    description: meta,
    image: product.images[0] ?? null,
    type: "website",
    url,
    robots: null,
    jsonLd: productJsonLd(product, { ...(details && typeof details === "object" ? details : {}), brand: text(details?.brand) || product.brand, images }, description, url, reviews),
    body: productBodyHtml(product, intro, sections),
  };
}

export function postBodyHtml(post, products) {
  const e = escapeHtml;
  const paragraphs = list(post.body);
  const highlights = list(post.highlights);
  const items = products.filter((item) => item && SLUG_PATTERN.test(String(item.slug)) && text(item.title));
  const image = httpsUrl(post.image);
  return [
    `<section id="ssr-content" aria-labelledby="ssr-title" data-ssr-page="blog"><style data-ssr="1">${STYLE}</style>`,
    '<nav aria-label="Você está em"><a href="/">Início</a> › <a href="/blog">Blog</a></nav>',
    `<p>${e(post.category)}${/^\d{4}-\d{2}-\d{2}$/.test(String(post.date ?? "")) ? ` · <time datetime="${e(post.date)}">${e(formatDate(post.date))}</time>` : ""}</p>`,
    `<h1 id="ssr-title">${e(post.title)}</h1>`,
    `<p>${e(post.subtitle)}</p>`,
    `<p>Por ${e(STORE.name)}</p>`,
    highlights.length ? `<h2>Destaques do produto</h2><ul>${highlights.map((item) => `<li>${e(item)}</li>`).join("")}</ul>` : "",
    paragraphs.map((paragraph) => `<p>${e(paragraph)}</p>`).join(""),
    items.length
      ? `<h2>Produtos desta notícia</h2><p>Preços com 5% OFF no Pix ou Cripto e frete grátis para todo o Brasil.</p><ul>${items.map((item) => `<li><a href="/produto/${e(item.slug)}">${e(item.title)}</a></li>`).join("")}</ul>`
      : "",
    list(post.tags).length ? `<p>Tags: ${list(post.tags).map((tag) => `<a href="/?q=${encodeURIComponent(tag)}">${e(tag)}</a>`).join(" · ")}</p>` : "",
    image ? `<img src="${e(image)}" alt="${e(post.title)}" loading="lazy" decoding="async" />` : "",
    "</section>",
  ].join("");
}

export function postContent(post, products = []) {
  const url = `${STORE.url}/blog/${post.slug}`;
  return {
    status: 200,
    title: `${post.title} | ${STORE.name}`,
    description: String(post.subtitle ?? "").slice(0, 160) || null,
    image: httpsUrl(post.image),
    type: "article",
    url,
    robots: null,
    jsonLd: articleJsonLd(post, url),
    body: postBodyHtml(post, products),
  };
}

export function infoBodyHtml(path = AI_INFO.path) {
  const page = sitePage(path) ?? AI_INFO;
  const e = escapeHtml;
  const sections = page.sections.map((section) => {
    const items = Array.isArray(section.links)
      ? section.links.map((link) => `<li><a href="${e(link.href)}">${e(link.label)}</a></li>`)
      : list(section.list).map((item, position) => {
          const href = Array.isArray(section.hrefs) ? section.hrefs[position] : null;
          return `<li>${href ? `<a href="${e(href)}">${e(item)}</a>` : e(item)}</li>`;
        });
    return `<h2>${e(section.heading)}</h2>${list(section.paragraphs).map((paragraph) => `<p>${e(paragraph)}</p>`).join("")}${items.length ? `<ul>${items.join("")}</ul>` : ""}`;
  });
  return [
    `<section id="ssr-content" aria-labelledby="ssr-title" data-ssr-page="info"><style data-ssr="1">${STYLE}</style>`,
    `<nav aria-label="Você está em"><a href="/">Início</a> › ${e(page.title)}</nav>`,
    `<h1 id="ssr-title">${e(page.title)}</h1>`,
    `<p>${e(page.intro)}</p>`,
    sections.join(""),
    page.updated ? `<p>Última atualização: ${e(page.updated)}</p>` : "",
    "</section>",
  ].join("");
}

export function infoContent(path = AI_INFO.path) {
  const page = sitePage(path) ?? AI_INFO;
  const url = sitePageUrl(page);
  return {
    status: 200,
    title: `${page.title} | ${STORE.name}`,
    description: page.description,
    image: `${STORE.url}/brand/capa-1-1600.webp`,
    type: "website",
    url,
    robots: null,
    jsonLd: page === AI_INFO ? aiInfoJsonLd() : infoJsonLd(page),
    body: infoBodyHtml(page.path),
  };
}

const NOT_FOUND = {
  product: { heading: "Produto não encontrado", message: "Este produto não está mais disponível na loja.", links: [["/", "Voltar para a loja"], ["/faq", "Perguntas frequentes"]] },
  post: { heading: "Notícia não encontrada", message: "Esta página do blog não existe mais.", links: [["/blog", "Voltar para o blog"], ["/", "Página inicial"]] },
  page: { heading: "Página não encontrada", message: "Este endereço não existe na loja.", links: [["/", "Voltar para a loja"], ["/blog", "Blog"], ["/faq", "Perguntas frequentes"]] },
};

export function notFoundContent(kind) {
  const { heading, message, links } = NOT_FOUND[kind] ?? NOT_FOUND.page;
  const e = escapeHtml;
  return {
    status: 404,
    title: `${heading} | ${STORE.name}`,
    description: null,
    image: null,
    type: null,
    url: null,
    robots: "noindex, follow",
    jsonLd: null,
    body:
      `<section id="ssr-content" aria-labelledby="ssr-title" data-ssr-page="404"><style data-ssr="1">${STYLE}</style>` +
      `<nav aria-label="Você está em"><a href="/">Início</a>${kind === "post" ? ' › <a href="/blog">Blog</a>' : ""}</nav>` +
      `<h1 id="ssr-title">${e(heading)}</h1><p>${e(message)}</p><p>${links.map(([href, label]) => `<a href="${href}">${e(label)}</a>`).join(" · ")}</p></section>`,
  };
}

export function headOps(page) {
  const ops = [];
  const meta = (selector, content) => {
    if (content) ops.push({ selector, set: { content } });
  };
  if (page.title) ops.push({ selector: "title", text: page.title });
  meta('meta[name="description"]', page.description);
  meta('meta[property="og:title"]', page.title);
  meta('meta[property="og:description"]', page.description);
  meta('meta[property="og:type"]', page.type);
  meta('meta[property="og:url"]', page.url);
  meta('meta[property="og:image"]', page.image);
  meta('meta[name="twitter:card"]', page.image ? "summary_large_image" : null);
  const append = [
    page.url && `<link rel="canonical" data-ssr="1" href="${escapeHtml(page.url)}">`,
    page.image && `<meta name="twitter:image" data-ssr="1" content="${escapeHtml(page.image)}">`,
    page.image && `<meta name="twitter:title" data-ssr="1" content="${escapeHtml(page.title ?? "")}">`,
    page.image && `<meta name="twitter:description" data-ssr="1" content="${escapeHtml(page.description ?? "")}">`,
    page.jsonLd && `<script type="application/ld+json" data-ssr="1">${jsonScript(page.jsonLd)}</script>`,
    page.robots && `<meta name="robots" data-ssr="1" content="${escapeHtml(page.robots)}">`,
  ].filter(Boolean).join("");
  if (append) ops.push({ selector: "head", append });
  if (page.body) ops.push({ selector: "#root", html: `${EMAIL_OPT_OUT[0]}${page.body}${EMAIL_OPT_OUT[1]}` });
  return ops;
}

export function applyOps(rewriter, ops) {
  for (const op of ops) {
    rewriter.on(op.selector, {
      element(element) {
        if (op.text != null) element.setInnerContent(op.text);
        if (op.html != null) element.setInnerContent(op.html, { html: true });
        if (op.append) element.append(op.append, { html: true });
        for (const [name, value] of Object.entries(op.set ?? {})) {
          const before = element.getAttribute("content");
          if (before != null && before !== value) element.setAttribute("data-ssr-default", before);
          element.setAttribute(name, value);
        }
      },
    });
  }
  return rewriter;
}
