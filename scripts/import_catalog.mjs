import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pixPrice } from "../src/lib/geniusRules.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = process.env.CATALOG_SRC_DIR || "/home/netuno/melimax/backend/data";
const DATA_DIR = path.join(ROOT, "public", "data");
const DETAILS_DIR = path.join(DATA_DIR, "produtos");
const SEED_FILE = path.join(ROOT, "db", "seed_products.sql");
const MAX_CATALOG_BYTES = 4 * 1024 * 1024;
const STORE_NAME = "MeLLi Max Shop";

const MULTIPLIER = 2.8;
const MIN_PRICE = 79.9;
const MAX_CATALOG_IMAGES = 4;
const DELIVERY = { BR: "4 a 8 dias úteis", CN: "12 a 22 dias úteis" };
const GENERIC_INTRO = {
  BR: "Enviamos do nosso estoque no Brasil com frete grátis para todo o Brasil e código de rastreio.",
  CN: "Importação direta com frete grátis para todo o Brasil, tributos já inclusos no preço e código de rastreio.",
};
const HEADLINE = /^FRETE GRÁTIS PARA TODO O BRASIL/i;
const SKIP_HEADING = /^(envio|garantia|frete|rastreamento|entrega|pra?zo)\b/i;
const MARKETPLACE = /aliexpress|mercado ?livre|mercado ?envios|mercado ?pago|shopee|amazon/i;
const DEADLINE = /\b\d+\s*a\s*\d+\s*dias\b|\bdias\s+(corridos|[úu]teis)\b|prazo (estimado )?de entrega/i;
const CN_CONFLICT = /estoque f[íi]sico|armaz[ée]m brasil|territ[óo]rio nacional/i;
const DROP_ITEM = /^[-•]\s*(produto|categoria)\s*:/i;
const EMPTY_VALUE = /^[^:]{1,40}:$/;
const SHIPS_FROM = /\s*\|\s*Ships From:\s*[^|]+/gi;
const isAllCaps = (s) => /\p{L}{3}/u.test(s) && s === s.toUpperCase();
const sentenceCase = (s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const FALLBACK_CATEGORY = "Importados";
const MIN_TITLE_KEY = 20;
const QUARANTINE_FLAG = /anvisa|anatel|\bbpp\b|marca famosa/i;
const QUARANTINE_ITEMS = new Set(["1005012056195540"]);
const QUARANTINE_SKUS = new Set(["AE-0657-1005012056195540"]);
const QUARANTINE_TITLE = /blu[\s-]?ray/i;
const QUARANTINE_DEVICE = /leitor|gravador|reprodutor|unidade|drive|writer|burner|player/i;
export const itemQuarantined = (sku, itemId, title) =>
  QUARANTINE_SKUS.has(sku) || QUARANTINE_ITEMS.has(itemId) || (QUARANTINE_TITLE.test(title) && QUARANTINE_DEVICE.test(title));
const RESTRICTED = /medicamento|rem[eé]dio|anvisa|r[eé]plica|falsificado|cigarro|vape|(?<![\p{L}])armas?(?![\p{L}])/iu;
const FEED_EXCLUDE = [
  ["TENS/choque elétrico", /(?<![\p{L}])tens(?![\p{L}])|choque el[eé]tric|electrotherap|el[eé]tro ?estimul|estimula[çc][ãa]o (el[eé]tric|neuromuscular)/iu],
  ["mini câmera/A9", /mini\s*c[aâ]mera|\ba9\b/iu, /c[aâ]mera/iu, /selfie|obturador|controle remoto|infantil/iu],
  ["isqueiro/maçarico", /isqueiro|ma[çc]arico|acendedor/iu],
];
const feedExclusion = (title) =>
  FEED_EXCLUDE.find(([label, pattern, require, except]) => (!require || require.test(title)) && pattern.test(title) && !(except && except.test(title)))?.[0] ?? "";
const MAIN_FILE = "aliexpress_produtos.json";
const STORE_FILES = [
  ["cssv_store_catalog.json", "CSSV SHOP Store"],
  ["dropfacil_store_catalog.json", "Dropfacil Store"],
];

const readJson = (file) => {
  const full = path.join(SRC_DIR, file);
  if (!fs.existsSync(full)) return null;
  const data = JSON.parse(fs.readFileSync(full, "utf8"));
  return Array.isArray(data) ? data : Object.values(data).find(Array.isArray) || [];
};
const round2 = (n) => Math.round(n * 100) / 100;
const text = (v) => (typeof v === "string" ? v : v == null ? "" : String(v)).trim();
const isHttpUrl = (u) => /^https?:\/\/\S+$/i.test(u);
const uniq = (arr) => [...new Set(arr)];
const positive = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const cleanText = (s) => text(s).replace(/\u0000/g, "").replace(/\n{3,}/g, "\n\n");
const stripSizeSuffix = (u) => u.replace(/_\d+x\d+\.[a-z]+$/i, "");
const slugify = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
const normalizeText = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const sqlStr = (s) => `'${String(s).replace(/'/g, "''")}'`;

function fromMain(r) {
  const urlsImagens = Array.isArray(r.urls_imagens) ? r.urls_imagens : text(r.urls_imagens).split("|");
  const title = cleanText(r.titulo_ml || r.titulo_aliexpress_original);
  const sku = text(r.sku);
  const itemId = text(r.aliexpress_item_id);
  const images = uniq(
    [ ...(Array.isArray(r.imagens) ? r.imagens : []), ...urlsImagens, r.imagem_1, r.imagem_2, r.imagem_3, r.imagem_4 ]
      .map((u) => text(u))
      .filter(isHttpUrl),
  );
  return {
    source: "main",
    sku,
    itemId,
    title,
    description: cleanText(r.descricao_ml_otimizada),
    brand: text(r.marca),
    model: text(r.modelo),
    category: text(r.categoria_ml).replace(/\s*>\s*Outros\s*$/i, "") || FALLBACK_CATEGORY,
    country: text(r.fornecedor_pais_origem).toLowerCase(),
    cost: positive(r.custo_produto_brl),
    supplierName: text(r.fornecedor_nome),
    supplierUrl: text(r.url_aliexpress),
    images,
    video: text(r.video_url),
    status: text(r.status_anuncio),
    quarantine: itemQuarantined(sku, itemId, title) || QUARANTINE_FLAG.test(`${text(r.bloqueio_motivo)} ${text(r.motivo_risco_politica_ml)}`) || r.marca_famosa_quarentena === true,
  };
}

function fromStore(r, supplier, country) {
  const price = r.inPromotion && r.promotionPiecePriceMoney?.amount != null ? r.promotionPiecePriceMoney : r.piecePriceMoney;
  const itemId = text(r.id);
  const title = cleanText(r.subject || r.seoTitle);
  const images = uniq([r.image350Url, r.skuImageUrl].map((u) => (typeof u === "string" ? stripSizeSuffix(text(u)) : "")).filter(isHttpUrl));
  return {
    source: "store",
    sku: itemId ? `AE-${itemId}` : "",
    itemId,
    title,
    description: "",
    brand: "",
    model: "",
    category: FALLBACK_CATEGORY,
    country,
    cost: positive(price?.amount),
    supplierName: supplier,
    supplierUrl: itemId ? `https://www.aliexpress.com/item/${itemId}.html` : "",
    images,
    video: "",
    status: "",
    quarantine: itemQuarantined(itemId ? `AE-${itemId}` : "", itemId, title),
  };
}

const titleKey = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const cleanDescription = (raw, title, origin) => {
  const details = { intro: [], sections: [] };
  if (!raw) return null;
  let section = null;
  let skipping = false;
  const flush = () => {
    if (section?.items.length) details.sections.push(section);
    section = null;
  };
  for (const block of raw.split(/\n\s*\n/)) {
    const hasItems = /^-\s/m.test(block);
    for (const line of block.split("\n").map((l) => l.trim()).filter(Boolean)) {
      const skip = MARKETPLACE.test(line) || DEADLINE.test(line) || (origin === "CN" && CN_CONFLICT.test(line));
      if (/^[-•]\s*/.test(line)) {
        if (skipping || skip) continue;
        const item = line.replace(/^[-•]\s*/, "").replace(SHIPS_FROM, "").replace(/[;.\s]+$/, "");
        if (!item || DROP_ITEM.test(line) || EMPTY_VALUE.test(item)) continue;
        section ??= { heading: "", items: [] };
        section.items.push(/[.!?]$/.test(item) ? item : `${item}.`);
        continue;
      }
      skipping = false;
      flush();
      if (hasItems && isAllCaps(line)) {
        if (skip || SKIP_HEADING.test(line)) skipping = true;
        else section = { heading: sentenceCase(line), items: [] };
        continue;
      }
      if (skip || HEADLINE.test(line) || normalizeText(line) === normalizeText(title)) continue;
      const paragraph = line.replace(SHIPS_FROM, "").trim();
      if (paragraph) details.intro.push(paragraph);
    }
  }
  flush();
  return details;
};

const genericDescription = (title, origin) => ({
  intro: [`${title.replace(/[.;\s]+$/, "")}. ${GENERIC_INTRO[origin]} Garantia de 30 dias contra defeitos de fabricação.`],
  sections: [],
});

const descriptionText = (d) =>
  [...d.intro, ...d.sections.map((s) => [s.heading, ...s.items].filter(Boolean).join("\n"))].join("\n\n");

const completeness = (p) =>
  (p.images.length ? 1000 : 0) +
  (p.title ? 100 : 0) +
  (p.description ? 50 : 0) +
  (p.category !== FALLBACK_CATEGORY ? 30 : 0) +
  (p.cost > 0 ? 30 : 0) +
  (p.supplierUrl ? 10 : 0) +
  (p.supplierName ? 5 : 0) +
  (p.video ? 20 : 0) +
  Math.min(p.images.length, MAX_CATALOG_IMAGES) +
  (p.source === "main" ? 1 : 0);

const isBR = (country) => /^(brasil|brazil|br)$/.test(country);

function main() {
  const mainRows = readJson(MAIN_FILE);
  if (!mainRows) {
    console.error(`Fonte principal não encontrada: ${path.join(SRC_DIR, MAIN_FILE)}`);
    process.exit(1);
  }
  const mainItems = mainRows.map(fromMain);

  const supplierCountry = new Map();
  for (const p of mainItems) {
    const key = p.supplierName.toLowerCase();
    if (key && p.country && !supplierCountry.has(key)) supplierCountry.set(key, p.country);
  }

  let storeRows = 0, storeInferredBR = 0;
  const candidates = [...mainItems];
  for (const [file, supplier] of STORE_FILES) {
    const rows = readJson(file);
    if (!rows) continue;
    storeRows += rows.length;
    for (const r of rows) {
      const country = supplierCountry.get(supplier.toLowerCase()) || "";
      if (isBR(country)) storeInferredBR++;
      candidates.push(fromStore(r, supplier, country));
    }
  }

  const byKey = new Map();
  let droppedInvalid = 0;
  for (const p of candidates) {
    const key = p.itemId || (p.sku ? `sku:${p.sku}` : "");
    if (!key) { droppedInvalid++; continue; }
    const current = byKey.get(key);
    if (!current || completeness(p) > completeness(current)) byKey.set(key, p);
  }

  const rank = (p) => (p.source === "main" ? 1e9 : 0) + completeness(p);
  const sameTitle = (a, b) => {
    if (a === b) return true;
    const [short, long] = a.length > b.length ? [b, a] : [a, b];
    return short.length >= MIN_TITLE_KEY && long.startsWith(short) && long[short.length] === " ";
  };
  const kept = new Set();
  const keptKeys = [];
  const titleCollisions = new Set();
  let droppedByTitle = 0;
  let videosRecovered = 0;
  for (const p of [...byKey.values()].sort((a, b) => rank(b) - rank(a) || a.cost - b.cost)) {
    const key = titleKey(p.title);
    const keeper = key && keptKeys.find((k) => sameTitle(k.key, key));
    if (keeper) {
      droppedByTitle++;
      titleCollisions.add(keeper.key);
      if (p.video && !keeper.p.video) {
        keeper.p.video = p.video;
        videosRecovered++;
      }
      keeper.p.quarantine ||= p.quarantine;
      continue;
    }
    if (key) keptKeys.push({ key, p });
    kept.add(p);
  }
  const byTitle = [...byKey.values()].filter((p) => kept.has(p));
  const collisionsKeptMain = byTitle.filter((p) => titleCollisions.has(titleKey(p.title)) && p.source === "main").length;

  let droppedUnpriceable = 0;
  const products = [];
  const usedSlugs = new Set();
  const usedSkus = new Set();
  for (const p of byTitle) {
    if (!p.cost || !p.title) { droppedUnpriceable++; continue; }
    const price = Math.max(MIN_PRICE, round2(p.cost * MULTIPLIER));
    let slug = slugify(p.title).slice(0, 80).replace(/-+$/, "") || `produto-${p.itemId}`;
    for (let i = 2; usedSlugs.has(slug); i++) slug = `${slug.replace(/-\d+$/, "")}-${i}`;
    usedSlugs.add(slug);
    let sku = p.sku || `AE-${p.itemId}`;
    if (usedSkus.has(sku)) sku = `${sku}-${p.itemId}`;
    usedSkus.add(sku);
    const origin = isBR(p.country) ? "BR" : "CN";
    const cleaned = cleanDescription(p.description, p.title, origin);
    const details = cleaned ?? genericDescription(p.title, origin);
    const brand = p.brand && !/^(gen[ée]rica?|sem marca|-)$/i.test(p.brand) ? p.brand : "";
    const model = p.model && !/^(padr[ãa]o|gen[ée]ric[oa]|-)$/i.test(p.model) ? p.model : "";
    const video = isHttpUrl(p.video) ? p.video : "";
    const excludedBy = feedExclusion(p.title);
    products.push({
      id: products.length + 1,
      sku,
      itemId: p.itemId,
      slug,
      title: p.title,
      description: descriptionText(details),
      details: { ...details, ...(brand && { brand }), ...(model && { model }) },
      detailsSource: cleaned ? "fonte" : "genérica",
      category: p.category,
      origin_badge: origin,
      delivery_days: DELIVERY[origin],
      supplierName: p.supplierName,
      supplierUrl: p.supplierUrl,
      cost_brl: round2(p.cost),
      price_brl: price,
      pix_price_brl: pixPrice(price),
      images_json: JSON.stringify(p.images),
      images: p.images.slice(0, MAX_CATALOG_IMAGES),
      video_url: video,
      active: p.quarantine || !p.images.length ? 0 : 1,
      merchant_eligible: p.quarantine || RESTRICTED.test(p.title) || excludedBy ? 0 : 1,
      feedExclusion: excludedBy,
      quarantine: p.quarantine,
    });
  }

  const sourceVideos = new Map(mainItems.filter((p) => isHttpUrl(p.video)).map((p) => [p.itemId, p.video]));
  const missingVideos = products.filter((p) => sourceVideos.has(p.itemId) && !p.video_url);
  console.log(`cobertura de vídeo: ${sourceVideos.size} itens com vídeo na fonte | ${products.filter((p) => p.video_url).length} importados com video_url (${videosRecovered} herdado de duplicata) | perdidos=${missingVideos.length}`);
  if (missingVideos.length) {
    console.error(`ERRO: itens com vídeo na fonte sem video_url: ${missingVideos.slice(0, 5).map((p) => p.slug).join(", ")}`);
    process.exit(1);
  }

  const active = products.filter((p) => p.active === 1);
  const catalog = active.map((p) => ({
    id: p.id,
    sku: p.sku,
    slug: p.slug,
    title: p.title,
    category: p.category,
    origin_badge: p.origin_badge,
    delivery_days: p.delivery_days,
    price_brl: p.price_brl,
    pix_price_brl: p.pix_price_brl,
    images: p.images,
    ...(p.video_url && { video_url: p.video_url }),
    active: p.active,
    merchant_eligible: p.merchant_eligible,
  }));

  const counts = new Map();
  for (const p of active) counts.set(p.category, (counts.get(p.category) || 0) + 1);
  const categories = [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));

  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.rmSync(DETAILS_DIR, { recursive: true, force: true });
  fs.mkdirSync(DETAILS_DIR, { recursive: true });
  let detailsBytes = 0;
  for (const p of active) {
    const json = JSON.stringify(p.details);
    fs.writeFileSync(path.join(DETAILS_DIR, `${p.id}.json`), json);
    detailsBytes += Buffer.byteLength(json);
  }
  const catalogJson = JSON.stringify(catalog);
  fs.writeFileSync(path.join(DATA_DIR, "catalog.json"), catalogJson);
  fs.writeFileSync(path.join(DATA_DIR, "categories.json"), JSON.stringify(categories, null, 2) + "\n");

  const lines = [];
  for (const p of products) {
    lines.push(
      "INSERT INTO products (id, sku, aliexpress_item_id, slug, title, description, category, origin_badge, delivery_days, supplier_name, supplier_url, cost_brl, price_brl, pix_price_brl, images_json, active, merchant_eligible) VALUES " +
        `(${p.id}, ${sqlStr(p.sku)}, ${sqlStr(p.itemId)}, ${sqlStr(p.slug)}, ${sqlStr(p.title)}, ${sqlStr(p.description)}, ${sqlStr(p.category)}, ${sqlStr(p.origin_badge)}, ${sqlStr(p.delivery_days)}, ${sqlStr(p.supplierName)}, ${sqlStr(p.supplierUrl)}, ${p.cost_brl.toFixed(2)}, ${p.price_brl.toFixed(2)}, ${p.pix_price_brl.toFixed(2)}, ${sqlStr(p.images_json)}, ${p.active}, ${p.merchant_eligible});`,
    );
  }
  fs.writeFileSync(SEED_FILE, lines.join("\n") + "\n");

  const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
  const count = (fn) => products.filter(fn).length;
  console.log(`fontes: main=${mainItems.length} lojas=${storeRows} | candidatos=${candidates.length}`);
  console.log(`total único: ${products.length} (descartados sem sku/id=${droppedInvalid}, título duplicado=${droppedByTitle}, sem custo/título=${droppedUnpriceable})`);
  console.log(`deduplicação por título: ${titleCollisions.size} grupos, fonte principal mantida em ${collisionsKeptMain} | vídeo: ${active.filter((p) => p.video_url).length} ativos com video_url`);
  console.log(`origem: BR=${count((p) => p.origin_badge === "BR")} CN=${count((p) => p.origin_badge === "CN")} (lojas brutas com país inferido BR=${storeInferredBR})`);
  console.log(`quarentena ANVISA/Anatel/BPP: ${count((p) => p.quarantine)} (active=0 e merchant_eligible=0)`);
  console.log(`quarentena por SKU/item/título (leitor de Blu-ray externo): ${count((p) => itemQuarantined(p.sku, p.itemId, p.title))}`);
  console.log(`merchant_eligible: 1=${count((p) => p.merchant_eligible === 1)} 0=${count((p) => p.merchant_eligible === 0)}`);
  console.log(`blindagem feed (active=1, merchant_eligible=0): ${count((p) => p.feedExclusion && p.active === 1)} itens | ${FEED_EXCLUDE.map(([label]) => `${label}=${count((p) => p.feedExclusion === label && p.active === 1)}`).join("; ")}`);
  console.log(`active: 1=${active.length} 0=${count((p) => p.active === 0)}`);
  console.log(`preço mínimo aplicado (piso 79.90): ${count((p) => round2(p.cost_brl * MULTIPLIER) < MIN_PRICE)}`);
  console.log(`imagens: 0=${count((p) => !p.images.length)} 1=${count((p) => p.images.length === 1)} 2-4=${count((p) => p.images.length >= 2 && p.images.length <= 4)} >4=${count((p) => p.images.length > 4)}`);
  console.log(`categorias: ${categories.length} | top5: ${categories.slice(0, 5).map((c) => `${c.name} (${c.count})`).join("; ")}`);
  console.log(`arquivos: catalog.json=${kb(Buffer.byteLength(catalogJson))} (${catalog.length} itens ativos) | categories.json=${kb(fs.statSync(path.join(DATA_DIR, "categories.json")).size)} | seed_products.sql=${kb(fs.statSync(SEED_FILE).size)}`);

  const allLines = active.flatMap((p) => [...p.details.intro, ...p.details.sections.flatMap((s) => [s.heading, ...s.items])]);
  const leftovers = allLines.filter((l) => MARKETPLACE.test(l) || DEADLINE.test(l)).length;
  console.log(`detalhes: ${active.length} arquivos=${kb(detailsBytes)} | descrição: fonte=${count((p) => p.active === 1 && p.detailsSource === "fonte")} genérica=${count((p) => p.active === 1 && p.detailsSource === "genérica")} | linhas=${allLines.length} seções=${active.reduce((n, p) => n + p.details.sections.length, 0)} marca=${count((p) => p.active === 1 && p.details.brand)} | menções restantes a marketplace/prazo=${leftovers}`);
  if (leftovers) {
    console.error("ERRO: descrição limpa ainda contém menção a marketplace ou prazo.");
    process.exit(1);
  }

  if (Buffer.byteLength(catalogJson) >= MAX_CATALOG_BYTES) {
    console.error("ERRO: catalog.json >= 4 MB — dividir/paginar antes de commitar.");
    process.exit(1);
  }
}

if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
