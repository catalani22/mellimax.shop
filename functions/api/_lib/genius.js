import { ApiError, b64url } from "./auth.js";
import { COUPON_VALIDITY, DISCOUNTS, GENIUS_NETWORKS, RULES, geniusLevel, levelOfDiscount, nextLevel, normalizeCoupon, normalizeReferral } from "../../../src/lib/geniusRules.js";

const PAID_ORDERS = "'paid', 'shipped', 'delivered'";
const COUPON_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const nowStamp = () => new Date().toISOString().slice(0, 19).replace("T", " ");

const isAvailable = (coupon) =>
  Number(coupon.active) === 1 && Number(coupon.used_count) < Number(coupon.max_uses) && String(coupon.expires_at) > nowStamp();

const number = (value) => Number(value ?? 0);

export const couponView = (coupon) => ({
  code: coupon.code,
  discountPercent: number(coupon.discount_pct),
  level: levelOfDiscount(coupon.discount_pct),
  status: isAvailable(coupon) ? "active" : number(coupon.used_count) >= number(coupon.max_uses) ? "used" : "replaced",
  usesLeft: Math.max(number(coupon.max_uses) - number(coupon.used_count), 0),
  createdAt: coupon.created_at,
  usedAt: coupon.used_at ?? null,
});

export async function attachReferrer(db, userId, code) {
  const referral = normalizeReferral(code);
  if (!referral) return null;
  const owner = await db.prepare("SELECT id FROM users WHERE referral_code = ?").bind(referral).first();
  if (!owner || owner.id === userId) return null;
  await db.prepare("UPDATE users SET referred_by_user_id = ? WHERE id = ? AND referred_by_user_id IS NULL").bind(owner.id, userId).run();
  return owner.id;
}

export async function geniusStats(db, userId) {
  const row = await db
    .prepare(
      `SELECT
        u.cpf AS cpf,
        u.genius_level AS stored_level,
        COALESCE((SELECT SUM(validated) FROM shares WHERE user_id = ?1), 0) AS shares,
        (SELECT COUNT(*) FROM orders WHERE user_id = ?1 AND status IN (${PAID_ORDERS})) AS purchases,
        (SELECT COUNT(*) FROM users r WHERE r.referred_by_user_id = ?1) AS referrals_registered,
        (SELECT COUNT(DISTINCT o.user_id) FROM orders o JOIN users r ON r.id = o.user_id WHERE r.referred_by_user_id = ?1 AND o.status IN (${PAID_ORDERS})) AS referrals_converted,
        COALESCE(u.referral_clicks, 0) AS clicks
      FROM users u WHERE u.id = ?1`,
    )
    .bind(userId)
    .first();
  return {
    cpf: row?.cpf ?? "",
    storedLevel: number(row?.stored_level),
    shares: number(row?.shares),
    purchases: number(row?.purchases),
    referralsRegistered: number(row?.referrals_registered),
    referralsConverted: number(row?.referrals_converted),
    referrals: number(row?.referrals_converted),
    clicks: number(row?.clicks),
  };
}

function couponCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let code = "";
  for (const byte of bytes) code += COUPON_ALPHABET[byte % COUPON_ALPHABET.length];
  return `GENIUS-${code}`;
}

export async function syncGenius(db, userId) {
  const stats = await geniusStats(db, userId);
  const level = Math.max(geniusLevel(stats), stats.storedLevel);
  const list = async () => (await db.prepare("SELECT * FROM coupons_genius WHERE user_id = ? ORDER BY id DESC").bind(userId).all()).results ?? [];
  const coupons = await list();
  const writes = [];
  const issued = level > 0 && !coupons.some((coupon) => levelOfDiscount(coupon.discount_pct) === level);
  if (issued) {
    writes.push(
      db.prepare("UPDATE coupons_genius SET active = 0 WHERE user_id = ? AND active = 1").bind(userId),
      db.prepare(`INSERT INTO coupons_genius (code, user_id, cpf, discount_pct, expires_at) VALUES (?, ?, ?, ?, datetime('now', '${COUPON_VALIDITY}'))`).bind(
        couponCode(),
        userId,
        stats.cpf ?? "",
        DISCOUNTS[level],
      ),
    );
  }
  if (stats.storedLevel !== level) writes.push(db.prepare("UPDATE users SET genius_level = ? WHERE id = ?").bind(level, userId));
  if (writes.length) await db.batch(writes);
  const fresh = issued ? await list() : coupons;
  const active = fresh.find(isAvailable) ?? null;
  return { stats, level, coupons: fresh, active, issued: issued ? active : null };
}

export async function validateCoupon(db, user, { code, cpf } = {}) {
  const normalized = normalizeCoupon(code);
  const digits = String(cpf ?? "").replace(/\D/g, "");
  if (!normalized) return { valid: false, reason: "Cupom inválido. Confira o código." };
  if (!digits || digits !== String(user.cpf ?? "").replace(/\D/g, "")) return { valid: false, reason: "Use o CPF da sua conta para aplicar o cupom." };
  const coupon = await db.prepare("SELECT * FROM coupons_genius WHERE code = ?").bind(normalized).first();
  if (!coupon || coupon.user_id !== user.id) return { valid: false, reason: "Cupom inválido ou vinculado a outra conta." };
  if (number(coupon.used_count) >= number(coupon.max_uses)) return { valid: false, reason: "Este cupom já foi usado." };
  if (Number(coupon.active) !== 1) return { valid: false, reason: "Este cupom foi substituído. Veja o cupom atual em Minha conta." };
  if (String(coupon.expires_at) <= nowStamp()) return { valid: false, reason: "Este cupom expirou." };
  if (coupon.cpf && coupon.cpf !== digits) return { valid: false, reason: "Este cupom pertence a outro CPF." };
  return { valid: true, code: coupon.code, discountPercent: number(coupon.discount_pct), level: levelOfDiscount(coupon.discount_pct), usesLeft: number(coupon.max_uses) - number(coupon.used_count) };
}

export async function burnCoupon(db, code, userId) {
  const result = await db
    .prepare(
      "UPDATE coupons_genius SET used_count = used_count + 1, active = CASE WHEN used_count + 1 >= max_uses THEN 0 ELSE 1 END, used_at = datetime('now') WHERE code = ? AND user_id = ? AND active = 1 AND used_count < max_uses AND expires_at > datetime('now')",
    )
    .bind(code, userId)
    .run();
  return number(result.meta?.changes) === 1;
}

export async function recordShare(db, userId, productId, network) {
  if (!GENIUS_NETWORKS.includes(network)) throw new ApiError(400, "Rede de compartilhamento inválida.");
  const product = await db.prepare("SELECT id FROM products WHERE id = ? AND active = 1").bind(productId).first();
  if (!product) throw new ApiError(404, "Produto não encontrado.");
  const result = await db
    .prepare(
      `INSERT INTO shares (user_id, product_id, networks, validated, last_shared_at) VALUES (?1, ?2, ?3, 1, datetime('now'))
       ON CONFLICT(user_id, product_id) DO UPDATE SET
         networks = CASE WHEN shares.networks = '' THEN ?3 ELSE shares.networks || ',' || ?3 END,
         validated = shares.validated + 1,
         last_shared_at = datetime('now')
       WHERE (',' || shares.networks || ',') NOT LIKE '%,' || ?3 || ',%'`,
    )
    .bind(userId, productId, network)
    .run();
  return number(result.meta?.changes) === 1;
}

export { DISCOUNTS, RULES, nextLevel, normalizeReferral, b64url };
