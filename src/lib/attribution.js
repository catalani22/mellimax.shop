export const ATTRIBUTION_OPTIONS = Object.freeze(["Google", "ChatGPT / IA", "Instagram", "Facebook", "TikTok", "Búzios FM", "Indicação", "Outro"]);

export const NO_ANSWER = "Sem resposta";

export const isAttributionSource = (value) => typeof value === "string" && ATTRIBUTION_OPTIONS.includes(value.trim());

export const attributionLabel = (value) => (typeof value === "string" && value.trim() ? value.trim() : NO_ANSWER);

export const shareOf = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);
