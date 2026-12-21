import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { itemQuarantined } from "../../scripts/import_catalog.mjs";
import { HERO_VIDEO_VERSION } from "../../src/lib/heroVideos.js";
import { VIDEO_GROUPS, buildSlides, heroVideo, videoSlides, weekGroup } from "../../src/lib/heroCampaign.js";
import { RETURN_DAYS, RETURN_POLICY, productJsonLd } from "../../src/lib/structuredData.js";
import { STORE } from "../../src/lib/store.js";

const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const catalog = JSON.parse(read("public/data/catalog.json"));
const BLURAY = /blu[\s-]?ray/i;
const days = (minValue, maxValue) => ({ "@type": "QuantitativeValue", minValue, maxValue, unitCode: "DAY" });

test("quarentena: SKU do leitor de Blu-ray e duplicados de leitor/gravador são bloqueados", () => {
  assert.equal(itemQuarantined("AE-0657-1005012056195540", "1005012056195540", "Leitor de Blu-ray Externo USB 3.0 e USB-C Gravador"), true);
  assert.equal(itemQuarantined("AE-0657-1005012056195540", "999", "Outro título qualquer"), true);
  assert.equal(itemQuarantined("AE-1005012074444926", "1005012074444926", "Leitor de Blu-ray Externo Brasil, USB 3.0 e Tipo-C"), true);
  assert.equal(itemQuarantined("AE-1", "1", "Gravador Externo Blu Ray USB"), true);
  assert.equal(itemQuarantined("AE-1", "1", "Unidade Externa Bluray BD/DVD/CD"), true);
  assert.equal(itemQuarantined("AE-2", "2", "Leitor de Blu-ray Externo"), true);
});

test("quarentena: produtos que não são leitor de Blu-ray seguem normais", () => {
  assert.equal(itemQuarantined("AE-3", "3", "Fone de Ouvido Bluetooth TWS"), false);
  assert.equal(itemQuarantined("AE-4", "4", "Gravador de DVD Externo USB 3.0"), false);
  assert.equal(itemQuarantined("AE-5", "5", "Capa Organizadora para 40 Discos de Blu-ray"), false);
  assert.equal(itemQuarantined("", "", ""), false);
});

test("quarentena: catálogo, feed e sitemap publicados não contêm leitor de Blu-ray", () => {
  const blocked = catalog.filter((product) => itemQuarantined(product.sku, "", product.title) || (BLURAY.test(product.title) && /leitor|gravador|reprodutor|drive|writer|burner|player/i.test(product.title)));
  assert.deepEqual(blocked.map((product) => product.sku), []);
  assert.equal(catalog.some((product) => product.sku.includes("1005012056195540")), false);
  const shards = fs.readdirSync(new URL("../../public/data/details", import.meta.url)).map((file) => JSON.parse(read(`public/data/details/${file}`)));
  assert.equal(shards.some((entries) => Object.keys(entries).some((slug) => BLURAY.test(slug) && /leitor|gravador|reprodutor|drive|writer|burner|player/i.test(slug))), false);
  for (const file of ["public/sitemap.xml", "public/merchant-feed.xml"]) {
    assert.equal(BLURAY.test(read(file)), false, file);
  }
  assert.ok(catalog.length >= 3000);
  assert.ok(catalog.every((product) => product.active === 1 && product.images.length > 0));
  assert.ok(catalog.every((product) => ["BR", "CN"].includes(product.origin_badge)));
});

test("robots.txt: bloqueia painel, conta, checkout, pedido e api", () => {
  const robots = read("public/robots.txt");
  for (const path of ["/painel-mx", "/minha-conta", "/checkout", "/pedido/", "/api/"]) assert.match(robots, new RegExp(`^Disallow: ${path.replace(/\//g, "\\/")}$`, "m"), path);
  assert.doesNotMatch(robots, /Disallow: \/admin\b/);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Sitemap: https:\/\/mellimax\.shop\/sitemap\.xml$/m);
});

test("JSON-LD: produto do Selo Verde traz frete, manuseio, prazo, devolução, marca e mpn", () => {
  const product = catalog.find((item) => item.origin_badge === "BR");
  const url = `https://mellimax.shop/produto/${product.slug}`;
  const data = productJsonLd(product, {}, "Descrição do produto", url);
  assert.equal(data["@context"], "https://schema.org");
  assert.equal(data["@type"], "Product");
  assert.equal(data.name, product.title);
  assert.equal(data.sku, product.sku);
  assert.equal(data.mpn, product.sku);
  assert.deepEqual(data.brand, { "@type": "Brand", name: STORE.name });
  assert.equal(data.description, "Descrição do produto");
  assert.deepEqual(data.image, product.images.map((image) => image.includes("aliexpress-media.com/") && !/_\d+x\d+\./.test(image) ? `${image}_960x960.jpg_.webp` : image));
  const offers = data.offers;
  assert.equal(offers["@type"], "Offer");
  assert.equal(offers.url, url);
  assert.equal(offers.priceCurrency, "BRL");
  assert.equal(offers.price, product.price_brl.toFixed(2));
  assert.equal(offers.availability, "https://schema.org/InStock");
  assert.deepEqual(offers.seller, { "@type": "Organization", name: STORE.name, legalName: "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA" });
  assert.deepEqual(offers.shippingDetails, {
    "@type": "OfferShippingDetails",
    shippingRate: { "@type": "MonetaryAmount", value: 0, currency: "BRL" },
    shippingDestination: { "@type": "DefinedRegion", addressCountry: "BR" },
    deliveryTime: { "@type": "ShippingDeliveryTime", handlingTime: days(0, 1), transitTime: days(4, 8) },
  });
  assert.deepEqual(offers.hasMerchantReturnPolicy, RETURN_POLICY);
  assert.equal(offers.hasMerchantReturnPolicy.merchantReturnDays, RETURN_DAYS);
  assert.equal(offers.hasMerchantReturnPolicy.merchantReturnDays, 7);
  assert.equal(offers.hasMerchantReturnPolicy.applicableCountry, "BR");
  assert.equal(offers.hasMerchantReturnPolicy.returnPolicyCategory, "https://schema.org/MerchantReturnFiniteReturnWindow");
  assert.equal(offers.hasMerchantReturnPolicy.returnMethod, "https://schema.org/ReturnByMail");
  assert.equal(offers.hasMerchantReturnPolicy.returnFees, "https://schema.org/FreeReturn");
  assert.equal(Object.isFrozen(RETURN_POLICY), true);
  assert.notEqual(offers.hasMerchantReturnPolicy, RETURN_POLICY);
  assert.equal("review" in data, false);
  assert.equal("aggregateRating" in data, false);
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(data)));
});

test("JSON-LD: produto de importação, marca própria do fornecedor e Campos de alteração segura", () => {
  const product = { ...catalog[0], origin_badge: "CN", delivery_days: "12 a 22 dias úteis" };
  const data = productJsonLd(product, { brand: "Xpto" }, "Descrição", "https://mellimax.shop/produto/x");
  assert.deepEqual(data.offers.shippingDetails.deliveryTime.transitTime, days(12, 22));
  assert.deepEqual(data.offers.shippingDetails.deliveryTime.handlingTime, days(0, 1));
  assert.deepEqual(data.brand, { "@type": "Brand", name: "Xpto" });
  data.offers.hasMerchantReturnPolicy.merchantReturnDays = 999;
  assert.equal(RETURN_POLICY.merchantReturnDays, 7);
  assert.equal(productJsonLd({ ...product, origin_badge: "XX" }, null, "d", "u").offers.shippingDetails.deliveryTime.transitTime.maxValue, 22);
  assert.deepEqual(productJsonLd({ ...product, delivery_days: "10-16 dias úteis" }, null, "d", "u").offers.shippingDetails.deliveryTime.transitTime, days(10, 16));
  assert.deepEqual(productJsonLd({ ...product, delivery_days: "" }, null, "d", "u").offers.shippingDetails.deliveryTime.transitTime, days(12, 22));
});

test("Mega Banner: cada grupo usa o vídeo próprio em /media/hero com a versão de cache", () => {
  assert.match(HERO_VIDEO_VERSION, /^[0-9a-f]{8}$/);
  assert.notEqual(HERO_VIDEO_VERSION, "00000000");
  assert.equal(heroVideo(0, 1), `/media/hero/w0-1.mp4?v=${HERO_VIDEO_VERSION}`);
  for (let group = 0; group < 3; group++) {
    let date = new Date();
    while (weekGroup(date) !== group) date = new Date(date.getTime() + 86400000);
    const slides = videoSlides(catalog, date);
    assert.equal(slides.length, 3, `grupo ${group}`);
    slides.forEach((slide, index) => {
      assert.equal(slide.type, "video");
      assert.equal(slide.src, `/media/hero/w${group}-${index + 1}.mp4?v=${HERO_VIDEO_VERSION}`);
      assert.match(slide.id, /^[a-z0-9-]+$/);
      assert.equal(slide.link, `/produto/${slide.id}`);
      assert.equal(slide.poster, catalog.find((product) => product.slug === slide.id).images[0]);
      assert.equal(slide.pix, catalog.find((product) => product.slug === slide.id).pix_price_brl);
    });
    const all = buildSlides(catalog, date);
    assert.equal(all.length, 5);
    assert.deepEqual(all.map((slide) => slide.type), ["image", "video", "video", "video", "image"]);
    assert.equal(all[0].id, "abertura");
    assert.equal(all[4].id, "fechamento");
    for (const slide of [all[0], all[4]]) {
      assert.ok(fs.existsSync(new URL(`../../public${slide.media.src}`, import.meta.url)), slide.media.src);
      assert.ok(slide.width === 2048 && slide.height === 688);
    }
    assert.equal(all.every((slide) => slide.type !== "video" || slide.src.startsWith("/media/hero/")), true);
  }
  assert.deepEqual(videoSlides(catalog.filter((product) => !VIDEO_GROUPS.flat().includes(product.slug)), new Date()), []);
});

test("Mega Banner: o slot w1-1 é a máquina de costura portátil, com vídeo próprio e sem caixa do fornecedor", () => {
  const slug = "maquina-de-costura-eletrica-portatil-mini-bivolt";
  const product = catalog.find((item) => item.slug === slug);
  assert.equal(VIDEO_GROUPS[1][0], slug);
  assert.equal(VIDEO_GROUPS.flat().includes("mini-caixa-de-som-bluetooth-esferica-subwoofer"), false);
  assert.equal(new Set(VIDEO_GROUPS.flat()).size, 9);
  let date = new Date();
  while (weekGroup(date) !== 1) date = new Date(date.getTime() + 86400000);
  const slide = videoSlides(catalog, date)[0];
  assert.equal(slide.id, slug);
  assert.equal(slide.src, `/media/hero/w1-1.mp4?v=${HERO_VIDEO_VERSION}`);
  assert.equal(slide.title, product.title);
  assert.equal(slide.link, `/produto/${slug}`);
  assert.equal(slide.pix, product.pix_price_brl);
  assert.equal(slide.price, product.price_brl);
  for (const entry of VIDEO_GROUPS.flat()) assert.ok(catalog.find((item) => item.slug === entry)?.video_url, entry);
});
