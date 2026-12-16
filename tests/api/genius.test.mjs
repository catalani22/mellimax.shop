import test from "node:test";
import assert from "node:assert/strict";
import { createSession } from "../../functions/api/_lib/auth.js";
import { addMonths, burnCoupon, shareSettings } from "../../functions/api/_lib/genius.js";
import { SECRET, cpfFrom, get, member, post, sessionOf, setup } from "../helpers/harness.mjs";

const register = await member("../../functions/api/auth/register.js");
const trackClick = await member("../../functions/api/genius/track-click.js");
const shareStart = await member("../../functions/api/genius/share.js");
const shareComplete = await member("../../functions/api/genius/share/complete.js");
const summary = await member("../../functions/api/genius/summary.js");
const validate = await member("../../functions/api/genius/validate-coupon.js");

const FAST = { SHARE_MIN_SECONDS: "0" };
const stamp = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const month = (value) => String(value).slice(0, 7);

const product = (env, id, active = 1) =>
  env.DB.prepare("INSERT INTO products (id, sku, aliexpress_item_id, slug, title, cost_brl, price_brl, pix_price_brl, active) VALUES (?, ?, ?, ?, ?, 20, 100, 95, ?)")
    .bind(id, `SKU-${id}`, `AE-${id}`, `produto-${id}`, `Produto ${id}`, active)
    .run();

const signup = async (env, seed, overrides = {}) => {
  const response = await register({
    request: post("/api/auth/register", { name: `Cliente ${seed}`, email: `cliente${seed}@example.com`, cpf: cpfFrom(seed), password: "senha-forte-123", ...overrides }),
    env,
  });
  assert.equal(response.status, 201, JSON.stringify(overrides));
  const data = await response.json();
  await env.DB.prepare("UPDATE users SET created_at = datetime('now', '-1 minute') WHERE id = ?").bind(data.user.id).run();
  return { id: data.user.id, code: data.user.referral_code, cpf: cpfFrom(seed), cookie: sessionOf(response) };
};

const withSession = (user, headers = {}) => ({ cookie: user.cookie, headers: { "CF-Connecting-IP": `203.0.113.${user.id}`, ...headers } });
const start = (env, user, productId, network) => shareStart({ request: post("/api/genius/share", { productId, network }, withSession(user)), env });
const complete = (env, user, ticket) => shareComplete({ request: post("/api/genius/share/complete", { ticket }, withSession(user)), env });
const counted = async (env, user, productId, network) => {
  const begun = await start(env, user, productId, network);
  assert.equal(begun.status, 200, await begun.clone().text());
  const done = await complete(env, user, (await begun.json()).ticket);
  assert.equal(done.status, 200, await done.clone().text());
  return done.json();
};
const genius = async (env, user) => {
  const response = await summary({ request: get("/api/genius/summary", withSession(user)), env });
  assert.equal(response.status, 200);
  return response.json();
};
const clicks = (env, code, headers = {}, deviceId = "", productId = 0) =>
  trackClick({
    request: post("/api/genius/track-click", { code, ...(deviceId ? { deviceId } : {}), ...(productId ? { productId } : {}) }, { headers }),
    env,
  });
const order = (env, user, status = "paid") =>
  env.DB.prepare("INSERT INTO orders (user_id, cpf, status, paid_at, total_brl) VALUES (?, ?, ?, datetime('now'), 100)").bind(user.id, user.cpf, status).run();
const unlockThree = async (env, user) => {
  let last;
  for (const network of ["whatsapp", "facebook", "x"]) last = await counted(env, user, 1, network);
  return last;
};
const accountRow = (env, user) => env.DB.prepare("SELECT genius_level, genius_expires_at, genius_since FROM users WHERE id = ?").bind(user.id).first();
const events = async (env, user) => (await env.DB.prepare("SELECT event FROM coupon_events WHERE user_id = ? ORDER BY id").bind(user.id).all()).results.map((row) => row.event);
const checkCoupon = async (env, user, code, cpf = user.cpf) => {
  const response = await validate({ request: post("/api/genius/validate-coupon", { code, cpf }, withSession(user)), env });
  assert.equal(response.status, 200);
  return response.json();
};

test("track-click: conta uma vez por aparelho e dia, ignora o dono e códigos inválidos", async () => {
  const env = setup();
  const owner = await signup(env, 1);
  const clicksOf = async () => (await env.DB.prepare("SELECT referral_clicks FROM users WHERE id = ?").bind(owner.id).first()).referral_clicks;
  const ip = { "CF-Connecting-IP": "203.0.113.50" };

  let queries = env.DB.queries;
  assert.equal((await clicks(env, "invalido", ip)).status, 200);
  assert.equal((await clicks(env, null, ip)).status, 200);
  assert.equal(env.DB.queries, queries, "código fora do formato não consulta o banco");
  assert.equal((await clicks(env, "zzzzzzz2", ip)).status, 200);
  assert.equal(env.DB.queries, queries + 1, "código desconhecido responde ok sem revelar nada");
  assert.equal(await clicksOf(), 0);

  assert.equal((await clicks(env, owner.code, ip, "a".repeat(32))).status, 200);
  assert.equal(await clicksOf(), 1);
  await clicks(env, owner.code, ip, "a".repeat(32));
  assert.equal(await clicksOf(), 1, "mesmo aparelho e dia não conta de novo");
  await clicks(env, owner.code, ip, "b".repeat(32));
  assert.equal(await clicksOf(), 2, "outro aparelho conta");
  await clicks(env, owner.code, { "CF-Connecting-IP": "203.0.113.51" }, "a".repeat(32));
  assert.equal(await clicksOf(), 3, "outro IP conta");
  await clicks(env, owner.code.toUpperCase(), ip, "c".repeat(32));
  assert.equal(await clicksOf(), 4, "código em maiúsculas é aceito");

  queries = env.DB.queries;
  await clicks(env, owner.code, { ...ip, Cookie: owner.cookie }, "d".repeat(32));
  assert.equal(await clicksOf(), 4, "clique do próprio dono não conta");
  assert.equal(env.DB.queries - queries, 2, "clique do dono só consulta o dono e nada grava");
  assert.equal((await clicks(env, owner.code, { ...ip, Origin: "https://evil.example" })).status, 403);
  assert.equal(
    (await trackClick({ request: new Request("https://mellimax.shop/api/genius/track-click", { method: "POST", headers: { "Content-Type": "text/plain" }, body: "x" }), env })).status,
    415,
  );
  assert.equal((await genius(env, owner)).clicks, 4);
});

test("track-click: alimenta o contador do produto compartilhado e respeita o teto por IP", async () => {
  const env = setup(FAST);
  await product(env, 1);
  await product(env, 2);
  const owner = await signup(env, 1);
  await counted(env, owner, 1, "whatsapp");
  const ip = { "CF-Connecting-IP": "198.51.100.9" };
  await clicks(env, owner.code, ip, "1".repeat(32), 2);
  await clicks(env, owner.code, ip, "2".repeat(32), 999);
  assert.deepEqual(await env.DB.prepare("SELECT clicks FROM shares WHERE user_id = ?").bind(owner.id).first(), { clicks: 0 }, "produto não compartilhado não tem contador");
  await clicks(env, owner.code, ip, "3".repeat(32), 1);
  assert.deepEqual(await env.DB.prepare("SELECT clicks FROM shares WHERE user_id = ?").bind(owner.id).first(), { clicks: 1 });
  for (let i = 4; i < 60; i++) await clicks(env, owner.code, ip, i.toString(16).padStart(32, "0"));
  assert.equal((await env.DB.prepare("SELECT referral_clicks FROM users WHERE id = ?").bind(owner.id).first()).referral_clicks, 50, "no máximo 50 cliques por IP por dia");
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM referral_clicks").first()).total, 50);
  await env.DB.prepare("UPDATE referral_clicks SET created_at = datetime('now', '-3 days') WHERE owner_user_id = ?").bind(owner.id).run();
  await clicks(env, owner.code, ip, "a".repeat(32));
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM referral_clicks").first()).total, 1, "registros antigos são apagados");
});

test("fluxo de compartilhamento: só conta depois da espera mínima e uma vez por rede e produto", async () => {
  const env = setup();
  await product(env, 1);
  await product(env, 3, 0);
  const user = await signup(env, 10);
  let queries = env.DB.queries;
  assert.equal((await shareStart({ request: post("/api/genius/share", { productId: 1, network: "whatsapp" }), env })).status, 401);
  assert.equal((await shareComplete({ request: post("/api/genius/share/complete", { ticket: "a".repeat(32) }), env })).status, 401);
  assert.equal(env.DB.queries, queries, "anônimo não consulta o banco");

  const bad = [
    [{ productId: 1, network: "orkut" }, 400],
    [{ productId: 1, network: "" }, 400],
    [{ productId: 0, network: "whatsapp" }, 400],
    [{ productId: "1", network: "whatsapp" }, 400],
    [{ network: "whatsapp" }, 400],
    [{ productId: 3, network: "whatsapp" }, 404],
    [{ productId: 99, network: "whatsapp" }, 404],
  ];
  for (const [body, status] of bad) {
    const response = await shareStart({ request: post("/api/genius/share", body, withSession(user)), env });
    assert.equal(response.status, status, JSON.stringify(body));
  }
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM share_flows").first()).total, 0);

  const begun = await start(env, user, 1, "WhatsApp ");
  assert.equal(begun.status, 200);
  assert.equal(begun.headers.get("cache-control"), "no-store");
  const { ticket, waitSeconds } = await begun.json();
  assert.match(ticket, /^[a-f0-9]{32}$/);
  assert.equal(waitSeconds, 12);

  const early = await complete(env, user, ticket);
  assert.equal(early.status, 409, "concluir antes da espera mínima é recusado");
  assert.ok(Number(early.headers.get("retry-after")) > 0);
  const stacked = await start(env, user, 1, "facebook");
  assert.equal(stacked.status, 429, "não começa outro fluxo antes de o anterior poder ser validado");
  assert.equal((await genius(env, user)).shares, 0, "fluxo pendente não conta");

  await env.DB.prepare("UPDATE share_flows SET started_at = datetime('now', '-13 seconds') WHERE user_id = ?").bind(user.id).run();

  const finish = async (network) => {
    const response = await start(env, user, 1, network);
    assert.equal(response.status, 200, await response.clone().text());
    const flow = (await response.json()).ticket;
    await env.DB.prepare("UPDATE share_flows SET started_at = datetime('now', '-13 seconds') WHERE token = ?").bind(flow).run();
    return complete(env, user, flow);
  };

  const first = await complete(env, user, ticket);
  assert.equal(first.status, 200, await first.clone().text());
  const firstData = await first.json();
  assert.deepEqual([firstData.counted, firstData.status, firstData.shares, firstData.level, firstData.coupon], [true, "validated", 1, 0, null]);
  const again = await complete(env, user, ticket);
  assert.equal(again.status, 200);
  const againData = await again.json();
  assert.deepEqual([againData.counted, againData.status, againData.shares], [true, "validated", 1], "repetir a conclusão devolve o mesmo resultado sem contar de novo");
  assert.equal((await (await finish("facebook")).json()).shares, 2);
  const third = await (await finish("x")).json();
  assert.equal(third.level, 1, "3 compartilhamentos validados liberam o nível 1");
  const duplicate = await (await finish("whatsapp")).json();
  assert.deepEqual([duplicate.counted, duplicate.status, duplicate.shares], [false, "duplicate", 3], "mesma rede e produto conta uma vez");

  assert.deepEqual(await env.DB.prepare("SELECT networks, validated FROM shares WHERE user_id = ? AND product_id = 1").bind(user.id).first(), { networks: "whatsapp,facebook,x", validated: 3 });
  assert.deepEqual((await env.DB.prepare("SELECT status, COUNT(*) AS total FROM share_flows GROUP BY status ORDER BY status").all()).results, [
    { status: "duplicate", total: 1 },
    { status: "validated", total: 3 },
  ]);

  const expiredTicket = (await (await start(env, user, 1, "telegram")).json()).ticket;
  await env.DB.prepare("UPDATE share_flows SET started_at = datetime('now', '-25 hours') WHERE token = ?").bind(expiredTicket).run();
  assert.equal((await complete(env, user, expiredTicket)).status, 410, "fluxo com mais de 24 horas expira");
  assert.equal((await env.DB.prepare("SELECT status FROM share_flows WHERE token = ?").bind(expiredTicket).first()).status, "expired");
  assert.equal((await complete(env, user, "0".repeat(32))).status, 404);
  assert.equal((await complete(env, user, "lixo")).status, 404);
  const other = await signup(env, 11);
  const foreign = (await (await start(env, other, 1, "whatsapp")).json()).ticket;
  await env.DB.prepare("UPDATE share_flows SET started_at = datetime('now', '-13 seconds') WHERE token = ?").bind(foreign).run();
  assert.equal((await complete(env, user, foreign)).status, 404, "fluxo de outra conta não é aceito");
});

test("configuração da espera mínima tem padrão seguro e limites", () => {
  assert.deepEqual(shareSettings({}), { minSeconds: 12, maxHours: 24 });
  assert.equal(shareSettings({ SHARE_MIN_SECONDS: "0" }).minSeconds, 0);
  assert.equal(shareSettings({ SHARE_MIN_SECONDS: "15" }).minSeconds, 15);
  assert.equal(shareSettings({ SHARE_MIN_SECONDS: "999" }).minSeconds, 120);
  assert.equal(shareSettings({ SHARE_MIN_SECONDS: "-5" }).minSeconds, 0);
  assert.equal(shareSettings({ SHARE_MIN_SECONDS: "abc" }).minSeconds, 12);
  assert.equal(shareSettings({ SHARE_MIN_SECONDS: "" }).minSeconds, 12);
  assert.equal(addMonths("2026-01-31 10:20:30", 12), "2027-01-31 10:20:30");
  assert.equal(addMonths("2026-12-04 12:34:56", 12), "2027-12-04 12:34:56");
  assert.equal(addMonths("2026-01-31 00:00:00", 1), "2026-02-28 00:00:00");
  assert.equal(addMonths("2024-01-31 00:00:00", 1), "2024-02-29 00:00:00");
});

test("Nível 1 vale 12 meses a partir do dia em que é alcançado e o cupom vale no período todo", async () => {
  const env = setup(FAST);
  await product(env, 1);
  await product(env, 2);
  const user = await signup(env, 20);
  const startState = await genius(env, user);
  assert.deepEqual([startState.level, startState.discountPercent, startState.validUntil, startState.coupon, startState.keep, startState.shared], [0, 0, "", null, null, []]);
  assert.deepEqual(startState.next, { level: 1, discount: 10, shares: { have: 0, need: 3 }, purchases: { have: 0, need: 1, needsShares: false }, referrals: { have: 0, need: 0 } });
  assert.equal(startState.referral.url, `https://mellimax.shop/?ref=${user.code}`);
  assert.deepEqual([startState.shares, startState.purchases, startState.clicks, startState.referrals.registered, startState.referrals.converted], [0, 0, 0, 0, 0]);

  await counted(env, user, 1, "whatsapp");
  await clicks(env, user.code, { "CF-Connecting-IP": "198.51.100.20" }, "f".repeat(32), 1);
  const progress = await genius(env, user);
  assert.deepEqual([progress.shares, progress.clicks, progress.level, progress.next.shares.have], [1, 1, 0, 1]);

  const third = await unlockThree(env, user);
  const state = await genius(env, user);
  const row = await accountRow(env, user);
  assert.deepEqual([state.level, state.discountPercent, state.shares, row.genius_level], [1, 10, 3, 1]);
  assert.equal(month(state.validUntil), month(addMonths(stamp(), 12)), "validade de 12 meses");
  assert.equal(state.validUntil, row.genius_expires_at);
  assert.match(third.newCoupon.code, /^GENIUS-[A-HJ-KM-NP-Z2-9]{8}$/);
  assert.equal(state.coupon.code, third.newCoupon.code);
  assert.deepEqual([state.coupon.status, state.coupon.timesUsed, state.coupon.expiresAt], ["active", 0, state.validUntil]);
  assert.deepEqual(await env.DB.prepare("SELECT max_uses, used_count, cpf FROM coupons_genius WHERE code = ?").bind(state.coupon.code).first(), { max_uses: 999, used_count: 0, cpf: user.cpf });
  assert.deepEqual(state.next, { level: 2, discount: 15, shares: { have: 3, need: 3 }, purchases: { have: 0, need: 2, needsShares: true }, referrals: { have: 0, need: 1 } }, "os 3 compartilhamentos já valem para o nível 2, que pede 2 compras");
  assert.deepEqual(state.keep, { level: 1, shares: { have: 0, need: 1 }, purchases: { have: 0, need: 1, needsShares: false }, referrals: { have: 0, need: 0 } });
  assert.deepEqual(await events(env, user), ["issued"]);
  assert.deepEqual(
    state.shared.map((item) => [item.productId, item.title, item.networks.join("+"), item.validated, item.clicks]),
    [[1, "Produto 1", "whatsapp+facebook+x", 3, 1]],
  );

  const extra = await counted(env, user, 2, "telegram");
  assert.deepEqual([extra.shares, extra.level, extra.newCoupon, extra.coupon.code], [4, 1, null, state.coupon.code], "não emite outro cupom no mesmo nível");

  let daily = null;
  for (let i = 0; i < 40 && daily?.status !== 429; i++) daily = await start(env, user, 1, "whatsapp");
  assert.equal(daily.status, 429);
  assert.match((await daily.json()).error, /Limite diário/);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM share_flows WHERE user_id = ?").bind(user.id).first()).total, 30);
});

test("compras sobem o nível; o cupom vale em todas as compras e troca ao subir de nível", async () => {
  const env = setup(FAST);
  await product(env, 1);
  const buyer = await signup(env, 30);
  await order(env, buyer);
  let state = await genius(env, buyer);
  assert.deepEqual([state.level, state.purchases, state.coupon.discountPercent, state.keep.purchases.have], [1, 1, 10, 0], "1ª compra aprovada libera o nível 1 e a contagem da manutenção começa agora");
  assert.equal(month(state.validUntil), month(addMonths(stamp(), 12)));
  const firstCode = state.coupon.code;

  assert.equal(await burnCoupon(env.DB, firstCode, buyer.id, 41), true);
  assert.equal(await burnCoupon(env.DB, firstCode, buyer.id, 42), true, "cupom continua valendo no período");
  state = await genius(env, buyer);
  assert.deepEqual([state.coupon.status, state.coupon.timesUsed], ["active", 2]);
  assert.equal((await checkCoupon(env, buyer, firstCode)).valid, true);
  assert.deepEqual(await events(env, buyer), ["issued", "used", "used", "validated"]);

  await env.DB.prepare("UPDATE users SET genius_since = datetime('now', '-1 hour') WHERE id = ?").bind(buyer.id).run();
  await order(env, buyer, "awaiting_payment");
  await order(env, buyer, "cancelled");
  await order(env, buyer);
  state = await genius(env, buyer);
  assert.equal(state.level, 1, "2 compras sem os 3 compartilhamentos ficam no nível 1");
  assert.deepEqual([state.purchases, state.level], [2, 1], "pedidos não pagos não contam");

  await unlockThree(env, buyer);
  state = await genius(env, buyer);
  assert.deepEqual([state.level, state.coupon.discountPercent, state.purchases, state.shares], [2, 15, 2, 3], "2 compras com os 3 compartilhamentos sobem para o nível 2");
  assert.notEqual(state.coupon.code, firstCode);
  assert.deepEqual(
    state.coupons.map((coupon) => [coupon.discountPercent, coupon.status]),
    [
      [15, "active"],
      [10, "replaced"],
    ],
  );
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM coupons_genius WHERE user_id = ? AND active = 1").bind(buyer.id).first()).total, 1);

  await env.DB.prepare("UPDATE users SET genius_since = datetime('now', '-1 hour') WHERE id = ?").bind(buyer.id).run();
  for (let i = 0; i < 3; i++) await order(env, buyer);
  state = await genius(env, buyer);
  assert.deepEqual([state.purchases, state.level, state.coupon.discountPercent, state.next], [5, 3, 20, null]);
  assert.deepEqual(
    state.coupons.map((coupon) => coupon.status),
    ["active", "replaced", "replaced"],
  );
  assert.equal(month(state.validUntil), month(addMonths(stamp(), 12)), "cada nível alcançado reinicia os 12 meses");
  assert.equal((await checkCoupon(env, buyer, firstCode)).valid, false, "cupom substituído não vale mais");
  assert.deepEqual(await events(env, buyer), ["issued", "used", "used", "validated", "replaced", "issued", "replaced", "issued"]);
});

test("sem manutenção o nível expira e o cupom cai junto; com manutenção renova por mais 12 meses", async () => {
  const env = setup(FAST);
  await product(env, 1);
  const lazy = await signup(env, 40);
  await unlockThree(env, lazy);
  const lazyCoupon = (await genius(env, lazy)).coupon.code;
  await env.DB.prepare("UPDATE users SET genius_since = datetime('now', '-13 months'), genius_granted_at = datetime('now', '-13 months'), genius_expires_at = datetime('now', '-1 month') WHERE id = ?").bind(lazy.id).run();
  await env.DB.prepare("UPDATE coupons_genius SET expires_at = datetime('now', '-1 month') WHERE user_id = ?").bind(lazy.id).run();
  await env.DB.prepare("UPDATE share_flows SET completed_at = datetime('now', '-13 months'), started_at = datetime('now', '-13 months') WHERE user_id = ?").bind(lazy.id).run();

  let state = await genius(env, lazy);
  assert.deepEqual([state.level, state.coupon, state.validUntil], [0, null, ""], "sem atividade no período o nível cai");
  assert.equal(state.coupons[0].status, "expired", "o cupom cai junto com o nível");
  assert.equal((await checkCoupon(env, lazy, lazyCoupon)).valid, false);
  const lazyRow = await accountRow(env, lazy);
  assert.deepEqual([lazyRow.genius_level, lazyRow.genius_expires_at, month(lazyRow.genius_since)], [0, null, month(addMonths(stamp(), -1))], "nova contagem começa na data em que o nível expirou");
  assert.ok((await events(env, lazy)).includes("expired_with_level"));

  const keeper = await signup(env, 41);
  await unlockThree(env, keeper);
  const keeperCoupon = (await genius(env, keeper)).coupon.code;
  await counted(env, keeper, 1, "telegram");
  await env.DB.prepare("UPDATE share_flows SET completed_at = datetime('now', '-13 months'), started_at = datetime('now', '-13 months') WHERE user_id = ? AND network <> 'telegram'").bind(keeper.id).run();
  await env.DB.prepare("UPDATE share_flows SET completed_at = datetime('now', '-2 months') WHERE user_id = ? AND network = 'telegram'").bind(keeper.id).run();
  await env.DB.prepare("UPDATE users SET genius_since = datetime('now', '-13 months'), genius_granted_at = datetime('now', '-13 months'), genius_expires_at = datetime('now', '-1 month') WHERE id = ?").bind(keeper.id).run();

  state = await genius(env, keeper);
  assert.deepEqual([state.level, state.coupon.status, state.coupon.code], [1, "active", keeperCoupon], "1 compartilhamento no período mantém o nível 1");
  assert.equal(month(state.validUntil), month(addMonths(stamp(), 11)), "renova por 12 meses contados do fim do período anterior");
  assert.equal(state.coupon.expiresAt, state.validUntil, "cupom acompanha a nova validade");
  const keeperRow = await accountRow(env, keeper);
  assert.deepEqual([keeperRow.genius_level, month(keeperRow.genius_since)], [1, month(addMonths(stamp(), -1))]);
  assert.deepEqual(await events(env, keeper), ["issued", "renewed"]);

  await env.DB.prepare("UPDATE users SET genius_expires_at = datetime('now', '-1 day') WHERE id = ?").bind(keeper.id).run();
  state = await genius(env, keeper);
  assert.deepEqual([state.level, state.coupon, state.coupons[0].status], [0, null, "expired"], "um segundo período sem atividade derruba o nível");
});

test("indicação convertida conta quando o indicado tem compra aprovada", async () => {
  const env = setup(FAST);
  await product(env, 1);
  const owner = await signup(env, 50);
  const friend1 = await signup(env, 51, { ref: ` ${owner.code.toUpperCase()} ` });
  const friend2 = await signup(env, 52, { ref: owner.code });
  const friend3 = await signup(env, 53, { ref: "naoexiste" });
  const friend4 = await signup(env, 54, { ref: "abc" });
  const referrerOf = async (id) => (await env.DB.prepare("SELECT referred_by_user_id AS ref FROM users WHERE id = ?").bind(id).first()).ref;
  assert.equal(await referrerOf(friend1.id), owner.id, "código em maiúsculas e com espaço é aceito");
  assert.equal(await referrerOf(friend2.id), owner.id);
  assert.equal(await referrerOf(friend3.id), null);
  assert.equal(await referrerOf(friend4.id), null);
  assert.equal(await referrerOf(owner.id), null);

  let state = await genius(env, owner);
  assert.deepEqual([state.referrals.registered, state.referrals.converted, state.level], [2, 0, 0]);

  await order(env, friend1, "awaiting_payment");
  state = await genius(env, owner);
  assert.deepEqual([state.referrals.converted, state.level], [0, 0], "pedido não pago não converte");

  await order(env, friend1);
  await order(env, friend1);
  await order(env, friend2);
  state = await genius(env, owner);
  assert.deepEqual([state.referrals.registered, state.referrals.converted, state.level, state.coupon.discountPercent, state.keep.referrals.have], [2, 2, 2, 15, 0], "1 indicação convertida libera o nível 2 e a manutenção só conta o que vier depois");

  const friend5 = await signup(env, 55, { ref: owner.code });
  await order(env, friend5);
  state = await genius(env, owner);
  assert.deepEqual([state.level, state.coupon.discountPercent, state.next, state.keep], [
    3,
    20,
    null,
    { level: 3, shares: { have: 0, need: 1 }, purchases: { have: 0, need: 2, needsShares: true }, referrals: { have: 0, need: 2 } },
  ]);
});

test("validate-coupon: exige CPF do dono, não gasta o cupom e não aceita cupom esgotado", async () => {
  const env = setup(FAST);
  await product(env, 1);
  const owner = await signup(env, 60);
  const other = await signup(env, 61);
  await unlockThree(env, owner);
  const { code } = (await genius(env, owner)).coupon;

  assert.equal((await validate({ request: post("/api/genius/validate-coupon", { code, cpf: owner.cpf }), env })).status, 401);
  assert.match((await checkCoupon(env, owner, code, "11144477735")).reason, /CPF da sua conta/);
  assert.match((await checkCoupon(env, owner, "GENIUS-ZZZZZZZZ", owner.cpf)).reason, /inválido/);
  assert.match((await checkCoupon(env, owner, "", owner.cpf)).reason, /inválido/);
  assert.match((await checkCoupon(env, other, code, other.cpf)).reason, /outra conta/);
  const digits = owner.cpf;
  const ok = await checkCoupon(env, owner, `genius ${code.slice(7)}`, `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`);
  assert.deepEqual(ok, { valid: true, code, discountPercent: 10, level: 1, validUntil: (await genius(env, owner)).validUntil }, "aceita minúsculas e CPF mascarado");
  assert.deepEqual(await env.DB.prepare("SELECT used_count, used_at FROM coupons_genius WHERE code = ?").bind(code).first(), { used_count: 0, used_at: null }, "validar não gasta o cupom");
  assert.deepEqual(await events(env, owner), ["issued", "validated"]);

  assert.equal(await burnCoupon(env.DB, code, other.id), false, "outro usuário não consegue usar");
  await env.DB.prepare("UPDATE coupons_genius SET max_uses = 1, used_count = 1 WHERE code = ?").bind(code).run();
  assert.equal(await burnCoupon(env.DB, code, owner.id), false, "cupom esgotado não é usado de novo");
  assert.match((await checkCoupon(env, owner, code, owner.cpf)).reason, /já foi usado/);
  await env.DB.prepare("UPDATE coupons_genius SET expires_at = datetime('now', '-1 second') WHERE code = ?").bind(code).run();
  const after = await genius(env, owner);
  assert.deepEqual([after.coupons.find((item) => item.code === code).status, after.level, after.coupon.status], ["expired", 1, "active"], "cupom vencido no meio do nível é trocado por um novo do mesmo nível");
  assert.notEqual(after.coupon.code, code);
});

test("cupom liberado sem CPF só vale depois que a conta tem CPF", async () => {
  const env = setup(FAST);
  await env.DB.prepare("INSERT INTO users (email, name, google_id, referral_code, created_at) VALUES ('google@example.com', 'Ana Google', 'g-1', 'codgoog1', datetime('now', '-1 minute'))").run();
  const id = (await env.DB.prepare("SELECT id, token_version FROM users WHERE google_id = 'g-1'").first()).id;
  const google = { id, cpf: "", cookie: `mm_session=${await createSession(SECRET, id, 0)}` };
  await order(env, google);

  const state = await genius(env, google);
  assert.equal(state.coupon.discountPercent, 10, "conta Google sem CPF também recebe o cupom");
  const { code } = state.coupon;
  assert.match((await checkCoupon(env, google, code, "52998224725")).reason, /CPF da sua conta/, "CPF diferente da conta é recusado");
  assert.match((await checkCoupon(env, google, code, "")).reason, /CPF da sua conta/, "conta sem CPF não aplica o cupom");

  await env.DB.prepare("UPDATE users SET cpf = ? WHERE id = ?").bind(cpfFrom(70), id).run();
  assert.equal((await checkCoupon(env, google, code, cpfFrom(70))).valid, true);
  await env.DB.prepare("UPDATE coupons_genius SET cpf = ? WHERE code = ?").bind(cpfFrom(71), code).run();
  assert.match((await checkCoupon(env, google, code, cpfFrom(70))).reason, /outro CPF/, "cupom emitido para outro CPF é recusado");
});
