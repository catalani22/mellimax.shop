import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SHARD_COUNT, shardFile } from "../src/lib/shards.js";

export const ALTO = "ALTO";
export const MEDIO = "MEDIO";
export const MIN_PRICE_BRL = 79.9;
export const TOP_DEFAULT = 15;

export const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const USAGE = "Uso: npm run catalog:audit -- [--out=/tmp/catalog-audit.json] [--top=15] [--ajuda]";

export const CODES = {
  KIT_QTD_DIVERGENTE: { severity: ALTO, score: 100, label: "kit com quantidade diferente na variação do fornecedor" },
  KIT_QTD_AMBIGUA: { severity: ALTO, score: 96, label: "título do kit cita mais de uma quantidade" },
  QTD_MULTIPLA: { severity: ALTO, score: 95, label: "título oferece várias quantidades pelo mesmo preço" },
  COR_ALEATORIA: { severity: ALTO, score: 92, label: "cor ou modelo aleatório" },
  MULTI_VARIACAO: { severity: ALTO, score: 88, label: "título cita vários tamanhos ou modelos sem dizer qual o preço cobre" },
  CAPA_KIT_DIFERENTE: { severity: ALTO, score: 86, label: "mesma capa de outro kit com quantidade diferente" },
  CONCORRENTE: { severity: ALTO, score: 80, label: "título cita marketplace concorrente" },
  PROMO: { severity: ALTO, score: 78, label: "termo promocional no título" },
  SEM_IMAGEM: { severity: ALTO, score: 78, label: "produto sem imagem" },
  FEED_FORA: { severity: ALTO, score: 76, label: "produto elegível fora do merchant-feed.xml" },
  FEED_SEM_CATEGORIA: { severity: ALTO, score: 76, label: "item do feed sem google_product_category" },
  FEED_ORFAO: { severity: ALTO, score: 76, label: "item do feed sem produto ativo correspondente" },
  FEED_PRECO: { severity: ALTO, score: 76, label: "preço do feed diferente do catálogo ou abaixo do piso" },
  CAPA_DUPLICADA: { severity: ALTO, score: 70, label: "mesma capa de outro produto" },
  ANUNCIO_DUPLICADO: { severity: MEDIO, score: 35, label: "mesma capa e título quase igual de outro produto com o mesmo preço" },
  TITULO_DUPLICADO: { severity: MEDIO, score: 35, label: "título igual ao de outro produto" },
  KIT_SEM_ESPECIFICACAO: { severity: MEDIO, score: 30, label: "kit sem a quantidade confirmada na descrição" },
  KIT_CONFERIR: { severity: MEDIO, score: 30, label: "quantidade no texto da descrição difere do título" },
  MULTI_CORES: { severity: MEDIO, score: 30, label: "título cita várias cores sem dizer qual a cor vendida" },
  MULTI_VARIACAO_FIXA: { severity: MEDIO, score: 30, label: "título cita vários tamanhos ou modelos e a variação do fornecedor fixa um só" },
  FAIXA_MEDIDA: { severity: MEDIO, score: 25, label: "faixa de medida no título" },
  ITENS_VARIADOS: { severity: MEDIO, score: 20, label: "itens ou cores variadas" },
  TITULO_LONGO: { severity: MEDIO, score: 20, label: "título com mais de 150 caracteres" },
  TITULO_CURTO: { severity: MEDIO, score: 20, label: "título com menos de 15 caracteres" },
  TITULO_CAPS: { severity: MEDIO, score: 20, label: "título em maiúsculas" },
  FEED_EXCLUIDO: { severity: MEDIO, score: 15, label: "produto publicado no feed mesmo com risco de política do Google (merchant_eligible = 0 no import)" },
};

const COUNT_UNIT = "pares?|pairs?|pecas?|pcs?|uni(?:dade)?s?|units?|cts?";
const COUNT_UNIT_RE = new RegExp(`^(?:${COUNT_UNIT})$`);
const PAIR_UNITS = new Set(["par", "pares", "pair", "pairs"]);
const POWER_UNITS = new Set(["v", "w"]);
const QUANTITY_KEYS = new Set(["quantidade", "qtd", "numero de pecas", "numero de itens", "lote", "especificacao", "unidade de medida", "variacao"]);
const KITISH_RE = /(^|[^a-z])(kit|pacote|conjunto|pack|fardo|lote|estojo|jogo|com|c\/)(?![a-z])/;
const SIZE_KEYS = new Set(["tamanho", "size", "capacidade", "medida", "voltagem", "potencia", "wattage", "modelo", "marca", "tipo", "genero", "material"]);
const VARIATION_KEYS = [
  "numero de pecas",
  "numero de itens",
  "quantidade de itens",
  "nome da cor",
  "nome do modelo",
  "unidade de medida",
  "emitting color",
  "color name",
  "cor do produto",
  "ships from",
  "ship from",
  "envia de",
  "envio de",
  "especificacao",
  "quantidade",
  "tamanho",
  "capacidade",
  "voltagem",
  "material",
  "formato",
  "modelo",
  "color",
  "cor",
  "size",
  "estilo",
  "style",
  "tipo",
  "medida",
  "genero",
  "potencia",
  "wattage",
  "versao",
  "lote",
  "marca",
  "qtd",
];
const QTY_RE = new RegExp(`(^|[^a-z0-9])(\\d{1,4})\\s*(${COUNT_UNIT})(?![a-z])`, "g");
const LONE_RE = /(^|[\s:(])(\d{1,4})(?=$|[\s,.)])/g;
const AMBIG_RE = new RegExp(`(^|[^a-z0-9])(\\d{1,4})\\s+(\\d{1,4})(?:\\s+(\\d{1,4}))?\\s*(?:${COUNT_UNIT})(?![a-z])`);
const KIT_WORD_RE = /(^|[^a-z])(kit|conjunto|pacote|combo|lote|fardo|jogo|set)(?![a-z])/;
const KIT_COUNT_RE = /(^|[^a-z])(kit|conjunto|pacote|combo|lote|fardo|jogo|set)\s+(?:com\s+|de\s+)?(\d{1,4})(?![a-z0-9.])(?!\s*(?:em\s+1\b|pares?\b|pairs?\b|pecas?\b|pcs?\b|uni(?:dade)?s?\b|units?\b|cts?\b|pontos?\b|cm\b|mm\b|ml\b|kg\b|g\b|m\b|l\b|w\b|v\b|metros?\b|litros?\b|polegadas?\b|pol\b|dpi\b|mah\b|volts?\b|bits?\b|camadas?\b|estagios?\b|velocidades?\b|funcoes\b))/g;
const COUNT_NOUN_RE = /(^|[^a-z0-9])(\d{1,4})\s*(itens|utensilios?|acessorios|avos|talheres)(?![a-z])/g;
const SLASH_RE = new RegExp(`(^|[^a-z0-9.])(\\d{1,4}(?:\\s*/\\s*\\d{1,4})+)\\s*(${COUNT_UNIT}|cm|mm|ml|l|metros?|m|polegadas?|pol|medidas?|tamanhos?|num(?:eracao)?)(?![a-z])`);
const MEASURES_RE = /(^|[^a-z0-9.])(\d{1,4})(?:\s+(\d{1,4})){2,4}\s*(kg|g|cm|mm|ml|l|metros?|m|polegadas?|pol|w|v)(?![a-z])/;
const RANGE_RE = /(^|[^a-z0-9.])(\d{1,4})\s*(?:-|~|a\s+)\s*(\d{1,4})\s*(pares?|pecas?|pcs?|unidades?|units?|un|cts?|cm|mm|m|ml|l|metros?|polegadas?|pol|medidas?|tamanhos?|num(?:eracao)?|w|v)(?![a-z])/;
const RANDOM_RE = /(^|[^a-z])(aleatori[oa]s?|random|surpresa)(?![a-z])/;
const VARIED_RE = /(^|[^a-z])(variad[oa]s?|sortid[oa]s?|assorted)(?![a-z])/;
const MULTI_RE = /(^|[^a-z0-9])(2|3|4|5|6|dois|tres|quatro|cinco|seis)\s+(tamanhos|medidas|cores|modelos|opcoes|variacoes|estilos|formatos)(?![a-z])/;
const LIGHT_RE = /(^|[^a-z])(led|luz|lampada?|luminaria|rgb|ajuste|iluminacao|farois?)(?![a-z])/;
const BATTERY_RE = /\b(cr|lr|ag|sr|pr|er|lir|li|d|n|aa|aaa|c|gp|a76|a23|a27)\s*$/;
const VARIATION_LINE_RE = /^(?:versao\s*\/\s*)?variacao(?:\s*\/\s*modelo|\s+modelo)?\s*:(.*)$/;
const VARIATION_KEY_RE = new RegExp(`(^|\\s)(${VARIATION_KEYS.join("|")})\\s*:`, "g");
const CONCURRENT_RE = /(^|[^a-z])(aliexpress|shopee|mercado livre|mercadolivre|amazon|alibaba|temu|shein|magalu|magazine luiza|americanas|submarino|casas bahia|olx)(?![a-z])/;
const PROMO_RE = /(^|[^a-z])(frete gratis|envio gratis|gratis|promocao|promo|oferta|desconto|100%|imperdivel|barato|super preco|melhor preco|preco imbativel|liquidagem|liquidacao|clearance|sale|free shipping|brinde)(?![a-z])/;
const MATERIAL_100_RE = /100%\s*(algodao|poliester|silicone|inox|aco|couro|la|lino|microfibra|nylon|lycra|elastano|ceramica|vidro|metal|plastico|borracha|neoprene|poliamida|viscose|seda|cetim|madeira|bambu|titania|titanio|aluminio|cobre)(?![a-z])/;
const STOPWORDS = new Set(["com", "para", "dos", "das", "que", "sem", "the", "and", "for", "with", "pack", "kit", "conjunto", "pacote", "peca", "pecas", "unidade", "unidades", "pcs", "pc", "par", "pares"]);

export const fold = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const unique = (values) => [...new Set(values)];
const stem = (word) => word.replace(/(es|s)$/, (end) => (word.length - end.length >= 3 ? "" : end));
const wordSet = (value) => new Set(fold(value).split(/[^a-z0-9]+/).filter((word) => word.length > 2).map(stem).filter((word) => !STOPWORDS.has(word)));
const modelTokens = (value) => new Set(fold(value).split(/[^a-z0-9]+/).filter((word) => /^(?=.*[a-z])(?=.*\d)[a-z0-9]{3,12}$/.test(word)));

export function descriptionOf(entry) {
  return [...(entry?.intro ?? []), ...(entry?.sections ?? []).flatMap((section) => [section.heading, ...(section.items ?? [])])].filter(Boolean).join("\n");
}

export function quantitiesIn(text) {
  const out = [];
  for (const match of fold(text).matchAll(QTY_RE)) out.push(Number(match[2]) * (PAIR_UNITS.has(match[3]) ? 2 : 1));
  return out;
}

const FOLLOWED_BY_COUNT_RE = new RegExp(`^\\s*(?:${COUNT_UNIT})(?![a-z])`);
const loneNumbers = (text) => {
  const value = String(text ?? "");
  const out = [];
  for (const match of value.matchAll(LONE_RE)) {
    if (!FOLLOWED_BY_COUNT_RE.test(value.slice(match.index + match[0].length))) out.push(Number(match[2]));
  }
  return out;
};

export function variationOf(description) {
  const attrs = {};
  let found = false;
  for (const raw of fold(description).split("\n")) {
    const head = VARIATION_LINE_RE.exec(raw.trim());
    if (!head) continue;
    found = true;
    const rest = head[1].trim().replace(/\.+$/, "");
    const marks = [...rest.matchAll(VARIATION_KEY_RE)].map((match) => ({ key: match[2].trim(), start: match.index + match[1].length, end: match.index + match[0].length }));
    marks.forEach((mark, index) => {
      const value = rest.slice(mark.end, marks[index + 1]?.start ?? rest.length).trim();
      if (value && !attrs[mark.key]) attrs[mark.key] = value;
    });
    if (!marks.length && rest && !attrs.variacao) attrs.variacao = rest;
  }
  return found ? attrs : null;
}

export function variationQuantities(attrs) {
  const out = [];
  for (const [key, value] of Object.entries(attrs ?? {})) {
    out.push(...quantitiesIn(value));
    if (SIZE_KEYS.has(key)) continue;
    if (QUANTITY_KEYS.has(key) || KITISH_RE.test(value)) out.push(...loneNumbers(value));
  }
  return unique(out);
}

const stripEcho = (text, title) =>
  !title
    ? fold(text)
    : fold(text)
    .split("\n")
    .filter((line) => {
      const line_ = line.trim();
      return line_ && !(line_.includes(title) || title.includes(line_));
    })
    .join("\n");

const unitName = (unit, value) => (PAIR_UNITS.has(unit) ? "par(es)" : /^p/.test(unit) ? "peça(s)" : /^c/.test(unit) ? "conjunto(s)" : "unidade(s)");

export function variationAlerts(product, description) {
  const title = fold(product.title);
  const body = stripEcho(description, title);
  const attrs = variationOf(description);
  const variationNumbers = variationQuantities(attrs);
  const bodyQty = unique(quantitiesIn(body));
  const numbers = unique([...quantitiesIn(title), ...[...title.matchAll(KIT_COUNT_RE), ...title.matchAll(COUNT_NOUN_RE)].map((match) => Number(match[3] ?? match[2]))]);
  const alerts = [];
  const sizeNote = Object.entries(attrs ?? {})
    .filter(([key]) => /^(tamanho|size|capacidade|medida)$/.test(key))
    .map(([key, value]) => `; a variação do fornecedor indica ${key}: ${value}`)
    .join("");

  const ambig = AMBIG_RE.exec(title);
  if (ambig && !BATTERY_RE.test(title.slice(0, ambig.index + ambig[1].length))) {
    const cited = [ambig[2], ambig[3], ambig[4]].filter(Boolean).map(Number);
    const pinned = variationNumbers.filter((value) => cited.includes(value));
    alerts.push(["KIT_QTD_AMBIGUA", `título cita ${cited.join(", ")} ${unitName(ambig[5])}${pinned.length ? `; a variação do fornecedor indica ${pinned.join(", ")}` : ""}`]);
  }

  const range = RANGE_RE.exec(title);
  let quantityFlagged = Boolean(ambig);
  if (range) {
    if (COUNT_UNIT_RE.test(range[4])) {
      quantityFlagged = true;
      alerts.push(["QTD_MULTIPLA", `de ${range[2]} a ${range[3]} ${range[4]}`]);
    }
    else if (!POWER_UNITS.has(range[4])) alerts.push(["FAIXA_MEDIDA", `de ${range[2]} a ${range[3]} ${range[4]}${sizeNote}`]);
  }
  const slash = !range && SLASH_RE.exec(title);
  const listed = slash ? [...slash[2].matchAll(/\d{1,4}/g)].map((match) => Number(match[0])) : [];
  if (slash && (COUNT_UNIT_RE.test(slash[3]) || listed.length >= 3)) {
    if (COUNT_UNIT_RE.test(slash[3])) {
      quantityFlagged = true;
      alerts.push(["QTD_MULTIPLA", `título cita ${listed.join("/")} ${slash[3]}`]);
    }
    else alerts.push(["FAIXA_MEDIDA", `título cita ${listed.join("/")} ${slash[3]}${sizeNote}`]);
  }
  const measures = !range && !slash && MEASURES_RE.exec(title.replace(/(^|[^a-z0-9])\d\s+em\s+1(?![a-z0-9])/g, "$1"));
  if (measures && !POWER_UNITS.has(measures[4])) alerts.push(["FAIXA_MEDIDA", `${[...measures[0].matchAll(/\d{1,4}/g)].map((match) => match[0]).join(", ")} ${measures[4]}${sizeNote}`]);

  const random = RANDOM_RE.exec(title);
  const varied = VARIED_RE.exec(title);
  if (random) alerts.push(["COR_ALEATORIA", `"${random[2]}"`]);
  else if (varied) alerts.push(["ITENS_VARIADOS", `"${varied[2]}"`]);

  const multi = MULTI_RE.exec(title);
  if (multi && !LIGHT_RE.test(title)) {
    const describe = (keys) =>
      Object.entries(attrs ?? {})
        .filter(([key]) => keys.test(key))
        .map(([key, value]) => `${key}: ${value}`)
        .join(", ");
    const cited = `título cita ${multi[2]} ${multi[3]}`;
    if (multi[3] === "cores") {
      const color = describe(/^(cor|color|color name|nome da cor|cor do produto)$/);
      alerts.push(["MULTI_CORES", color ? `${cited}; a variação do fornecedor indica ${color}` : cited]);
    } else {
      const pinned = describe(/^(tamanho|size|modelo|estilo|style|nome do modelo|versao)$/);
      alerts.push([pinned ? "MULTI_VARIACAO_FIXA" : "MULTI_VARIACAO", pinned ? `${cited}; a variação do fornecedor fixa ${pinned}` : cited]);
    }
  }

  const confirmed = numbers.every((value) => variationNumbers.includes(value) || bodyQty.includes(value));
  if (numbers.length && !quantityFlagged && !confirmed) {
    if (variationNumbers.length) alerts.push(["KIT_QTD_DIVERGENTE", `título: ${numbers.join(", ")} · variação do fornecedor: ${Object.entries(attrs).map(([key, value]) => `${key}: ${value}`).join(", ")}`]);
    else if (bodyQty.length) alerts.push(["KIT_CONFERIR", `título: ${numbers.join(", ")} · texto da descrição: ${bodyQty.join(", ")}`]);
    else alerts.push(["KIT_SEM_ESPECIFICACAO", `título: ${numbers.join(", ")} · a descrição não confirma a quantidade`]);
  } else if (!numbers.length && KIT_WORD_RE.test(title) && !variationNumbers.length && !bodyQty.length) {
    alerts.push(["KIT_SEM_ESPECIFICACAO", "kit sem quantidade no título e sem quantas peças acompanham na descrição"]);
  }
  return alerts;
}

export function complianceAlerts(product) {
  const title = String(product.title ?? "");
  const folded = fold(title);
  const alerts = [];
  const competitor = CONCURRENT_RE.exec(folded);
  if (competitor) alerts.push(["CONCORRENTE", `cita "${competitor[2]}"`]);
  const promo = PROMO_RE.exec(folded);
  if (promo && !(promo[2] === "100%" && MATERIAL_100_RE.test(folded))) alerts.push(["PROMO", `"${promo[2]}"`]);
  const length = [...title].length;
  if (length < 15) alerts.push(["TITULO_CURTO", `${length} caracteres`]);
  if (length > 150) alerts.push(["TITULO_LONGO", `${length} caracteres`]);
  const letters = title.match(/\p{L}/gu) ?? [];
  const upper = title.match(/\p{Lu}/gu) ?? [];
  if (letters.length >= 10 && upper.length / letters.length >= 0.7) alerts.push(["TITULO_CAPS", `${Math.round((upper.length / letters.length) * 100)}% das letras em maiúsculas`]);
  if (!(product.images ?? []).length) alerts.push(["SEM_IMAGEM", "sem nenhuma imagem no catálogo"]);
  return alerts;
}

const similarity = (a, b) => {
  const left = wordSet(a);
  const right = wordSet(b);
  if (!left.size || !right.size) return 0;
  let common = 0;
  for (const word of left) if (right.has(word)) common++;
  return common / (left.size + right.size - common);
};

const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value).replace(/\u00a0/g, " ");
const priceRatio = (prices) => (Math.min(...prices) > 0 ? Math.max(...prices) / Math.min(...prices) : 1);
const kitNumbersOf = (product) => unique([...quantitiesIn(fold(product.title)), ...[...fold(product.title).matchAll(KIT_COUNT_RE)].map((match) => Number(match[3]))]);

export function coverAlerts(product, others) {
  if (!others.length) return [];
  const prices = [product, ...others].map((item) => Number(item.price_brl));
  const ratio = priceRatio(prices);
  const twin = others.find((other) => {
    if (ratio > 1.05) return false;
    const alike = similarity(product.title, other.title);
    const mine = modelTokens(product.title);
    return alike >= 0.75 || (alike >= 0.3 && [...modelTokens(other.title)].some((token) => mine.has(token)));
  });
  if (twin) return [{ code: "ANUNCIO_DUPLICADO", detail: `"${twin.title}" (${twin.sku}, ${money(Number(twin.price_brl))})`, score: CODES.ANUNCIO_DUPLICADO.score }];
  const mine = kitNumbersOf(product);
  const kitTwin = others.find((other) => {
    const numbers = kitNumbersOf(other);
    return mine.length > 0 && numbers.length > 0 && numbers.some((value) => !mine.includes(value));
  });
  const names = others.map((other) => `"${other.title}" (${money(Number(other.price_brl))})`).join(", ");
  if (kitTwin) return [{ code: "CAPA_KIT_DIFERENTE", detail: `mesma capa para "${kitTwin.title}", que anuncia quantidade diferente`, score: CODES.CAPA_KIT_DIFERENTE.score }];
  return [{ code: "CAPA_DUPLICADA", detail: `capa também usada em ${names}${ratio >= 1.5 ? ` · preços de ${money(Math.min(...prices))} a ${money(Math.max(...prices))}` : ""}`, score: CODES.CAPA_DUPLICADA.score + Math.min(28, Math.round((ratio - 1) * 10)) }];
}

export function parseFeed(xml) {
  const tag = (block, name) => {
    const match = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(block);
    return match ? match[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim() : "";
  };
  return String(xml ?? "")
    .split("<item>")
    .slice(1)
    .map((chunk) => {
      const block = chunk.split("</item>")[0];
      return {
        id: tag(block, "g:id"),
        title: tag(block, "g:title"),
        description: tag(block, "g:description"),
        link: tag(block, "g:link"),
        image: tag(block, "g:image_link"),
        price: Number.parseFloat(tag(block, "g:price")) || 0,
        availability: tag(block, "g:availability"),
        category: tag(block, "g:google_product_category"),
      };
    });
}

export const feedEligible = (product) => product.active === 1 && (product.images ?? []).length > 0;

export function auditCatalog({ catalog, details = {}, feedXml = "", now = new Date() }) {
  const alerts = [];
  const active = catalog.filter((product) => product.active === 1);
  const push = (code, product, detail = "", score) => {
    const def = CODES[code];
    alerts.push({
      severity: def.severity,
      code,
      score: score ?? def.score,
      productId: product.id,
      slug: product.slug,
      sku: product.sku,
      priceBrl: Number(product.price_brl),
      origin: product.origin_badge ?? "",
      title: product.title,
      reason: detail ? `${def.label}: ${detail}` : def.label,
    });
  };

  const byCover = new Map();
  const byTitle = new Map();
  for (const product of active) {
    const cover = (product.images ?? [])[0];
    if (cover) byCover.set(cover, [...(byCover.get(cover) ?? []), product]);
    const title = fold(product.title).replace(/\s+/g, " ").trim();
    if (title) byTitle.set(title, [...(byTitle.get(title) ?? []), product]);
    const description = descriptionOf(details[product.slug]);
    for (const [code, detail] of variationAlerts(product, description)) push(code, product, detail);
    for (const [code, detail] of complianceAlerts(product)) push(code, product, detail);
  }
  for (const products of byCover.values()) {
    if (products.length < 2) continue;
    for (const product of products) for (const alert of coverAlerts(product, products.filter((other) => other !== product))) push(alert.code, product, alert.detail, alert.score);
  }
  for (const products of byTitle.values()) {
    if (products.length < 2) continue;
    for (const product of products) push("TITULO_DUPLICADO", product, `título repetido em ${products.filter((other) => other !== product).map((other) => other.sku).join(", ")}`);
  }

  const feed = parseFeed(feedXml);
  const feedBySku = new Map(feed.map((item) => [item.id, item]));
  const activeBySku = new Map(active.map((product) => [product.sku, product]));
  for (const product of active) {
    const item = feedBySku.get(product.sku);
    if (feedEligible(product) && !item) push("FEED_FORA", product, "elegível mas ausente do merchant-feed.xml");
    if (!product.merchant_eligible) push("FEED_EXCLUIDO", product, "publicado no feed mesmo com merchant_eligible = 0 no import (a loja decide; desaprovação do Google é por item)");
  }
  for (const item of feed) {
    if (feedBySku.get(item.id) !== item) continue;
    const product = activeBySku.get(item.id);
    if (!product) {
      alerts.push({ severity: ALTO, code: "FEED_ORFAO", score: CODES.FEED_ORFAO.score, productId: null, slug: item.link.split("/").filter(Boolean).pop() || "", sku: item.id, priceBrl: item.price, origin: "", title: item.title, reason: `${CODES.FEED_ORFAO.label}: ${item.id}` });
      continue;
    }
    if (!item.category) push("FEED_SEM_CATEGORIA", product, "item do feed sem <g:google_product_category>");
    if (Math.abs(item.price - Number(product.price_brl)) > 0.005) push("FEED_PRECO", product, `feed ${money(item.price)} · catálogo ${money(Number(product.price_brl))}`);
    else if (item.price < MIN_PRICE_BRL) push("FEED_PRECO", product, `${money(item.price)} abaixo do piso de ${money(MIN_PRICE_BRL)}`);
  }

  const rank = { [ALTO]: 0, [MEDIO]: 1 };
  alerts.sort((a, b) => rank[a.severity] - rank[b.severity] || b.score - a.score || b.priceBrl - a.priceBrl || String(a.slug).localeCompare(String(b.slug)));

  const high = alerts.filter((alert) => alert.severity === ALTO);
  const medium = alerts.filter((alert) => alert.severity === MEDIO);
  const count = (code) => alerts.filter((alert) => alert.code === code).length;
  return {
    generatedAt: now.toISOString(),
    sources: { catalog: catalog.length, active: active.length, inactive: catalog.length - active.length, shards: SHARD_COUNT, feedItems: feed.length, eligible: active.filter(feedEligible).length },
    summary: {
      analyzed: active.length,
      productsWithHigh: new Set(high.map((alert) => alert.sku)).size,
      productsWithMedium: new Set(medium.map((alert) => alert.sku)).size,
      alertsHigh: high.length,
      alertsMedium: medium.length,
      byCode: Object.keys(CODES).filter((code) => count(code)).map((code) => ({ code, severity: CODES[code].severity, label: CODES[code].label, count: count(code) })),
    },
    feed: {
      items: feed.length,
      withCategory: feed.filter((item) => item.category).length,
      descriptionPromo: feed.filter((item) => PROMO_RE.test(fold(item.description))).length,
      descriptionCompetitor: feed.filter((item) => CONCURRENT_RE.test(fold(item.description))).length,
    },
    alerts,
  };
}

export function formatReport(report, { top = TOP_DEFAULT } = {}) {
  const num = new Intl.NumberFormat("pt-BR");
  const brl = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
  const pct = (part, total) => (total ? `${((part / total) * 100).toFixed(1).replace(".", ",")}%` : "0%");
  const { summary, sources, feed } = report;
  const rows = [];
  rows.push(`Auditoria do catálogo (somente leitura) — ${new Date(report.generatedAt).toLocaleString("pt-BR")}`);
  rows.push(`Fontes: catalog.json com ${num.format(sources.active)} produtos ativos · ${sources.shards} shards · merchant-feed.xml com ${num.format(sources.feedItems)} itens`);
  rows.push("");
  rows.push("RESUMO");
  const line = (label, value) => rows.push(`${label.padEnd(27)}${value}`);
  line("Analisados", `${num.format(summary.analyzed)} produtos`);
  line("Produtos com alerta ALTO", `${num.format(summary.productsWithHigh)} (${pct(summary.productsWithHigh, summary.analyzed)})`);
  line("Produtos com alerta MÉDIO", `${num.format(summary.productsWithMedium)} (${pct(summary.productsWithMedium, summary.analyzed)})`);
  line("Alertas ALTO", num.format(summary.alertsHigh));
  line("Alertas MÉDIO", num.format(summary.alertsMedium));
  rows.push("");
  for (const severity of [ALTO, MEDIO]) {
    const codes = summary.byCode.filter((code) => code.severity === severity);
    if (!codes.length) continue;
    rows.push(`${severity} por tipo`);
    for (const code of codes) rows.push(`  ${code.count.toString().padStart(5)}  ${code.code.padEnd(24)} ${code.label}`);
    rows.push("");
  }
  rows.push(`FEED`);
  line("Itens", `${num.format(feed.items)} · com google_product_category: ${num.format(feed.withCategory)} · produtos ativos fora do feed: ${num.format(sources.active - feed.items)}`);
  line("Descrição com promoção", `${num.format(feed.descriptionPromo)} de ${num.format(feed.items)} ("frete grátis" etc.) · com marketplace concorrente: ${num.format(feed.descriptionCompetitor)}`);
  rows.push("");
  const topAlerts = report.alerts.filter((alert) => alert.severity === ALTO).slice(0, top);
  rows.push(`TOP ${topAlerts.length} ALTO`);
  if (!topAlerts.length) rows.push("Nenhum alerta ALTO.");
  topAlerts.forEach((alert, index) => {
    rows.push(`${String(index + 1).padStart(4)}. ${brl(alert.priceBrl).padStart(11)}  sku ${alert.sku}`);
    rows.push(`      ${alert.slug || "(sem slug)"}`);
    rows.push(`      ${alert.code} · ${alert.reason}`);
  });
  rows.push("");
  rows.push("Nada foi alterado. Os alertas são uma lista de conferência: resolva no catálogo de origem e rode npm run catalog:import.");
  return rows.join("\n");
}

export function parseArgs(argv) {
  const options = { out: "", top: TOP_DEFAULT, help: false };
  for (const arg of argv) {
    if (arg === "--ajuda" || arg === "--help") {
      options.help = true;
      continue;
    }
    const match = /^--(out|top)=(.*)$/.exec(arg);
    if (!match) throw new Error(`Opção desconhecida: ${arg}. ${USAGE}`);
    if (match[1] === "out") {
      if (!match[2]) throw new Error("--out precisa de um caminho. Ex.: --out=/tmp/catalog-audit.json");
      options.out = match[2];
    } else {
      const value = Number(match[2]);
      if (!Number.isInteger(value) || value < 1 || value > 500) throw new Error("--top deve ser um número de 1 a 500.");
      options.top = value;
    }
  }
  return options;
}

export function safeOutPath(file, root = ROOT) {
  const target = path.resolve(file);
  const relative = path.relative(root, target);
  if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
    throw new Error(`--out deve apontar para fora do repositório (nunca public/ ou dist/, onde o arquivo seria publicado). Ex.: --out=/tmp/catalog-audit.json`);
  }
  return target;
}

export function loadSources({ publicDir = path.join(ROOT, "public") } = {}) {
  const catalog = JSON.parse(fs.readFileSync(path.join(publicDir, "data", "catalog.json"), "utf8"));
  const details = {};
  for (let index = 0; index < SHARD_COUNT; index++) Object.assign(details, JSON.parse(fs.readFileSync(path.join(publicDir, "data", "details", shardFile(index)), "utf8")));
  return { catalog, details, feedXml: fs.readFileSync(path.join(publicDir, "merchant-feed.xml"), "utf8") };
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  const out = options.out ? safeOutPath(options.out) : "";
  const report = auditCatalog({ ...loadSources(), now: new Date() });
  process.stdout.write(`${formatReport(report, options)}\n`);
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`Relatório JSON gravado em ${out}`);
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`catalog:audit: ${error.message}`);
    process.exitCode = 1;
  }
}
