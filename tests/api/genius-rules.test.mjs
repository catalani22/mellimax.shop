import test from "node:test";
import assert from "node:assert/strict";
import {
  DISCOUNTS,
  KEEP,
  REACH,
  geniusLevel,
  keepLevel,
  keepProgress,
  levelOfDiscount,
  nextLevel,
  normalizeCoupon,
  normalizeReferral,
  priceBreakdown,
} from "../../src/lib/geniusRules.js";

const close = (actual, expected, label) => {
  for (const key of Object.keys(expected)) assert.ok(Math.abs(actual[key] - expected[key]) < 1e-9, `${label}.${key}: ${actual[key]} != ${expected[key]}`);
};

test("nível Genius segue as regras de compartilhamentos, compras e indicações", () => {
  const cases = [
    [{}, 0],
    [{ shares: 2 }, 0],
    [{ shares: 3 }, 1],
    [{ purchases: 1 }, 1],
    [{ purchases: 1, shares: 3 }, 1],
    [{ purchases: 2, shares: 2 }, 1],
    [{ purchases: 9, shares: 0 }, 1],
    [{ purchases: 2, shares: 3 }, 2],
    [{ referrals: 1 }, 2],
    [{ referrals: 2, purchases: 4, shares: 3 }, 2],
    [{ purchases: 5, shares: 3 }, 3],
    [{ referrals: 3 }, 3],
    [{ referrals: 7, purchases: 0, shares: 0 }, 3],
  ];
  for (const [stats, level] of cases) assert.equal(geniusLevel(stats), level, JSON.stringify(stats));
  assert.equal(geniusLevel({ shares: "3", purchases: "1" }), 1);
  assert.deepEqual(REACH, {
    1: { purchases: 1, shares: 3, sharesAlone: true, purchasesNeedShares: false, referrals: 0 },
    2: { purchases: 2, shares: 3, sharesAlone: false, purchasesNeedShares: true, referrals: 1 },
    3: { purchases: 5, shares: 3, sharesAlone: false, purchasesNeedShares: true, referrals: 3 },
  });
  assert.deepEqual(DISCOUNTS, { 1: 10, 2: 15, 3: 20 });
  assert.equal(levelOfDiscount(10), 1);
  assert.equal(levelOfDiscount(20), 3);
  assert.equal(levelOfDiscount(12), 0);
});

test("manutenção é mais fácil que o caminho para alcançar", () => {
  assert.deepEqual(KEEP, {
    1: { purchases: 1, shares: 1, sharesAlone: true, purchasesNeedShares: false, referrals: 0 },
    2: { purchases: 1, shares: 1, sharesAlone: false, purchasesNeedShares: true, referrals: 1 },
    3: { purchases: 2, shares: 1, sharesAlone: false, purchasesNeedShares: true, referrals: 2 },
  });
  assert.equal(keepLevel(1, { shares: 1 }), true);
  assert.equal(keepLevel(1, { purchases: 1 }), true);
  assert.equal(keepLevel(1, {}), false);
  assert.equal(keepLevel(1, { referrals: 9 }), false, "indicação sozinha não mantém o nível 1");
  assert.equal(keepLevel(2, { purchases: 1, shares: 1 }), true);
  assert.equal(keepLevel(2, { purchases: 3 }), false, "nível 2 exige compartilhamento junto com as compras");
  assert.equal(keepLevel(2, { referrals: 1 }), true);
  assert.equal(keepLevel(3, { purchases: 2, shares: 1 }), true);
  assert.equal(keepLevel(3, { purchases: 1, shares: 9 }), false);
  assert.equal(keepLevel(3, { referrals: 1 }), false);
  assert.equal(keepLevel(3, { referrals: 2 }), true);
  assert.equal(keepLevel(0, { purchases: 9, shares: 9 }), false);
});

test("próximo nível e manutenção informam o que falta", () => {
  assert.deepEqual(nextLevel(0, { shares: 1, purchases: 0, referrals: 0 }), {
    level: 1,
    discount: 10,
    shares: { have: 1, need: 3 },
    purchases: { have: 0, need: 1, needsShares: false },
    referrals: { have: 0, need: 0 },
  });
  assert.deepEqual(nextLevel(1, { shares: 3, purchases: 1, referrals: 0 }), {
    level: 2,
    discount: 15,
    shares: { have: 3, need: 3 },
    purchases: { have: 1, need: 2, needsShares: true },
    referrals: { have: 0, need: 1 },
  });
  assert.equal(nextLevel(2, {}).purchases.need, 5);
  assert.equal(nextLevel(3, {}), null);
  assert.deepEqual(keepProgress(2, { shares: 0, purchases: 1, referrals: 0 }), {
    level: 2,
    shares: { have: 0, need: 1 },
    purchases: { have: 1, need: 1, needsShares: true },
    referrals: { have: 0, need: 1 },
  });
  assert.equal(keepProgress(0, {}), null);
});

test("preço: cupom Genius soma com Pix ou Cripto sem erro de arredondamento", () => {
  close(priceBreakdown(100, { couponPercent: 10, method: "pix_cora" }), { subtotal: 100, coupon: 10, afterCoupon: 90, payment: 4.5, total: 85.5 }, "100/10/pix");
  close(priceBreakdown(79.9, { couponPercent: 15, method: "pix_cora" }), { subtotal: 79.9, coupon: 11.99, afterCoupon: 67.91, payment: 3.4, total: 64.51 }, "79.90/15/pix");
  close(priceBreakdown(79.9, { couponPercent: 15, method: "crypto_nowpayments" }), { coupon: 11.99, payment: 3.4, total: 64.51 }, "79.90/15/cripto");
  close(priceBreakdown(199.9, { method: "pix_cora" }), { coupon: 0, payment: 10, total: 189.9 }, "199.90/0/pix");
  close(priceBreakdown(199.9, { method: "infinitepay" }), { coupon: 0, payment: 0, total: 199.9 }, "199.90/0/cartao");
  close(priceBreakdown(259.99, { couponPercent: 20, method: "pix_cora" }), { coupon: 52, afterCoupon: 207.99, payment: 10.4, total: 197.59 }, "259.99/20/pix");
  close(priceBreakdown(300, { couponPercent: 150 }), { coupon: 300, total: 0 }, "cupom limitado a 100");
  close(priceBreakdown("abc", { couponPercent: "x" }), { subtotal: 0, coupon: 0, payment: 0, total: 0 }, "entradas inválidas");
  close(priceBreakdown(79.9, { couponPercent: 10 }), { coupon: 7.99, payment: 0, total: 71.91 }, "79.90/10/cartao");
});

test("códigos: normaliza referral e cupom", () => {
  assert.equal(normalizeReferral(" ABCD2345 "), "abcd2345");
  assert.equal(normalizeReferral("abcd234"), "");
  assert.equal(normalizeReferral("abcd1o5z"), "");
  assert.equal(normalizeReferral(null), "");
  assert.equal(normalizeCoupon("genius abcd2345"), "GENIUS-ABCD2345");
  assert.equal(normalizeCoupon("  Genius-Abcd2345 "), "GENIUS-ABCD2345");
  assert.equal(normalizeCoupon("GENIUS-ABCD234"), "");
  assert.equal(normalizeCoupon("GENIUS-ABCDIO5Z"), "");
  assert.equal(normalizeCoupon(42), "");
});
