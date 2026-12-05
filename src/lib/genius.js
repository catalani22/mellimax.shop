import { api } from "./auth";

export const NETWORK_LABELS = { whatsapp: "WhatsApp", facebook: "Facebook", x: "X", telegram: "Telegram", share: "Mais opções" };
const SOCIAL = ["whatsapp", "facebook", "x", "telegram"];
const PENDING_KEY = "mm_share_pending";
let flushing = null;
let installed = false;
let retryTimer = 0;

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

const readPending = () => {
  try {
    const list = JSON.parse(localStorage.getItem(PENDING_KEY));
    return Array.isArray(list) ? list.filter((item) => item && typeof item.ticket === "string") : [];
  } catch {
    return [];
  }
};

const writePending = (list) => {
  try {
    if (list.length) localStorage.setItem(PENDING_KEY, JSON.stringify(list));
    else localStorage.removeItem(PENDING_KEY);
  } catch {}
};

const dropPending = (ticket) => writePending(readPending().filter((item) => item.ticket !== ticket));

export async function startShareFlow(productId, network) {
  const data = await api("/api/genius/share", { method: "POST", body: JSON.stringify({ productId, network }) });
  const waitSeconds = Math.max(0, Number(data.waitSeconds) || 0);
  writePending([...readPending().filter((item) => item.ticket !== data.ticket), { ticket: data.ticket, at: Date.now(), wait: waitSeconds }]);
  scheduleNext();
  return { ticket: data.ticket, waitSeconds };
}

function scheduleNext() {
  clearTimeout(retryTimer);
  const pending = readPending();
  if (!pending.length) return;
  const next = Math.min(...pending.map((item) => item.at + item.wait * 1000 + 1000));
  retryTimer = setTimeout(() => {
    flushPendingShares({ force: true }).catch(() => {});
  }, Math.min(Math.max(next - Date.now(), 0) + 300, 60000));
}

export async function flushPendingShares({ force = false } = {}) {
  if (flushing) return flushing;
  flushing = (async () => {
    const results = [];
    for (const item of readPending()) {
      if (Date.now() - item.at < item.wait * 1000 + (force ? 0 : 1000)) continue;
      try {
        results.push(await api("/api/genius/share/complete", { method: "POST", body: JSON.stringify({ ticket: item.ticket }) }));
        dropPending(item.ticket);
      } catch (error) {
        if (error.status >= 400 && error.status < 500 && error.status !== 409) dropPending(item.ticket);
      }
    }
    return results;
  })()
    .then((results) => {
      scheduleNext();
      return results;
    })
    .finally(() => {
      flushing = null;
    });
  return flushing;
}

export function installShareFlusher() {
  if (installed) return;
  installed = true;
  const run = () => {
    flushPendingShares().catch(() => {});
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") run();
  });
  window.addEventListener("focus", run);
  run();
}

export const geniusSummary = () => api("/api/genius/summary");
export const validateCouponCode = (code, cpf = "") => api("/api/genius/validate-coupon", { method: "POST", body: JSON.stringify({ code, ...(cpf ? { cpf } : {}) }) });

export const socialNetworks = SOCIAL;
