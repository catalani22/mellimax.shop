import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dedupeTitles, detailsText, factsHash, factsOf, fallbackDescription, isGenericModel, isValidGtin, normalizeTitle, realBrand, titleIssues, validateContent } from "../src/lib/contentRules.js";
import { variantGroups } from "../src/lib/variants.js";
import { googleProductCategory } from "../src/lib/googleCategory.js";
import { pixPrice } from "../src/lib/geniusRules.js";
import { PRICE_RULES, cnListPrice, multiplierFor, priceBand, priceOf } from "../src/lib/pricing.js";
import { needsChoice, normalizeVariants, priceVariants } from "../src/lib/variantRules.js";
import { cleanTitle } from "../src/lib/titleRules.js";
import { SHARD_COUNT, shardFile, shardOf } from "../src/lib/shards.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = process.env.CATALOG_SRC_DIR || "/home/netuno/melimax/backend/data";
const CN_FILES = (process.env.CATALOG_CN_FILES ?? "aliexpress_cn_catalog.json").split(",").map((name) => name.trim()).filter(Boolean);
const DATA_DIR = path.join(ROOT, "public", "data");
const SHARDS_DIR = path.join(DATA_DIR, "details");
const LEGACY_DETAILS_DIR = path.join(DATA_DIR, "produtos");
const SEED_FILE = path.join(ROOT, "db", "seed_products.sql");
const SYNC_FILE = path.join(ROOT, "db", "sync_products.sql");
const OVERRIDES_FILE = path.join(ROOT, "db", "content_overrides.json");
const FACTS_FILE = path.join(ROOT, "db", "content_facts.json");
const IMAGE_OVERRIDES_FILE = path.join(ROOT, "db", "image_overrides.json");
const CATEGORY_OVERRIDES_FILE = path.join(ROOT, "db", "category_overrides.json");
const MEDIA_IMAGE = /^https:\/\/mellimax\.shop\/media\/products\/[a-z0-9][a-z0-9_-]{0,80}\.jpg$/;
const ENRICHMENT_FILE = process.env.CATALOG_ENRICHMENT_FILE ?? "/home/netuno/melimax/backend/data/fornecedor_datahub_enrichment.json";
const MAX_CATALOG_BYTES = 8 * 1024 * 1024;
const MAX_SHARD_BYTES = 2 * 1024 * 1024;
const STORE_NAME = "MeLLi Max Shop";

const MIN_PRICE = PRICE_RULES.FLOOR;
const MAX_CATALOG_IMAGES = 4;
const DELIVERY = { BR: "4 a 8 dias úteis", CN: "12 a 22 dias úteis" };
const SOURCE_NOISE = /^(?:origem|consulta\s+aliexpress|categoria\s+aliexpress\s+id|fonte|atualizado\s+em|sku|id\s+do\s+produto|pa[íi]s\s+de\s+origem)\s*[:]/i;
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
const REJECTED_FILE = process.env.CATALOG_REJECTED_FILE ?? "/home/netuno/mellimax_reprovados.json";
const CHINA_FILE = process.env.CATALOG_CHINA_FILE ?? "/home/netuno/mellimax_china_3284.csv";
const MAX_CHINA_IMAGES = 6;
const MAIN_FILE = "aliexpress_produtos.json";
const STORE_FILES = [
  ["cssv_store_catalog.json", "CSSV SHOP Store"],
  ["dropfacil_store_catalog.json", "Dropfacil Store"],
];
export const CN_RULES = Object.freeze({ MIN_ORDERS: 500, MIN_RATING: 4.7, MAX_LANDED_COST: 350 });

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
const flag = (v) => v === true || v === 1 || /^(1|true|yes|sim)$/i.test(text(v));
const cleanText = (s) => text(s).replace(/\u0000/g, "").replace(/\n{3,}/g, "\n\n");
const optionsOf = (source) =>
  Object.fromEntries(
    Object.entries(source ?? {})
      .map(([name, value]) => [text(name), text(value && typeof value === "object" ? value.nome ?? value.name ?? value.valor : value)])
      .filter(([name, value]) => name && value && !/^null$/i.test(value)),
  );
const attributesOf = (options) => {
  const attributes = {};
  for (const entry of options) for (const [name, value] of Object.entries(entry.options)) (attributes[name] ??= []).push(value);
  return Object.fromEntries(Object.entries(attributes).map(([name, values]) => [name, uniq(values)]));
};
export const chinaVariants = (variation) => {
  const options = (Array.isArray(variation?.combinacoes_sku) ? variation.combinacoes_sku : [])
    .map((entry) => ({ sku: text(entry?.sku_id), options: optionsOf(entry?.opcoes), image: "", stock: 0 }))
    .filter((entry) => Object.keys(entry.options).length);
  if (options.length < 2) {
    const attributes = Object.fromEntries(Object.entries(variation?.atributos ?? {}).map(([name, values]) => [text(name), uniq((Array.isArray(values) ? values : []).map((value) => text(value && typeof value === "object" ? value.nome ?? value.name ?? value.valor : value)).filter(Boolean))]).filter(([, values]) => values.length));
    return Object.keys(attributes).length ? { attributes, options: [] } : null;
  }
  return { attributes: attributesOf(options), options };
};
export const brVariants = (list) => {
  const options = (Array.isArray(list) ? list : [])
    .map((entry) => {
      const options = optionsOf({ Cor: entry?.cor, Tamanho: entry?.tamanho, Voltagem: entry?.voltagem });
      const model = text(entry?.modelo_opcao);
      if (model && !Object.values(options).includes(model)) options.Modelo = model;
      return { sku: text(entry?.sku_id), options, image: isHttpUrl(text(entry?.imagem)) ? text(entry.imagem) : "", stock: Math.floor(Number(entry?.estoque) || 0), cost: round2(positive(entry?.preco_custo_brl)) };
    })
    .filter((entry) => Object.keys(entry.options).length);
  return options.length > 1 ? { attributes: attributesOf(options), options } : null;
};
const dimensionsOf = (row) => {
  const dimensions = { weight_kg: positive(row.peso_kg), height_cm: positive(row.altura_cm), width_cm: positive(row.largura_cm), length_cm: positive(row.comprimento_cm) };
  return Object.values(dimensions).some((value) => value > 0) ? dimensions : null;
};
export const cleanSourceDescription = (raw) => {
  const kept = [];
  for (const sentence of text(raw).split(/(?<=[.!?])\s+|\n+/)) {
    const line = sentence.trim();
    if (!line || SOURCE_NOISE.test(line) || MARKETPLACE.test(line)) continue;
    kept.push(line.replace(/\s+/g, " "));
    if (kept.join(" ").length > 700) break;
  }
  return kept.join(" ");
};
const loadOverrides = (file) => {
  if (!fs.existsSync(file)) return { itens: {} };
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  return { itens: data && typeof data.itens === "object" && data.itens ? data.itens : {} };
};
const stripSizeSuffix = (u) => u.replace(/_\d+x\d+\.[a-z]+$/i, "");
export const loadJsonFile = (file) => {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
};
export const loadImageOverrides = (file = IMAGE_OVERRIDES_FILE) => loadJsonFile(file);
export function applyImageOverride(product, override) {
  const urls = (list) => (Array.isArray(list) ? list.filter((url) => typeof url === "string" && isHttpUrl(url)) : []);
  if (!override || typeof override !== "object") return {};
  const known = new Set(product.images);
  const valid = (url) => known.has(url) || MEDIA_IMAGE.test(url);
  const images = urls(override.images);
  const feedImages = urls(override.feedImages);
  return {
    ...(images.length && images.every(valid) ? { images } : {}),
    ...(feedImages.length && feedImages.every(valid) ? { feedImages } : {}),
  };
}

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
const PRODUCT_COLUMNS = ["id, sku, aliexpress_item_id, slug, title, description, category, origin_badge, delivery_days, supplier_name, supplier_url, cost_brl, price_brl, pix_price_brl, images_json, active, merchant_eligible, unit_cost_brl, shipping_cost_brl, import_tax_brl, total_landed_cost_brl, orders_count, product_rating, supplier_rating, free_shipping_verified, variant_sku", "brand", "mpn", "gtin", "identifier_exists", "ships_from_country", "shipping_label", "google_product_category", "variants_json"];
const contentFields = (p) =>
  [
    ["brand", sqlStr(p.brand)],
    ["mpn", sqlStr(p.mpn)],
    ["gtin", sqlStr(p.gtin)],
    ["identifier_exists", p.gtin || p.mpn ? "1" : "0"],
    ["ships_from_country", sqlStr(p.origin_badge)],
    ["shipping_label", sqlStr(p.origin_badge === "BR" ? "Nacional" : "Importado")],
    ["google_product_category", sqlStr(p.google_product_category)],
    ["variants_json", sqlStr(p.variants ? JSON.stringify(p.variants) : "")],
  ];
const syncFields = (p) =>
  [
    ["price_brl", p.price_brl.toFixed(2)],
    ["pix_price_brl", p.pix_price_brl.toFixed(2)],
    ["title", sqlStr(p.title)],
    ["description", sqlStr(p.description)],
    ["category", sqlStr(p.category)],
    ["images_json", sqlStr(p.images_json)],
    ...contentFields(p),
  ];
const syncAssignments = (p) => syncFields(p).map(([name, value]) => `${name} = ${value}`).join(", ");
const syncValues = (p) => contentFields(p).map(([, value]) => value).join(", ");

const readRejected = (file) => {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const list = Array.isArray(data) ? data : data?.itens;
  if (!Array.isArray(list) || !list.length) throw new Error(`${file} precisa ter a lista "itens" com os SKUs reprovados.`);
  return [...new Set(list.map((item) => text(typeof item === "string" ? item : item?.sku)).filter(Boolean))];
};

export function fromMain(r, enrichment = null) {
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
    sourceDescription: cleanText(r.descricao_ml_otimizada),
    gtin: isValidGtin(r.codigo_universal_ean) ? String(r.codigo_universal_ean).replace(/\D/g, "") : "",
    mpn: "",
    variants: brVariants(enrichment?.variacoes_aliexpress),
    dimensions: null,
  };
}

export function fromStore(r, supplier, country) {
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
    sourceDescription: "",
    gtin: "",
    mpn: "",
    variants: null,
    dimensions: null,
  };
}

export function fromCn(r) {
  const row = r && typeof r === "object" && !Array.isArray(r) ? r : {};
  const itemId = text(row.item_id ?? row.aliexpress_item_id);
  const title = cleanText(row.title ?? row.titulo ?? row.titulo_aliexpress_original);
  const variantSku = text(row.variant_sku ?? row.sku);
  const sku = variantSku || (itemId ? `AE-${itemId}` : "");
  const unitCost = round2(positive(row.unit_cost_brl));
  const images = uniq(
    [...(Array.isArray(row.images) ? row.images : []), ...text(row.urls_imagens).split("|"), ...(Array.isArray(row.imagens) ? row.imagens : []), row.image]
      .map((u) => text(u))
      .filter(isHttpUrl),
  );
  return {
    source: "cn",
    sku,
    itemId,
    title,
    description: cleanText(row.description ?? row.descricao_ml_otimizada),
    brand: text(row.brand ?? row.marca),
    model: text(row.model ?? row.modelo),
    category: text(row.category ?? row.categoria_ml).replace(/\s*>\s*Outros\s*$/i, "") || FALLBACK_CATEGORY,
    country: "china",
    cost: unitCost,
    supplierName: text(row.supplier_name ?? row.fornecedor_nome),
    supplierUrl: text(row.supplier_url ?? row.url_aliexpress) || (itemId ? `https://www.aliexpress.com/item/${itemId}.html` : ""),
    images,
    video: text(row.video_url),
    status: "",
    quarantine: itemQuarantined(sku, itemId, title) || QUARANTINE_FLAG.test(`${text(row.bloqueio_motivo)} ${text(row.motivo_risco_politica_ml)} ${title}`) || row.marca_famosa_quarentena === true,
    costs: {
      unit_cost_brl: unitCost,
      shipping_cost_brl: round2(positive(row.shipping_cost_brl)),
      import_tax_brl: round2(positive(row.import_tax_brl)),
      total_landed_cost_brl: round2(positive(row.total_landed_cost_brl)),
    },
    ordersCount: Math.floor(positive(row.orders_count)),
    productRating: positive(row.product_rating),
    supplierRating: positive(row.supplier_rating),
    freeShippingVerified: flag(row.free_shipping_verified),
    variantSku,
  };
}

export const CHINA_PRICING = PRICE_RULES;
export const chinaListPrice = cnListPrice;
export const chinaPrice = cnListPrice;
export const cnPrice = chinaPrice;
export const chinaPriceBand = (totalCost) => {
  const band = priceBand("CN", totalCost);
  return `${band.label} (${String(band.multiplier).replace(".", ",")}x sobre o produto)`;
};

export function parseCsv(content) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const source = content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

export function readChinaCsv(content) {
  const rows = parseCsv(content);
  const header = (rows.shift() ?? []).map((name) => name.trim());
  const required = ["aliexpress_item_id", "title", "custo_total_operacao_brl", "category", "google_product_category", "imagem_1"];
  const missing = required.filter((name) => !header.includes(name));
  if (missing.length) throw new Error(`CSV da China sem as colunas ${missing.join(", ")} (${CHINA_FILE}).`);
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== "")).map((cells) => Object.fromEntries(header.map((name, i) => [name, text(cells[i])])));
}

const jsonObject = (value) => {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

export function fromChina(row) {
  const itemId = text(row.aliexpress_item_id);
  const sku = itemId ? `CN-${itemId}` : "";
  const title = cleanText(row.title).replace(/^aliexpress\s+/i, "");
  const unitCost = round2(positive(row.preco_custo_aliexpress_brl));
  const variation = jsonObject(row.variacoes_aliexpress);
  const images = uniq(Array.from({ length: MAX_CHINA_IMAGES }, (_, i) => text(row[`imagem_${i + 1}`])).filter(isHttpUrl));
  return {
    source: "china",
    sku,
    itemId,
    title,
    description: "",
    brand: text(row.marca),
    model: text(row.modelo),
    category: text(row.category),
    country: "china",
    cost: unitCost,
    supplierName: text(row.fornecedor_nome),
    supplierUrl: text(row.url_aliexpress),
    images,
    video: "",
    status: "",
    quarantine: itemQuarantined(sku, itemId, title),
    costs: {
      unit_cost_brl: unitCost,
      shipping_cost_brl: round2(positive(row.custo_frete_vendedor_brl)),
      import_tax_brl: round2(positive(row.imposto_estimado_brl)),
      total_landed_cost_brl: round2(positive(row.custo_total_operacao_brl)),
    },
    ordersCount: Math.floor(positive(row.vendas_aliexpress)),
    productRating: positive(row.avaliacao_produto),
    supplierRating: positive(row.fornecedor_avaliacao),
    freeShippingVerified: flag(row.frete_gratis_confirmado_ali),
    variantSku: text(variation.sku_id_padrao),
    variants: chinaVariants(variation),
    sourceDescription: cleanSourceDescription(row.descricao_aliexpress_original),
    dimensions: dimensionsOf(row),
    gtin: "",
    mpn: "",
    listedPrice: round2(positive(row.price_brl)),
    deliveryDays: text(row.delivery_days),
    googleCategory: text(row.google_product_category),
    department: text(row.department),
  };
}

export function cnVerdict(item) {
  const costs = item.costs;
  const landedCost = round2(costs.unit_cost_brl + costs.shipping_cost_brl + costs.import_tax_brl);
  if (!item.itemId || !item.title) return { reason: "sem título ou id" };
  if (!(costs.unit_cost_brl > 0)) return { reason: "sem custo unitário" };
  if (costs.total_landed_cost_brl > 0 && Math.abs(costs.total_landed_cost_brl - landedCost) > 0.01) return { reason: "custo inconsistente" };
  if (!item.images.length) return { reason: "sem imagem" };
  if (item.ordersCount < CN_RULES.MIN_ORDERS) return { reason: `pedidos < ${CN_RULES.MIN_ORDERS}` };
  if (item.productRating < CN_RULES.MIN_RATING) return { reason: `nota < ${CN_RULES.MIN_RATING}` };
  if (landedCost > CN_RULES.MAX_LANDED_COST) return { reason: `custo > ${CN_RULES.MAX_LANDED_COST.toFixed(2)}` };
  if (item.quarantine || RESTRICTED.test(item.title)) return { reason: "quarentena" };
  return { landedCost, price: cnPrice(costs), band: priceBand("CN", landedCost).index };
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

const genericDescription = (title, origin, item) => ({
  intro: [`${title.replace(/[.;\s]+$/, "")}. ${GENERIC_INTRO[origin]} Garantia de 30 dias contra defeitos de fabricação.`],
  sections: fallbackDescription({ rawTitle: title, brand: item.brand, model: item.model, attributes: item.attributes, dimensions: item.dimensions }).sections,
});

// Fatos de quando um conteúdo por IA foi escrito, antes da normalização das variações e das correções de categoria.
export const legacyFacts = (p, facts) => {
  const attributes = p.sourceAttributes && JSON.stringify(p.sourceAttributes) !== JSON.stringify(facts.attributes) ? p.sourceAttributes : null;
  const category = p.sourceCategory && p.sourceCategory !== facts.category ? p.sourceCategory : null;
  return [[attributes, null], [null, category], [attributes, category]]
    .filter(([a, c]) => a || c)
    .map(([a, c]) => ({ ...facts, ...(a ? { attributes: a } : {}), ...(c ? { category: c } : {}) }));
};

export function finalizeContent(products, overrides = {}, categoryOverrides = {}) {
  const applied = { ai: 0, rejected: 0, renamed: 0, fallback: 0, choice: 0, cleaned: 0, recategorized: 0 };
  for (const p of products) {
    p.sourceTitle = p.title;
    p.title = normalizeTitle(p.title, { brand: p.brand, model: p.model });
    const override = overrides[p.sku];
    if (override) {
      const facts = factsOf(p);
      // Conteúdo gerado antes da normalização das variações continua valendo: a validação usa os fatos de quando ele foi escrito.
      const legacy = legacyFacts(p, facts);
      const candidate = {
        title: typeof override.titulo === "string" ? override.titulo.trim() : "",
        paragraphs: Array.isArray(override.paragrafos) ? override.paragrafos.filter((item) => typeof item === "string") : [],
        bullets: Array.isArray(override.bullets) ? override.bullets.filter((item) => typeof item === "string") : [],
      };
      const basis = legacy.find((candidate) => override.fatos === factsHash(candidate)) ?? (override.fatos === factsHash(facts) ? facts : null);
      if (basis && validateContent(candidate, basis).ok) {
        p.title = candidate.title;
        p.details = {
          ...p.details,
          intro: candidate.paragraphs,
          sections: candidate.bullets.length ? [{ heading: "Ficha do produto", items: candidate.bullets.map((item) => (/[.!?]$/.test(item) ? item : `${item}.`)) }] : [],
        };
        p.contentSource = "ia";
        applied.ai++;
      } else {
        applied.rejected++;
        if (process.env.CONTENT_DEBUG) console.error(`conteúdo recusado ${p.sku}: hash=${Boolean(basis)} ${JSON.stringify(validateContent(candidate, basis ?? facts))} atributos=${JSON.stringify(facts.attributes).slice(0, 160)}`);
      }
    }
    // Depois de tirar a lista de cores ou o código, o que sobra pode ficar curto demais: nesse caso vale o título da fonte, limpo.
    const acceptable = (value) => value && value.includes(" ") && !titleIssues(value).length;
    let cleaned = cleanTitle(p.title);
    if (cleaned !== p.title && !acceptable(cleaned)) cleaned = acceptable(cleanTitle(normalizeTitle(p.sourceTitle, { brand: p.brand, model: p.model }))) ? cleanTitle(normalizeTitle(p.sourceTitle, { brand: p.brand, model: p.model })) : p.title;
    if (cleaned !== p.title) {
      p.title = cleaned;
      applied.cleaned++;
    }
    p.contentSource ??= p.detailsSource === "fonte" ? "fonte" : "regras";
    if (p.contentSource === "regras") applied.fallback++;
    p.description = descriptionText(p.details);
    const categoryFix = categoryOverrides[p.sku];
    if (categoryFix?.category) {
      p.sourceCategory = p.category;
      p.category = categoryFix.category;
      applied.recategorized++;
    }
    p.needsChoice = needsChoice({ title: p.title, description: p.description, hasPicker: variantGroups(p.variants) > 0 });
    if (p.needsChoice) applied.choice++;
  }
  applied.renamed = dedupeTitles(products);
  for (const p of products) {
    p.google_product_category = String(googleProductCategory(p.category, p.title) || 0);
    p.facts = factsOf(p);
    p.factsHash = factsHash(p.facts);
  }
  return applied;
}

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

const BASE_COSTS = (cost) => ({ unit_cost_brl: round2(cost), shipping_cost_brl: 0, import_tax_brl: 0, total_landed_cost_brl: round2(cost) });
const BASE_METRICS = { ordersCount: 0, productRating: 0, supplierRating: 0, freeShippingVerified: false, variantSku: "" };

export function buildCatalog({ baseItems, cnItems = [], chinaItems = [], rejectedSkus = [], overrides = {}, imageOverrides = {}, categoryOverrides = {} }) {
  const byKey = new Map();
  let droppedInvalid = 0;
  for (const p of baseItems) {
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
  const byTitleAll = [...byKey.values()].filter((p) => kept.has(p));
  const collisionsKeptMain = byTitleAll.filter((p) => titleCollisions.has(titleKey(p.title)) && p.source === "main").length;

  const rejected = new Set(rejectedSkus.filter(Boolean));
  const byTitle = byTitleAll.filter((p) => !rejected.has(p.sku));
  const rejectedDropped = { listed: rejected.size, base: byTitleAll.length - byTitle.length, cn: 0, china: 0 };

  const products = [];
  const usedSlugs = new Set();
  const usedSkus = new Set();
  const variantStats = {
    deduped: 0,
    merged: 0,
    renamed: 0,
    dropped: 0,
    packPriced: 0,
    costPriced: 0,
  };
  const variantCounters = { deduped: () => variantStats.deduped++, merged: () => variantStats.merged++, renamed: () => variantStats.renamed++, dropped: () => variantStats.dropped++, packPriced: () => variantStats.packPriced++, costPriced: () => variantStats.costPriced++ };
  const addProduct = (p, { origin, cost, price, costs, metrics, multiplier, deliveryDays, fullGallery }) => {
    let slug = slugify(p.title);
    if (slug.length > 80) slug = slug.slice(0, 80).replace(/-[^-]*$/, "");
    slug = slug.replace(/-+$/, "") || `produto-${p.itemId}`;
    for (let i = 2; usedSlugs.has(slug); i++) slug = `${slug.replace(/-\d+$/, "")}-${i}`;
    usedSlugs.add(slug);
    let sku = p.sku || `AE-${p.itemId}`;
    if (usedSkus.has(sku)) sku = `${sku}-${p.itemId}`;
    usedSkus.add(sku);
    const cleaned = cleanDescription(p.description, p.title, origin);
    const sourceAttributes = p.variants?.attributes ?? {};
    const variants = priceVariants(normalizeVariants(p.variants, variantCounters), { price, origin }, variantCounters);
    const attributes = variants?.attributes ?? {};
    const details = cleaned ?? genericDescription(p.title, origin, { brand: p.brand, model: p.model, attributes, dimensions: p.dimensions });
    const brand = realBrand(p.brand);
    const model = isGenericModel(p.model) ? "" : text(p.model);
    const video = isHttpUrl(p.video) ? p.video : "";
    const excludedBy = feedExclusion(p.title);
    const image = applyImageOverride(p, imageOverrides[p.sku]);
    if (image.images) p.images = image.images;
    const gallery = p.images.slice(0, fullGallery ? MAX_CHINA_IMAGES : MAX_CATALOG_IMAGES);
    products.push({
      id: products.length + 1,
      sku,
      itemId: p.itemId,
      slug,
      title: p.title,
      description: descriptionText(details),
      details: { ...details, images: gallery, ...(image.feedImages ? { feedImages: image.feedImages } : {}), ...(brand && { brand }), ...(model && { model }), ...(variants && { variants }) },
      detailsSource: cleaned ? "fonte" : "genérica",
      brand,
      model,
      mpn: text(p.mpn),
      gtin: text(p.gtin),
      attributes,
      sourceAttributes,
      variants: variants ?? null,
      sourceDescription: text(p.sourceDescription),
      dimensions: p.dimensions ?? null,
      category: p.category,
      origin_badge: origin,
      delivery_days: deliveryDays || DELIVERY[origin],
      supplierName: p.supplierName,
      supplierUrl: p.supplierUrl,
      cost_brl: round2(cost),
      price_brl: price,
      pix_price_brl: pixPrice(price),
      images_json: JSON.stringify(p.images),
      images: gallery,
      video_url: video,
      active: p.quarantine || !p.images.length ? 0 : 1,
      merchant_eligible: p.quarantine || RESTRICTED.test(p.title) || excludedBy ? 0 : 1,
      feedExclusion: excludedBy,
      quarantine: p.quarantine,
      ...costs,
      orders_count: metrics.ordersCount,
      product_rating: metrics.productRating,
      supplier_rating: metrics.supplierRating,
      free_shipping_verified: metrics.freeShippingVerified ? 1 : 0,
      variant_sku: metrics.variantSku,
      multiplier,
    });
  };

  let droppedUnpriceable = 0;
  for (const p of byTitle) {
    if (!p.cost || !p.title) { droppedUnpriceable++; continue; }
    const origin = isBR(p.country) ? "BR" : "CN";
    addProduct(p, { origin, cost: p.cost, price: priceOf(origin, BASE_COSTS(p.cost)), costs: BASE_COSTS(p.cost), metrics: BASE_METRICS, multiplier: multiplierFor(origin, p.cost) });
  }

  const cn = { total: cnItems.length, approved: 0, rejected: {}, landedMin: 0, landedMax: 0 };
  const reject = (reason) => {
    cn.rejected[reason] = (cn.rejected[reason] ?? 0) + 1;
  };
  const seenKeys = new Set();
  const seenTitles = new Set();
  for (const p of [...cnItems].sort((a, b) => completeness(b) - completeness(a))) {
    if (rejected.has(p.sku)) { rejectedDropped.cn++; continue; }
    const verdict = cnVerdict(p);
    if (verdict.reason) {
      reject(verdict.reason);
      continue;
    }
    const key = p.itemId || (p.sku ? `sku:${p.sku}` : "");
    const title = titleKey(p.title);
    if (byKey.has(key) || seenKeys.has(key) || !title || keptKeys.some((k) => sameTitle(k.key, title)) || seenTitles.has(title)) {
      reject("duplicata");
      continue;
    }
    seenKeys.add(key);
    seenTitles.add(title);
    cn.approved++;
    cn.landedMin = cn.landedMin ? Math.min(cn.landedMin, verdict.landedCost) : verdict.landedCost;
    cn.landedMax = Math.max(cn.landedMax, verdict.landedCost);
    addProduct(p, {
      origin: "CN",
      cost: verdict.landedCost,
      price: verdict.price,
      costs: { unit_cost_brl: p.costs.unit_cost_brl, shipping_cost_brl: p.costs.shipping_cost_brl, import_tax_brl: p.costs.import_tax_brl, total_landed_cost_brl: verdict.landedCost },
      metrics: { ordersCount: p.ordersCount, productRating: p.productRating, supplierRating: p.supplierRating, freeShippingVerified: p.freeShippingVerified, variantSku: p.variantSku },
      multiplier: multiplierFor("CN", verdict.landedCost),
    });
  }

  const china = { total: chinaItems.length, imported: 0, duplicated: 0, floor: 0, repriced: 0, shielded: 0, highCost: 0, bands: {}, rejected: {}, listed: [], current: [] };
  const chinaReject = (reason) => {
    china.rejected[reason] = (china.rejected[reason] ?? 0) + 1;
  };
  for (const p of chinaItems) {
    if (rejected.has(p.sku)) { rejectedDropped.china++; chinaReject("reprovado"); continue; }
    if (!p.itemId || !p.title || !p.images.length || !(p.costs.total_landed_cost_brl > 0)) { chinaReject("sem id, título, custo ou imagem"); continue; }
    if (byKey.has(p.itemId) || seenKeys.has(p.itemId)) { china.duplicated++; continue; }
    seenKeys.add(p.itemId);
    const price = chinaPrice(p.costs);
    if (p.costs.total_landed_cost_brl < PRICE_RULES.FLOOR) china.floor++;
    const band = priceBand("CN", p.costs.total_landed_cost_brl).index;
    if (band > 0) china.highCost++;
    china.bands[band] = (china.bands[band] ?? 0) + 1;
    if (price !== p.listedPrice) china.repriced++;
    china.imported++;
    china.listed.push(p.listedPrice);
    china.current.push(price);
    if (p.quarantine || RESTRICTED.test(p.title) || feedExclusion(p.title)) china.shielded++;
    addProduct(p, {
      origin: "CN",
      cost: p.costs.total_landed_cost_brl,
      price,
      costs: { unit_cost_brl: p.costs.unit_cost_brl, shipping_cost_brl: p.costs.shipping_cost_brl, import_tax_brl: p.costs.import_tax_brl, total_landed_cost_brl: p.costs.total_landed_cost_brl },
      metrics: { ordersCount: p.ordersCount, productRating: p.productRating, supplierRating: p.supplierRating, freeShippingVerified: p.freeShippingVerified, variantSku: p.variantSku },
      multiplier: round2(price / p.costs.total_landed_cost_brl),
      deliveryDays: p.deliveryDays,
      fullGallery: true,
    });
  }

  const content = finalizeContent(products, overrides, categoryOverrides);

  return {
    products,
    stats: { droppedInvalid, droppedByTitle, droppedUnpriceable, titleCollisions: titleCollisions.size, collisionsKeptMain, videosRecovered, cn, china, rejectedDropped, content, variants: variantStats },
  };
}

function writeShards(active) {
  fs.rmSync(SHARDS_DIR, { recursive: true, force: true });
  fs.mkdirSync(SHARDS_DIR, { recursive: true });
  const buckets = Array.from({ length: SHARD_COUNT }, () => []);
  for (const p of active) buckets[shardOf(p.slug)].push([p.slug, p.details]);
  let total = 0;
  let largest = 0;
  buckets.forEach((entries, index) => {
    const json = JSON.stringify(Object.fromEntries(entries));
    const file = path.join(SHARDS_DIR, shardFile(index));
    fs.writeFileSync(file, json);
    total += Buffer.byteLength(json);
    largest = Math.max(largest, Buffer.byteLength(json));
    if (Buffer.byteLength(json) >= MAX_SHARD_BYTES) {
      console.error(`ERRO: ${shardFile(index)} >= 2 MB — aumentar o número de shards antes de commitar.`);
      process.exit(1);
    }
  });
  fs.rmSync(LEGACY_DETAILS_DIR, { recursive: true, force: true });
  return { total, largest };
}

function main() {
  const mainRows = readJson(MAIN_FILE);
  if (!mainRows) {
    console.error(`Fonte principal não encontrada: ${path.join(SRC_DIR, MAIN_FILE)}`);
    process.exit(1);
  }
  const enrichment = new Map();
  if (fs.existsSync(ENRICHMENT_FILE)) {
    const data = JSON.parse(fs.readFileSync(ENRICHMENT_FILE, "utf8"));
    for (const entry of Array.isArray(data) ? data : []) if (entry?.item_id) enrichment.set(text(entry.item_id), entry);
  }
  const mainItems = mainRows.map((row) => fromMain(row, enrichment.get(text(row.aliexpress_item_id)) ?? null));
  const overrides = loadOverrides(OVERRIDES_FILE);

  const supplierCountry = new Map();
  for (const p of mainItems) {
    const key = p.supplierName.toLowerCase();
    if (key && p.country && !supplierCountry.has(key)) supplierCountry.set(key, p.country);
  }

  let storeRows = 0, storeInferredBR = 0;
  const storeItems = [];
  for (const [file, supplier] of STORE_FILES) {
    const rows = readJson(file);
    if (!rows) continue;
    storeRows += rows.length;
    for (const r of rows) {
      const country = supplierCountry.get(supplier.toLowerCase()) || "";
      if (isBR(country)) storeInferredBR++;
      storeItems.push(fromStore(r, supplier, country));
    }
  }

  let cnRows = 0;
  const cnFiles = [];
  const cnItems = [];
  for (const file of CN_FILES) {
    const rows = readJson(file);
    if (!rows) continue;
    cnFiles.push(file);
    cnRows += rows.length;
    for (const row of rows) cnItems.push(fromCn(row));
  }

  let rejectedSkus = [];
  let chinaItems = [];
  let statsTitles = 0;
  try {
    if (!fs.existsSync(REJECTED_FILE)) throw new Error("arquivo não encontrado");
    rejectedSkus = readRejected(REJECTED_FILE);
    if (!fs.existsSync(CHINA_FILE)) throw new Error("arquivo não encontrado");
    const chinaRows = readChinaCsv(fs.readFileSync(CHINA_FILE, "utf8"));
    statsTitles = chinaRows.filter((row) => /^aliexpress\s+/i.test(row.title.trim())).length;
    chinaItems = chinaRows.map(fromChina);
  } catch (error) {
    console.error(`ERRO: lista de reprovados ou CSV da China inválidos (${REJECTED_FILE}, ${CHINA_FILE}): ${error.message}`);
    process.exit(1);
  }

  const baseItems = [...mainItems, ...storeItems];
  const { products, stats } = buildCatalog({ baseItems, cnItems, chinaItems, rejectedSkus, overrides: overrides.itens, imageOverrides: loadImageOverrides(), categoryOverrides: loadJsonFile(CATEGORY_OVERRIDES_FILE) });
  console.log(`categorias corrigidas (regra + Groq): ${stats.content.recategorized} em ${Object.keys(loadJsonFile(CATEGORY_OVERRIDES_FILE)).length} registrados`);
  console.log(`imagens saneadas (sobreposição promocional do Merchant): ${products.filter((p) => p.details.feedImages).length} capas trocadas ou recortadas`);
  const candidates = baseItems.length + cnItems.length + chinaItems.length;

  const sourceVideos = new Map(mainItems.filter((p) => isHttpUrl(p.video)).map((p) => [p.itemId, p.video]));
  const missingVideos = products.filter((p) => sourceVideos.has(p.itemId) && !p.video_url);
  console.log(`cobertura de vídeo: ${sourceVideos.size} itens com vídeo na fonte | ${products.filter((p) => p.video_url).length} importados com video_url (${stats.videosRecovered} herdado de duplicata) | perdidos=${missingVideos.length}`);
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
    images: p.images.slice(0, 1),
    image_count: p.images.length,
    ...(variantGroups(p.variants) && { variant_groups: variantGroups(p.variants) }),
    ...(p.needsChoice && { needs_choice: true }),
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
  fs.mkdirSync(path.dirname(FACTS_FILE), { recursive: true });
  fs.writeFileSync(FACTS_FILE, JSON.stringify(active.map((p) => ({ ...p.facts, fatos: p.factsHash, fatosLegacy: legacyFacts(p, p.facts).map(factsHash), atual: { titulo: p.title, descricao: p.description } }))));
  const shards = writeShards(active);
  const catalogJson = JSON.stringify(catalog);
  fs.writeFileSync(path.join(DATA_DIR, "catalog.json"), catalogJson);
  fs.writeFileSync(path.join(DATA_DIR, "categories.json"), JSON.stringify(categories, null, 2) + "\n");

  const lines = [];
  for (const p of products) {
    lines.push(
      `INSERT INTO products (${PRODUCT_COLUMNS.join(", ")}) VALUES (` +
        `${p.id}, ${sqlStr(p.sku)}, ${sqlStr(p.itemId)}, ${sqlStr(p.slug)}, ${sqlStr(p.title)}, ${sqlStr(p.description)}, ${sqlStr(p.category)}, ${sqlStr(p.origin_badge)}, ${sqlStr(p.delivery_days)}, ${sqlStr(p.supplierName)}, ${sqlStr(p.supplierUrl)}, ${p.cost_brl.toFixed(2)}, ${p.price_brl.toFixed(2)}, ${p.pix_price_brl.toFixed(2)}, ${sqlStr(p.images_json)}, ${p.active}, ${p.merchant_eligible}, ${p.unit_cost_brl.toFixed(2)}, ${p.shipping_cost_brl.toFixed(2)}, ${p.import_tax_brl.toFixed(2)}, ${p.total_landed_cost_brl.toFixed(2)}, ${p.orders_count}, ${p.product_rating.toFixed(2)}, ${p.supplier_rating.toFixed(2)}, ${p.free_shipping_verified}, ${sqlStr(p.variant_sku)}, ${syncValues(p)});`,
    );
  }
  fs.writeFileSync(SEED_FILE, lines.join("\n") + "\n");
  fs.writeFileSync(SYNC_FILE, products.map((p) => `UPDATE products SET ${syncAssignments(p)}, updated_at = datetime('now') WHERE id = ${p.id} AND sku = ${sqlStr(p.sku)};`).join("\n") + "\n");
  if (process.env.CATALOG_PRICE_AUDIT) {
    fs.writeFileSync(path.resolve(process.env.CATALOG_PRICE_AUDIT), JSON.stringify(products.map((p) => ({ sku: p.sku, origin: p.origin_badge, cost: p.cost_brl, unit: p.unit_cost_brl, tax: p.import_tax_brl, band: priceBand(p.origin_badge, p.cost_brl).index, multiplier: p.multiplier, price: p.price_brl }))));
  }

  const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
  const count = (fn) => products.filter(fn).length;
  const { cn, china, rejectedDropped, content } = stats;
  console.log(`fontes: main=${mainItems.length} lojas=${storeRows} cn=${cnRows}${cnFiles.length ? ` (${cnFiles.join(", ")})` : " (nenhum arquivo opcional encontrado)"} china=${china.total} (${path.basename(CHINA_FILE)}) | candidatos=${candidates}`);
  const rejectedMissing = rejectedDropped.listed - rejectedDropped.base - rejectedDropped.cn - rejectedDropped.china;
  console.log(`reprovados: ${rejectedDropped.listed} SKUs na lista | removidos base=${rejectedDropped.base} cn=${rejectedDropped.cn} china=${rejectedDropped.china} | fora do catálogo=${rejectedMissing}`);
  if (rejectedMissing) {
    console.error("ERRO: há SKU reprovado que não entrou no catálogo depois da deduplicação; confira a lista antes de publicar.");
    process.exit(1);
  }
  console.log(
    `china: importados=${china.imported} | item id já na base=${china.duplicated} | preço recalculado=${china.repriced} | custo total acima de R$ 250,00 (faixas de 2x e 1,8x)=${china.highCost} | no piso ${MIN_PRICE.toFixed(2)}=${china.floor} | título sem o prefixo AliExpress=${statsTitles}${Object.keys(china.rejected).length ? ` | recusados: ${Object.entries(china.rejected).sort((a, b) => b[1] - a[1]).map(([reason, total]) => `${reason}=${total}`).join("; ")}` : ""}`,
  );
  console.log(`total único: ${products.length} (descartados sem sku/id=${stats.droppedInvalid}, título duplicado=${stats.droppedByTitle}, sem custo/título=${stats.droppedUnpriceable})`);
  console.log(`deduplicação por título: ${stats.titleCollisions} grupos, fonte principal mantida em ${stats.collisionsKeptMain} | vídeo: ${active.filter((p) => p.video_url).length} ativos com video_url`);
  console.log(`origem: BR=${count((p) => p.origin_badge === "BR")} CN=${count((p) => p.origin_badge === "CN")} (lojas brutas com país inferido BR=${storeInferredBR})`);
  console.log(`base CN (Selo Vermelho): aprovados=${cn.approved} recusados=${cn.total - cn.approved}${cn.approved ? ` | custo landed R$ ${cn.landedMin.toFixed(2)} a R$ ${cn.landedMax.toFixed(2)}` : ""}${Object.keys(cn.rejected).length ? ` | recusados por motivo: ${Object.entries(cn.rejected).sort((a, b) => b[1] - a[1]).map(([reason, total]) => `${reason}=${total}`).join("; ")}` : ""}`);
  console.log(`custo decomposto: base própria import_tax_brl=0 e total_landed_cost_brl=cost_brl em ${count((p) => p.source !== "cn" && p.import_tax_brl === 0 && p.total_landed_cost_brl === p.cost_brl)}/${count((p) => p.source !== "cn")} itens`);
  console.log(`quarentena ANVISA/Anatel/BPP: ${count((p) => p.quarantine)} (active=0 e merchant_eligible=0)`);
  console.log(`quarentena por SKU/item/título (leitor de Blu-ray externo): ${count((p) => itemQuarantined(p.sku, p.itemId, p.title))}`);
  console.log(`merchant_eligible: 1=${count((p) => p.merchant_eligible === 1)} 0=${count((p) => p.merchant_eligible === 0)}`);
  console.log(`blindagem feed (active=1, merchant_eligible=0): ${count((p) => p.feedExclusion && p.active === 1)} itens | ${FEED_EXCLUDE.map(([label]) => `${label}=${count((p) => p.feedExclusion === label && p.active === 1)}`).join("; ")}`);
  console.log(`active: 1=${active.length} 0=${count((p) => p.active === 0)}`);
  console.log(`preço mínimo aplicado (piso 79.90): ${count((p) => round2(p.cost_brl * p.multiplier) < MIN_PRICE)}`);
  if (china.imported) {
    const spread = (values) => {
      const sorted = [...values].sort((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      return `mín ${sorted[0].toFixed(2)} | mediana ${((sorted[middle - 1] + sorted[middle]) / 2).toFixed(2)} | máx ${sorted[sorted.length - 1].toFixed(2)}`;
    };
    console.log(`preço da China antes (price_brl do CSV): ${spread(china.listed)}`);
    const aboveFloor = china.current.filter((price) => price !== MIN_PRICE);
    console.log(`preço da China depois (3x até custo total de R$ 250,00; 2x até R$ 350,00; 1,8x acima; frete e imposto em 1x; final ,90; piso ${MIN_PRICE.toFixed(2)}): faixas=${JSON.stringify(china.bands)} | ${spread(china.current)} | acima do piso terminando em ,90=${aboveFloor.filter((price) => Math.round(price * 100) % 100 === 90).length}/${aboveFloor.length}`);
  }
  console.log(`imagens: 0=${count((p) => !p.images.length)} 1=${count((p) => p.images.length === 1)} 2-4=${count((p) => p.images.length >= 2 && p.images.length <= 4)} >4=${count((p) => p.images.length > 4)}`);
  console.log(`categorias: ${categories.length} | top5: ${categories.slice(0, 5).map((c) => `${c.name} (${c.count})`).join("; ")}`);
  console.log(`conteúdo: títulos normalizados=${active.length} | renomeados por título repetido=${content.renamed} | descrição por IA=${content.ai} recusada pela validação=${content.rejected} | descrição pela regra determinística=${content.fallback}`);
  console.log(`observação obrigatória (cor ou modelo) em ${content.choice} produtos sem seletor | variações reais: ${count((p) => p.variants)} produtos com variantes (com combinações sku=${count((p) => p.variants?.options.length)}) | rótulo corrigido=${stats.variants.renamed} valores deduplicados=${stats.variants.deduped} opções fundidas=${stats.variants.merged} sem variação real removidas=${stats.variants.dropped} kit por quantidade com preço próprio=${stats.variants.packPriced} opção com custo próprio=${stats.variants.costPriced} | marca real=${count((p) => p.brand)} | gtin=${count((p) => p.gtin)} mpn=${count((p) => p.mpn)}`);
  console.log(`arquivos: catalog.json=${kb(Buffer.byteLength(catalogJson))} (${catalog.length} itens ativos, só a capa: ${Math.round(Buffer.byteLength(catalogJson) / catalog.length)} bytes por produto, teto de ${kb(MAX_CATALOG_BYTES)} comporta cerca de ${Math.floor((MAX_CATALOG_BYTES * 0.9) / (Buffer.byteLength(catalogJson) / catalog.length))} produtos) | categories.json=${kb(fs.statSync(path.join(DATA_DIR, "categories.json")).size)} | seed_products.sql=${kb(fs.statSync(SEED_FILE).size)} | sync_products.sql=${kb(fs.statSync(SYNC_FILE).size)} | content_facts.json=${kb(fs.statSync(FACTS_FILE).size)}`);

  const allLines = active.flatMap((p) => [...p.details.intro, ...p.details.sections.flatMap((s) => [s.heading, ...s.items])]);
  const leftovers = allLines.filter((l) => MARKETPLACE.test(l) || DEADLINE.test(l)).length;
  const shardCounts = active.reduce((sizes, p) => ((sizes[shardOf(p.slug)] += 1), sizes), new Array(SHARD_COUNT).fill(0));
  console.log(`detalhes: ${active.length} produtos em ${SHARD_COUNT} shards=${kb(shards.total)} (maior=${kb(shards.largest)}, produtos por shard=${Math.min(...shardCounts)} a ${Math.max(...shardCounts)}) | descrição: fonte=${count((p) => p.active === 1 && p.detailsSource === "fonte")} genérica=${count((p) => p.active === 1 && p.detailsSource === "genérica")} | linhas=${allLines.length} seções=${active.reduce((n, p) => n + p.details.sections.length, 0)} marca=${count((p) => p.active === 1 && p.details.brand)} | menções restantes a marketplace/prazo=${leftovers}`);
  if (leftovers) {
    console.error("ERRO: descrição limpa ainda contém menção a marketplace ou prazo.");
    process.exit(1);
  }

  if (Buffer.byteLength(catalogJson) >= MAX_CATALOG_BYTES) {
    console.error(`ERRO: catalog.json >= ${kb(MAX_CATALOG_BYTES)} — dividir/paginar antes de commitar.`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
