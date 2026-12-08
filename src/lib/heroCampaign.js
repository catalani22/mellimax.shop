import { pixPrice } from "./geniusRules.js";
import { HERO_VIDEO_VERSION } from "./heroVideos.js";

export const SEASONAL = {
  id: "natal",
  title: "Especial de Natal MeLLi Max Shop",
  text: "Frete Grátis Brasil + 5% OFF no Pix ou Cripto",
  cta: "Ver presentes",
  link: "/blog/ideias-de-presente-de-natal-5-achados-na-melli-max-shop",
  image: null,
  theme: "amarelo",
};

export const VIDEO_GROUPS = [
  [
    "fones-de-ouvido-bluetooth-tws-sem-fio-com-display-led",
    "power-bank-mini-sem-fio-2-em-1-10000mah-carregador",
    "projetor-ultra-hd-para-cinema-em-casa-projecao",
  ],
  [
    "suporte-de-mesa-ajustavel-para-celular-e-tablet",
    "luzes-led-rgb-subaquaticas-com-ventosas-magneticas",
    "esfregao-e-escova-rotativa-sem-fio-9-em-1-ferramenta",
  ],
  [
    "hoverboard-inteligente-de-6-5-polegadas-com-sistema",
    "escova-alisadora-de-cabelo-profissional-aquecida",
    "lampada-led-bluetooth-e27-12w-com-alto-falante",
  ],
];

export const DURATIONS = { capa: 6000, video: 20000, seasonal: 6000 };

export function weekIndex(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - start) / 86400000 + 1) / 7);
}

export const weekGroup = (date = new Date()) => weekIndex(date) % VIDEO_GROUPS.length;

export const COVER = {
  id: "capa",
  type: "image",
  duration: DURATIONS.capa,
  alt: "MeLLi Max Shop",
  link: "/",
  media: {
    webp: "/brand/capa-1-1600.webp",
    srcSet: "/brand/capa-1-800.webp 800w, /brand/capa-1-1600.webp 1600w",
    sizes: "100vw",
  },
};

export const heroVideo = (group, slot) => `/media/hero/w${group}-${slot}.mp4?v=${HERO_VIDEO_VERSION}`;

export function videoSlides(products, date = new Date()) {
  const group = weekGroup(date);
  return (VIDEO_GROUPS[group] ?? [])
    .map((entry, index) => {
      if (typeof entry !== "string") return { eyebrow: "", price: null, pix: null, ...entry, type: "video", duration: DURATIONS.video };
      const product = products.find((p) => p.slug === entry);
      if (!product) return null;
      return {
        id: product.slug,
        type: "video",
        duration: DURATIONS.video,
        src: heroVideo(group, index + 1),
        poster: product.images[0],
        title: product.title,
        link: `/produto/${product.slug}`,
        eyebrow: "Produto em destaque",
        price: product.price_brl,
        pix: pixPrice(product.price_brl),
      };
    })
    .filter(Boolean);
}

export function seasonalSlide(config = SEASONAL) {
  return { id: config.id, type: "promo", duration: DURATIONS.seasonal, title: config.title, text: config.text, cta: config.cta, link: config.link, theme: config.theme, media: config.image };
}

export function buildSlides(products, date = new Date(), seasonal = SEASONAL) {
  return [COVER, ...videoSlides(products, date), seasonalSlide(seasonal)];
}
