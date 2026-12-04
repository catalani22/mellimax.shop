import { api } from "./auth";

export const NETWORK_LABELS = { whatsapp: "WhatsApp", facebook: "Facebook", x: "X", telegram: "Telegram", share: "Mais opções" };
const SOCIAL = ["whatsapp", "facebook", "x", "telegram"];

export function referralLink(code, path = "/") {
  return `${window.location.origin}${path}?ref=${code}`;
}

export function shareTarget(network, { url, title }) {
  switch (network) {
    case "whatsapp":
      return `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
    case "x":
      return `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`;
    case "telegram":
      return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`;
    default:
      return "";
  }
}

export function openShare(network, payload) {
  const target = shareTarget(network, payload);
  return target ? Boolean(window.open(target, "_blank", "noopener,noreferrer")) : false;
}

export async function nativeShare({ url, title, text }) {
  if (!navigator.share) return false;
  try {
    await navigator.share({ title, text, url });
    return true;
  } catch (error) {
    if (error?.name === "AbortError") return false;
    throw error;
  }
}

export const canNativeShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

export const reportShare = (productId, network) => api("/api/genius/share", { method: "POST", body: JSON.stringify({ productId, network }) });

export const geniusSummary = () => api("/api/genius/summary");

export const socialNetworks = SOCIAL;
