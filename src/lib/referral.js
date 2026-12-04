import { normalizeReferral } from "./geniusRules";

const STORAGE_KEY = "mm_ref";
const SESSION_KEY = "mm_ref_click";
const DEVICE_KEY = "mm_did";
const TTL_MS = 30 * 86400000;
let pending = null;

function storedReferral() {
  let data = null;
  try {
    data = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return "";
  }
  const fresh = data && typeof data.code === "string" && typeof data.at === "number" && Date.now() - data.at <= TTL_MS;
  if (!fresh) {
    try {
      if (data) localStorage.removeItem(STORAGE_KEY);
    } catch {}
    return "";
  }
  return normalizeReferral(data.code);
}

export function getReferral() {
  return storedReferral();
}

export function captureReferral(search) {
  const code = normalizeReferral(new URLSearchParams(search).get("ref"));
  if (!code) return { code: storedReferral(), changed: false };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {}
  return { code, changed: true };
}

export function stripReferralParam() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("ref")) return false;
  url.searchParams.delete("ref");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  return true;
}

function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id || !/^[a-f0-9]{32}$/.test(id)) {
      id = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

export function trackReferralClick(productId = 0, { delay = 2500 } = {}) {
  const code = storedReferral();
  if (!code) return false;
  const key = `${SESSION_KEY}:${code}`;
  try {
    if (sessionStorage.getItem(key)) return false;
  } catch {
    return false;
  }
  if (pending?.code === code) {
    pending.productId ||= productId;
    if (delay > 0) return true;
    clearTimeout(pending.timer);
  }
  const current = { code, productId, timer: 0 };
  pending = current;
  const send = () => {
    if (pending === current) pending = null;
    const device = deviceId();
    try {
      sessionStorage.setItem(key, "1");
    } catch {}
    fetch("/api/genius/track-click", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, ...(device ? { deviceId: device } : {}), ...(current.productId ? { productId: current.productId } : {}) }),
    }).catch(() => {
      try {
        sessionStorage.removeItem(key);
      } catch {}
    });
  };
  if (delay > 0) current.timer = setTimeout(send, delay);
  else send();
  return true;
}
