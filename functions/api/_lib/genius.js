import { ApiError, b64url } from "./auth.js";
import {
  DISCOUNTS,
  GENIUS_NETWORKS,
  LEVEL_VALIDITY_MONTHS,
  REACH,
  SHARE_MAX_HOURS,
  SHARE_MIN_SECONDS,
  geniusLevel,
  keepLevel,
  keepProgress,
  levelOfDiscount,
  nextLevel,
  normalizeCoupon,
  normalizeReferral,
} from "../../../src/lib/geniusRules.js";

const PAID_ORDERS = "'paid', 'shipped', 'delivered'";
const COUPON_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const UNLIMITED_USES = 999;
const FLOWS_PER_DAY = 30;
const FLOW_RETENTION_DAYS = 90;

const number = (value) => Number(value ?? 0);
const nowStamp = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const toMillis = (stamp) => Date.parse(`${String(stamp).replace(" ", "T")}Z`);
const secondsSince = (stamp) => (Date.now() - toMillis(stamp)) / 1000;

export function addMonths(stamp, months) {
  const date = new Date(toMillis(stamp));
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString().slice(0, 19).replace("T", " ");
}

const isAvailable = (coupon) =>
  Number(coupon.active) === 1 && Number(coupon.used_count) < Number(coupon.max_uses) && String(coupon.expires_at) > nowStamp();

export const couponView = (coupon) => ({
  code: coupon.code,
  discountPercent: number(coupon.discount_pct),
  level: levelOfDiscount(coupon.discount_pct),
  status: isAvailable(coupon) ? "active" : String(coupon.expires_at) <= nowStamp() ? "expired" : number(coupon.used_count) >= number(coupon.max_uses) ? "used" : "replaced",
  timesUsed: number(coupon.used_count),
  createdAt: coupon.created_at,
  expiresAt: coupon.expires_at,
  usedAt: coupon.used_at ?? null,
});

const logCoupon = (db, code, userId, event, detail = "") =>
  db.prepare("INSERT INTO coupon_events (coupon_code, user_id, event, detail) VALUES (?, ?, ?, ?)").bind(code, userId, event, detail);

export async function attachReferrer(db, userId, code) {
  const referral = normalizeReferral(code);
  if (!referral) return null;
  const owner = await db.prepare("SELECT id FROM users WHERE referral_code = ?").bind(referral).first();
  if (!owner || owner.id === userId) return null;
  await db.prepare("UPDATE users SET referred_by_user_id = ? WHERE id = ? AND referred_by_user_id IS NULL").bind(owner.id, userId).run();
  return owner.id;
}

async function geniusAccount(db, userId) {
  const row = await db
    .prepare("SELECT id, cpf, genius_level, genius_expires_at, genius_since, genius_granted_at, created_at, referral_clicks FROM users WHERE id = ?")
    .bind(userId)
    .first();
  const since = row?.genius_since || row?.created_at || nowStamp();
  return {
    cpf: row?.cpf ?? "",
    level: number(row?.genius_level),
    expiresAt: row?.genius_expires_at ?? "",
    since,
    grantedAt: row?.genius_granted_at || since,
    clicks: number(row?.referral_clicks),
  };
}

export async function geniusStats(db, userId, from, to = null) {
  const row = await db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM share_flows f WHERE f.user_id = ?1 AND f.status = 'validated' AND f.completed_at > ?2 AND (?3 IS NULL OR f.completed_at < ?3)) AS shares,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = ?1 AND o.status IN (${PAID_ORDERS}) AND o.paid_at IS NOT NULL AND o.paid_at > ?2 AND (?3 IS NULL OR o.paid_at < ?3)) AS purchases,
        (SELECT COUNT(*) FROM users r WHERE r.referred_by_user_id = ?1 AND r.created_at > ?2 AND (?3 IS NULL OR r.created_at < ?3)) AS referrals_registered,
        (SELECT COUNT(DISTINCT o.user_id) FROM orders o JOIN users r ON r.id = o.user_id WHERE r.referred_by_user_id = ?1 AND o.status IN (${PAID_ORDERS}) AND o.paid_at IS NOT NULL AND o.paid_at > ?2 AND (?3 IS NULL OR o.paid_at < ?3)) AS referrals_converted
      `,
    )
    .bind(userId, from, to)
    .first();
  return {
    shares: number(row?.shares),
    purchases: number(row?.purchases),
    referralsRegistered: number(row?.referrals_registered),
    referralsConverted: number(row?.referrals_converted),
    referrals: number(row?.referrals_converted),
  };
}

export async function geniusTotals(db, userId) {
  const row = await db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM users r WHERE r.referred_by_user_id = ?1) AS registered,
        (SELECT COUNT(DISTINCT o.user_id) FROM orders o JOIN users r ON r.id = o.user_id WHERE r.referred_by_user_id = ?1 AND o.status IN (${PAID_ORDERS}) AND o.paid_at IS NOT NULL) AS converted,
        COALESCE((SELECT SUM(validated) FROM shares WHERE user_id = ?1), 0) AS shares
      `,
    )
    .bind(userId)
    .first();
  return { referralsRegistered: number(row?.registered), referralsConverted: number(row?.converted), shares: number(row?.shares) };
}

function couponCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let code = "";
  for (const byte of bytes) code += COUPON_ALPHABET[byte % COUPON_ALPHABET.length];
  return `GENIUS-${code}`;
}

export async function syncGenius(db, userId) {
  const account = await geniusAccount(db, userId);
  const now = nowStamp();
  let level = account.level;
  let expiresAt = account.expiresAt;
  let since = account.since;
  let granted = account.grantedAt;
  let renewed = false;
  let dropped = false;
  const writes = [];
  const list = async () => (await db.prepare("SELECT * FROM coupons_genius WHERE user_id = ? ORDER BY id DESC").bind(userId).all()).results ?? [];
  const coupons = await list();
  let touchCoupons = false;
  const retire = (event, detail = "") => {
    const current = coupons.filter((coupon) => Number(coupon.active) === 1);
    if (!current.length) return;
    const stamp = event === "expired_with_level" ? ", expires_at = MIN(expires_at, datetime('now'))" : "";
    writes.push(db.prepare(`UPDATE coupons_genius SET active = 0${stamp} WHERE user_id = ? AND active = 1`).bind(userId));
    for (const coupon of current) writes.push(logCoupon(db, coupon.code, userId, event, detail));
    touchCoupons = true;
  };

  for (let guard = 0; guard < 8 && level > 0 && expiresAt && expiresAt <= now; guard++) {
    const period = await geniusStats(db, userId, granted, expiresAt);
    if (keepLevel(level, period)) {
      const next = addMonths(expiresAt, LEVEL_VALIDITY_MONTHS);
      writes.push(db.prepare("UPDATE users SET genius_since = ?, genius_granted_at = ?, genius_expires_at = ? WHERE id = ?").bind(expiresAt, expiresAt, next, userId));
      since = expiresAt;
      granted = expiresAt;
      expiresAt = next;
      renewed = true;
    } else {
      retire("expired_with_level", `nivel ${level} expirou em ${expiresAt}`);
      writes.push(db.prepare("UPDATE users SET genius_level = 0, genius_since = ?, genius_granted_at = ?, genius_expires_at = NULL WHERE id = ?").bind(expiresAt, expiresAt, userId));
      since = expiresAt;
      granted = expiresAt;
      expiresAt = "";
      level = 0;
      dropped = true;
      renewed = false;
    }
  }

  const stats = await geniusStats(db, userId, since, null);
  const reached = geniusLevel(stats);
  if (reached > level) {
    level = reached;
    granted = now;
    expiresAt = addMonths(now, LEVEL_VALIDITY_MONTHS);
    writes.push(db.prepare("UPDATE users SET genius_level = ?, genius_expires_at = ?, genius_granted_at = ? WHERE id = ?").bind(level, expiresAt, granted, userId));
  }
  const keepStats = granted > since ? await geniusStats(db, userId, granted, null) : stats;

  let issued = false;
  if (level === 0) {
    if (!dropped) retire("expired_with_level");
  } else {
    const active = coupons.find(isAvailable) ?? null;
    if (renewed && active) {
      writes.push(db.prepare("UPDATE coupons_genius SET expires_at = ? WHERE id = ?").bind(expiresAt, active.id));
      writes.push(logCoupon(db, active.code, userId, "renewed", `valido ate ${expiresAt}`));
      touchCoupons = true;
    }
    if (!active || levelOfDiscount(active.discount_pct) !== level) {
      const code = couponCode();
      retire("replaced", `substituido por ${code}`);
      writes.push(
        db
          .prepare("INSERT INTO coupons_genius (code, user_id, cpf, discount_pct, used_count, max_uses, expires_at, active) VALUES (?, ?, ?, ?, 0, ?, ?, 1)")
          .bind(code, userId, account.cpf ?? "", DISCOUNTS[level], UNLIMITED_USES, expiresAt),
      );
      writes.push(logCoupon(db, code, userId, "issued", `nivel ${level} valido ate ${expiresAt}`));
      touchCoupons = true;
      issued = true;
    }
  }

  if (writes.length) await db.batch(writes);
  const fresh = touchCoupons ? await list() : coupons;
  const active = fresh.find(isAvailable) ?? null;
  return { stats, keepStats, level, expiresAt: level > 0 ? expiresAt : "", since, granted, clicks: account.clicks, coupons: fresh, active, issued: issued ? active : null, renewed, dropped };
}

export async function validateCoupon(db, user, { code, cpf } = {}) {
  const normalized = normalizeCoupon(code);
  const digits = String(cpf ?? "").replace(/\D/g, "");
  if (!normalized) return { valid: false, reason: "Cupom inválido. Confira o código." };
  if (!digits || digits !== String(user.cpf ?? "").replace(/\D/g, "")) return { valid: false, reason: "Use o CPF da sua conta para aplicar o cupom." };
  const coupon = await db.prepare("SELECT * FROM coupons_genius WHERE code = ?").bind(normalized).first();
  if (!coupon || coupon.user_id !== user.id) return { valid: false, reason: "Cupom inválido ou vinculado a outra conta." };
  if (String(coupon.expires_at) <= nowStamp()) return { valid: false, reason: "Este cupom expirou. Veja o cupom atual em Minha conta." };
  if (Number(coupon.active) !== 1) return { valid: false, reason: "Este cupom não está mais ativo. Veja seus cupons em Minha conta." };
  if (number(coupon.used_count) >= number(coupon.max_uses)) return { valid: false, reason: "Este cupom já foi usado." };
  if (coupon.cpf && coupon.cpf !== digits) return { valid: false, reason: "Este cupom pertence a outro CPF." };
  await logCoupon(db, coupon.code, user.id, "validated").run();
  return { valid: true, code: coupon.code, discountPercent: number(coupon.discount_pct), level: levelOfDiscount(coupon.discount_pct), validUntil: coupon.expires_at };
}

export async function burnCoupon(db, code, userId, orderId = 0) {
  const result = await db
    .prepare(
      "UPDATE coupons_genius SET used_count = used_count + 1, active = CASE WHEN used_count + 1 >= max_uses THEN 0 ELSE 1 END, used_at = datetime('now') WHERE code = ? AND user_id = ? AND active = 1 AND used_count < max_uses AND expires_at > datetime('now')",
    )
    .bind(code, userId)
    .run();
  if (number(result.meta?.changes) !== 1) return false;
  await logCoupon(db, code, userId, "used", `pedido ${orderId}`).run();
  return true;
}

export function shareSettings(env) {
  const raw = env?.SHARE_MIN_SECONDS;
  const parsed = typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
  return { minSeconds: Number.isFinite(parsed) ? Math.min(Math.max(Math.floor(parsed), 0), 120) : SHARE_MIN_SECONDS, maxHours: SHARE_MAX_HOURS };
}

const flowToken = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

export async function startShareFlow(db, userId, productId, network, { minSeconds = SHARE_MIN_SECONDS, ipKey = "" } = {}) {
  if (!GENIUS_NETWORKS.includes(network)) throw new ApiError(400, "Rede de compartilhamento inválida.");
  const product = await db.prepare("SELECT id FROM products WHERE id = ? AND active = 1").bind(productId).first();
  if (!product) throw new ApiError(404, "Produto não encontrado.");
  const recent = await db
    .prepare("SELECT started_at, (SELECT COUNT(*) FROM share_flows f WHERE f.user_id = ?1 AND f.started_at > datetime('now', '-1 day')) AS today FROM share_flows WHERE user_id = ?1 ORDER BY id DESC LIMIT 1")
    .bind(userId)
    .first();
  if (number(recent?.today) >= FLOWS_PER_DAY) throw new ApiError(429, "Limite diário de compartilhamentos alcançado. Tente novamente amanhã.");
  if (recent?.started_at) {
    const wait = Math.ceil(minSeconds - secondsSince(recent.started_at));
    if (wait > 0) throw new ApiError(429, "Conclua o compartilhamento anterior antes de iniciar outro.", { "Retry-After": String(wait) });
  }
  const token = flowToken();
  await db.batch([
    db.prepare("INSERT INTO share_flows (user_id, product_id, network, token, ip_key, started_at) VALUES (?, ?, ?, ?, ?, datetime('now'))").bind(userId, productId, network, token, ipKey),
    db.prepare("DELETE FROM share_flows WHERE status <> 'pending' AND started_at < datetime('now', ?)").bind(`-${FLOW_RETENTION_DAYS} days`),
  ]);
  return { token, waitSeconds: minSeconds };
}

export async function completeShareFlow(db, userId, token, { minSeconds = SHARE_MIN_SECONDS, maxHours = SHARE_MAX_HOURS } = {}) {
  const key = typeof token === "string" && /^[a-f0-9]{32}$/.test(token) ? token : "";
  const flow = key ? await db.prepare("SELECT * FROM share_flows WHERE token = ? AND user_id = ?").bind(key, userId).first() : null;
  if (!flow) throw new ApiError(404, "Compartilhamento não encontrado. Comece de novo pelo botão Compartilhar.");
  if (flow.status !== "pending") return { counted: flow.status === "validated", status: flow.status };
  const age = secondsSince(flow.started_at);
  const wait = Math.ceil(minSeconds - age);
  if (wait > 0) throw new ApiError(409, "Aguarde mais alguns segundos para validar o compartilhamento.", { "Retry-After": String(wait) });
  if (age > maxHours * 3600) {
    await db.prepare("UPDATE share_flows SET status = 'expired', completed_at = datetime('now') WHERE id = ?").bind(flow.id).run();
    throw new ApiError(410, "Este compartilhamento expirou. Comece de novo pelo botão Compartilhar.");
  }
  const result = await db
    .prepare(
      `INSERT INTO shares (user_id, product_id, networks, validated, last_shared_at) VALUES (?1, ?2, ?3, 1, datetime('now'))
       ON CONFLICT(user_id, product_id) DO UPDATE SET
         networks = CASE WHEN shares.networks = '' THEN ?3 ELSE shares.networks || ',' || ?3 END,
         validated = shares.validated + 1,
         last_shared_at = datetime('now')
       WHERE (',' || shares.networks || ',') NOT LIKE '%,' || ?3 || ',%'`,
    )
    .bind(userId, flow.product_id, flow.network)
    .run();
  const counted = number(result.meta?.changes) === 1;
  await db.prepare("UPDATE share_flows SET status = ?, completed_at = datetime('now') WHERE id = ? AND status = 'pending'").bind(counted ? "validated" : "duplicate", flow.id).run();
  return { counted, status: counted ? "validated" : "duplicate" };
}

export const geniusResult = ({ stats, keepStats, level, expiresAt, active, issued }) => ({
  level,
  validUntil: expiresAt,
  shares: stats.shares,
  required: REACH[1].shares,
  coupon: active ? couponView(active) : null,
  newCoupon: issued ? couponView(issued) : null,
  next: nextLevel(level, stats),
  keep: keepProgress(level, keepStats),
});

export { DISCOUNTS, GENIUS_NETWORKS, SHARE_MIN_SECONDS, keepLevel, nextLevel, normalizeReferral, b64url };
