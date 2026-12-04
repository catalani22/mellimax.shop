import test from "node:test";
import assert from "node:assert/strict";
import { createSession } from "../../functions/api/_lib/auth.js";
import { burnCoupon } from "../../functions/api/_lib/genius.js";
import { SECRET, cpfFrom, get, member, post, sessionOf, setup } from "../helpers/harness.mjs";

const register = await member("../../functions/api/auth/register.js");
const trackClick = await member("../../functions/api/genius/track-click.js");
const share = await member("../../functions/api/genius/share.js");
const summary = await member("../../functions/api/genius/summary.js");
const validate = await member("../../functions/api/genius/validate-coupon.js");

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
  return { id: data.user.id, code: data.user.referral_code, cpf: cpfFrom(seed), cookie: sessionOf(response) };
};

const withSession = (user, headers = {}) => ({ cookie: user.cookie, headers: { "CF-Connecting-IP": `203.0.113.${user.id}`, ...headers } });
const shareProduct = (env, user, productId, network) => share({ request: post("/api/genius/share", { productId, network }, withSession(user)), env });
const sharesOf = async (env, user, productId, network) => {
  const response = await shareProduct(env, user, productId, network);
  assert.equal(response.status, 200, `${response.status} ${await response.clone().text()}`);
  return response.json();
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
const order = (env, user, status = "paid") => env.DB.prepare("INSERT INTO orders (user_id, cpf, status, total_brl) VALUES (?, ?, ?, 100)").bind(user.id, user.cpf, status).run();
const unlockThree = async (env, user) => {
  for (const network of ["whatsapp", "facebook", "x"]) await sharesOf(env, user, 1, network);
};
const account = async (env, seed) => {
  const row = await env.DB.prepare("SELECT id, cpf FROM users WHERE email = ?").bind(`cliente${seed}@example.com`).first();
  return row;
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
  const env = setup();
  await product(env, 1);
  await product(env, 2);
  const owner = await signup(env, 1);
  await sharesOf(env, owner, 1, "whatsapp");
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

test("share: autenticação, validação, dedupe por rede e produto, e libera o cupom de 10%", async () => {
  const env = setup();
  await product(env, 1);
  await product(env, 2);
  await product(env, 3, 0);
  const user = await signup(env, 10);
  let queries = env.DB.queries;
  assert.equal((await share({ request: post("/api/genius/share", { productId: 1, network: "whatsapp" }), env })).status, 401);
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
    const response = await share({ request: post("/api/genius/share", body, withSession(user)), env });
    assert.equal(response.status, status, JSON.stringify(body));
  }
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM shares").first()).total, 0);

  const first = await sharesOf(env, user, 1, "WhatsApp ");
  assert.equal(first.counted, true);
  assert.equal(first.shares, 1);
  assert.equal(first.level, 0);
  assert.equal(first.coupon, null);
  assert.equal(first.next.level, 1);
  const again = await sharesOf(env, user, 1, "whatsapp");
  assert.equal(again.counted, false, "mesma rede e produto conta uma vez");
  assert.equal(again.shares, 1);
  assert.equal((await sharesOf(env, user, 1, "facebook")).shares, 2);
  const third = await sharesOf(env, user, 1, "x");
  assert.equal(third.counted, true);
  assert.equal(third.level, 1);
  assert.match(third.newCoupon.code, /^GENIUS-[A-HJ-KM-NP-Z2-9]{8}$/);
  assert.equal(third.newCoupon.discountPercent, 10);
  assert.equal(third.coupon.code, third.newCoupon.code);
  assert.deepEqual(await env.DB.prepare("SELECT networks, validated, clicks, conversions FROM shares WHERE user_id = ? AND product_id = 1").bind(user.id).first(), {
    networks: "whatsapp,facebook,x",
    validated: 3,
    clicks: 0,
    conversions: 0,
  });
  assert.equal((await env.DB.prepare("SELECT genius_level FROM users WHERE id = ?").bind(user.id).first()).genius_level, 1);

  const extra = await sharesOf(env, user, 2, "telegram");
  assert.equal(extra.shares, 4);
  assert.equal(extra.level, 1);
  assert.equal(extra.newCoupon, null, "não emite outro cupom do mesmo nível");
  assert.equal(extra.coupon.code, third.coupon.code);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM shares").first()).total, 2);

  let throttled = null;
  for (let i = 0; i < 45 && throttled?.status !== 429; i++) {
    throttled = await share({ request: post("/api/genius/share", { productId: 1, network: "whatsapp" }, withSession(user)), env });
  }
  assert.equal(throttled.status, 429);
});

test("summary: nível, link de indicação, cliques, progresso e cupons", async () => {
  const env = setup();
  await product(env, 1);
  const owner = await signup(env, 20);
  const start = await genius(env, owner);
  assert.equal(start.level, 0);
  assert.equal(start.discountPercent, 0);
  assert.equal(start.coupon, null);
  assert.deepEqual(start.coupons, []);
  assert.deepEqual(start.next, { level: 1, discount: 10, shares: { have: 0, need: 3 }, purchases: { have: 0, need: 1 }, referrals: { have: 0, need: 0 } });
  assert.equal(start.referral.code, owner.code);
  assert.equal(start.referral.url, `https://mellimax.shop/?ref=${owner.code}`);
  assert.deepEqual([start.shares, start.purchases, start.clicks, start.referrals.registered, start.referrals.converted], [0, 0, 0, 0, 0]);

  await sharesOf(env, owner, 1, "whatsapp");
  await clicks(env, owner.code, { "CF-Connecting-IP": "198.51.100.20" }, "f".repeat(32), 1);
  const progress = await genius(env, owner);
  assert.deepEqual([progress.shares, progress.clicks, progress.level, progress.next.shares.have], [1, 1, 0, 1]);

  await sharesOf(env, owner, 1, "facebook");
  await sharesOf(env, owner, 1, "x");
  const done = await genius(env, owner);
  assert.equal(done.level, 1);
  assert.equal(done.discountPercent, 10);
  assert.equal(done.coupon.status, "active");
  assert.equal(done.coupon.usesLeft, 1);
  assert.equal(done.coupons.length, 1);
  assert.deepEqual(done.next, { level: 2, discount: 15, shares: { have: 3, need: 3 }, purchases: { have: 0, need: 2 }, referrals: { have: 0, need: 1 } });
  assert.deepEqual(
    done.shared.map((item) => [item.productId, item.title, item.networks.join("+"), item.validated, item.clicks]),
    [[1, "Produto 1", "whatsapp+facebook+x", 3, 1]],
  );
  assert.deepEqual(start.shared, []);
});

test("compras sobem o nível, substituem o cupom anterior e o nível não volta", async () => {
  const env = setup();
  await product(env, 1);
  const buyer = await signup(env, 30);
  await order(env, buyer);
  let state = await genius(env, buyer);
  assert.equal(state.level, 1, "1ª compra aprovada libera o nível 1");
  assert.equal(state.purchases, 1);
  assert.equal(state.coupon.discountPercent, 10);
  const firstCode = state.coupon.code;

  await order(env, buyer);
  await order(env, buyer, "pending");
  await order(env, buyer, "cancelled");
  state = await genius(env, buyer);
  assert.deepEqual([state.purchases, state.level], [2, 1], "pedidos não pagos não contam e 2 compras sem os 3 compartilhamentos ficam no nível 1");

  await unlockThree(env, buyer);
  state = await genius(env, buyer);
  assert.equal(state.level, 2);
  assert.equal(state.coupon.discountPercent, 15);
  assert.notEqual(state.coupon.code, firstCode);
  assert.deepEqual(
    state.coupons.map((coupon) => [coupon.discountPercent, coupon.status]),
    [
      [15, "active"],
      [10, "replaced"],
    ],
  );
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS total FROM coupons_genius WHERE user_id = ? AND active = 1").bind(buyer.id).first()).total, 1);

  for (let i = 0; i < 3; i++) await order(env, buyer);
  state = await genius(env, buyer);
  assert.deepEqual([state.purchases, state.level, state.coupon.discountPercent, state.next], [5, 3, 20, null]);
  assert.deepEqual(
    state.coupons.map((coupon) => coupon.status),
    ["active", "replaced", "replaced"],
  );

  await env.DB.prepare("DELETE FROM orders WHERE user_id = ?").bind(buyer.id).run();
  state = await genius(env, buyer);
  assert.deepEqual([state.level, state.coupon.status], [3, "active"], "nível alcançado não volta atrás");
});

test("indicação convertida conta quando o indicado tem compra aprovada", async () => {
  const env = setup();
  await product(env, 1);
  const owner = await signup(env, 40);
  const friend1 = await signup(env, 41, { ref: ` ${owner.code.toUpperCase()} ` });
  const friend2 = await signup(env, 42, { ref: owner.code });
  const friend3 = await signup(env, 43, { ref: "naoexiste" });
  const friend4 = await signup(env, 44, { ref: "abc" });
  const referrerOf = async (id) => (await env.DB.prepare("SELECT referred_by_user_id AS ref FROM users WHERE id = ?").bind(id).first()).ref;
  assert.equal(await referrerOf(friend1.id), owner.id, "código em maiúsculas e com espaço é aceito");
  assert.equal(await referrerOf(friend2.id), owner.id);
  assert.equal(await referrerOf(friend3.id), null);
  assert.equal(await referrerOf(friend4.id), null);
  assert.equal(await referrerOf(owner.id), null);

  let state = await genius(env, owner);
  assert.deepEqual([state.referrals.registered, state.referrals.converted, state.level], [2, 0, 0]);

  await order(env, friend1, "pending");
  state = await genius(env, owner);
  assert.deepEqual([state.referrals.converted, state.level], [0, 0], "pedido não pago não converte");

  await order(env, friend1);
  await order(env, friend1);
  await order(env, friend2);
  state = await genius(env, owner);
  assert.deepEqual([state.referrals.registered, state.referrals.converted, state.level, state.coupon.discountPercent], [2, 2, 2, 15], "1 indicação convertida libera o nível 2");

  await signup(env, 45, { ref: owner.code });
  await order(env, await account(env, 45));
  state = await genius(env, owner);
  assert.deepEqual([state.level, state.coupon.discountPercent, state.next], [3, 20, null], "3 indicações convertidas liberam o VIP");
  assert.deepEqual(
    state.coupons.map((coupon) => [coupon.discountPercent, coupon.status]),
    [
      [20, "active"],
      [15, "replaced"],
    ],
  );
});

test("validate-coupon: exige CPF do dono, não queima antes do pagamento e é de uso único", async () => {
  const env = setup();
  await product(env, 1);
  const owner = await signup(env, 50);
  const other = await signup(env, 51);
  await unlockThree(env, owner);
  const { code } = (await genius(env, owner)).coupon;
  const check = async (user, body) => {
    const response = await validate({ request: post("/api/genius/validate-coupon", body, withSession(user)), env });
    assert.equal(response.status, 200);
    return response.json();
  };

  assert.equal((await validate({ request: post("/api/genius/validate-coupon", { code, cpf: owner.cpf }), env })).status, 401);
  assert.match((await check(owner, { code, cpf: "11144477735" })).reason, /CPF da sua conta/);
  assert.match((await check(owner, { code: "GENIUS-ZZZZZZZZ", cpf: owner.cpf })).reason, /inválido/);
  assert.match((await check(owner, { code: "", cpf: owner.cpf })).reason, /inválido/);
  assert.match((await check(other, { code, cpf: other.cpf })).reason, /outra conta/);
  assert.equal((await check(owner, { code: `genius ${code.slice(7)}`, cpf: owner.cpf })).valid, true, "aceita minúsculas e espaço no lugar do hífen");
  const ok = await check(owner, { code, cpf: owner.cpf });
  assert.deepEqual(ok, { valid: true, code, discountPercent: 10, level: 1, usesLeft: 1 });
  assert.deepEqual(await env.DB.prepare("SELECT active, used_count, used_at, cpf FROM coupons_genius WHERE code = ?").bind(code).first(), {
    active: 1,
    used_count: 0,
    used_at: null,
    cpf: owner.cpf,
  }, "validar não queima o cupom");

  assert.equal(await burnCoupon(env.DB, code, other.id), false, "outro usuário não consegue queimar");
  assert.equal(await burnCoupon(env.DB, code, owner.id), true);
  assert.equal(await burnCoupon(env.DB, code, owner.id), false, "segundo uso é recusado");
  assert.match((await check(owner, { code, cpf: owner.cpf })).reason, /já foi usado/);

  const after = await genius(env, owner);
  assert.equal(after.coupon, null, "cupom usado não dá outro do mesmo nível");
  assert.equal(after.coupons.length, 1);
  assert.deepEqual([after.coupons[0].code, after.coupons[0].status, after.coupons[0].usesLeft, after.level], [code, "used", 0, 1]);
  assert.ok(after.coupons[0].usedAt, "registra quando foi usado");
});

test("cupom liberado sem CPF só vale depois que a conta tem CPF", async () => {
  const env = setup();
  await env.DB.prepare("INSERT INTO users (email, name, google_id, referral_code) VALUES ('google@example.com', 'Ana Google', 'g-1', 'codgoog1')").run();
  const id = (await env.DB.prepare("SELECT id FROM users WHERE google_id = 'g-1'").first()).id;
  const google = { id, cpf: "", cookie: `mm_session=${await createSession(SECRET, id, 0)}` };
  await order(env, google);

  const state = await genius(env, google);
  assert.equal(state.coupon.discountPercent, 10, "conta Google sem CPF também recebe o cupom");
  const { code } = state.coupon;
  const check = async (cpf) => (await validate({ request: post("/api/genius/validate-coupon", { code, cpf }, withSession(google)), env })).json();
  assert.match((await check("52998224725")).reason, /CPF da sua conta/, "CPF diferente da conta é recusado");
  assert.match((await check("")).reason, /CPF da sua conta/, "conta sem CPF não aplica o cupom");

  await env.DB.prepare("UPDATE users SET cpf = ? WHERE id = ?").bind(cpfFrom(60), id).run();
  assert.equal((await check(cpfFrom(60))).valid, true);
  await env.DB.prepare("UPDATE coupons_genius SET cpf = ? WHERE code = ?").bind(cpfFrom(61), code).run();
  assert.match((await check(cpfFrom(60))).reason, /outro CPF/, "cupom emitido para outro CPF é recusado");
});
