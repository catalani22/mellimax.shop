import { pixPrice } from "./geniusRules.js";
import { HERO_VIDEO_VERSION } from "./heroVideos.js";

export const VIDEO_GROUPS = [
  [
    "fones-de-ouvido-bluetooth-sem-fio-com-cancelamento",
    "balanca-digital-corporal-de-bioimpedancia-com-app-mede",
    "suporte-giratorio-eletrico-360-graus-espelhado-usb",
  ],
  [
    "maquina-de-costura-eletrica-portatil-mini-bivolt",
    "interruptor-touch-smart-wi-fi-inteligente-tomada",
    "kit-completo-de-confeitaria-com-24-pecas-sacos",
  ],
  [
    "brinquedo-automatico-para-gatos-bola-interativa",
    "limpador-eletrico-removedor-de-cravos-e-poros",
    "luminaria-esfera-de-cristal-3d-astronauta-na-lua-base",
  ],
];

export const DURATIONS = { brand: 6000, video: 20000 };

export function weekIndex(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const start = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - start) / 86400000 + 1) / 7);
}

export const weekGroup = (date = new Date()) => weekIndex(date) % VIDEO_GROUPS.length;

export const OPENING = {
  id: "abertura",
  type: "image",
  duration: DURATIONS.brand,
  alt: "MeLLi Max Shop",
  link: "/",
  media: { type: "image/svg+xml", src: "/brand/hero-abertura.svg", srcSet: "/brand/hero-abertura.svg", sizes: "100vw" },
  width: 2048,
  height: 688,
};

export const CLOSING = {
  id: "fechamento",
  type: "image",
  duration: DURATIONS.brand,
  alt: "MeLLi Max Shop",
  link: "/",
  media: {
    type: "image/webp",
    src: "/brand/hero-fechamento-1600.webp",
    srcSet: "/brand/hero-fechamento-800.webp 800w, /brand/hero-fechamento-1600.webp 1600w",
    sizes: "100vw",
  },
  width: 2048,
  height: 688,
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

export function buildSlides(products, date = new Date()) {
  return [OPENING, ...videoSlides(products, date), CLOSING];
}
