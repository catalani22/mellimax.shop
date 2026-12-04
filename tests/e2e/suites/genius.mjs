import fs from "node:fs";
import path from "node:path";

export const title = "Programa Genius";

const ROOT = path.resolve(new URL("../../..", import.meta.url).pathname);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const cpfFrom = (seed) => {
  const base = String(100000000 + seed).slice(0, 9);
  const check = (value) => {
    let sum = 0;
    for (let i = 0; i < value.length; i++) sum += Number(value[i]) * (value.length + 1 - i);
    return ((sum * 10) % 11) % 10;
  };
  const first = check(base);
  return `${base}${first}${check(`${base}${first}`)}`;
};
const hasStatus = (text) => `(() => { const el = document.querySelector('[role="dialog"] [role="status"]'); return !!el && el.textContent.includes(${JSON.stringify(text)}); })()`;
const vitrine = "document.querySelectorAll('a[href^=\"/produto/\"]').length >= 20";

const api = async (base, method, pathname, body, cookie) => {
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json().catch(() => null) };
};
const sessionCookie = (response) => response.headers.getSetCookie().find((item) => item.startsWith("mm_session="))?.split(";")[0] ?? "";

export default async function run({ base, newPage, check, shots }) {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  const product = catalog.find((item) => item.id <= 60 && item.active && item.images.length >= 2);
  const productPath = `/produto/${product.slug}`;
  const account = async (seed, name) => {
    const response = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email: `genius${seed}@example.com`, cpf: cpfFrom(seed), password: "senha-forte-123" }),
    });
    return { status: response.status, data: await response.json(), cookie: sessionCookie(response) };
  };
  const summaryOf = async (cookie) => (await api(base, "GET", "/api/genius/summary", undefined, cookie)).data;

  const owner = await account(700, "Indicadora");
  const code = owner.data?.user?.referral_code ?? "";
  check("dono da indicação criado pela API", owner.status === 201 && /^[a-hjkmnp-z2-9]{8}$/.test(code), `${owner.status} ${JSON.stringify(owner.data).slice(0, 120)}`);
  const anonymous = await api(base, "GET", "/api/genius/summary");
  check("resumo Genius exige login (401)", anonymous.status === 401, anonymous.status);

  const visitor = await newPage({});
  await visitor.goto(`/?ref=${code.toUpperCase()}`);
  await visitor.waitFor(vitrine, { label: "vitrine aberta pelo link de indicação" });
  const stored = await visitor.evaluate("localStorage.getItem('mm_ref')");
  const storedCode = stored ? JSON.parse(stored).code : "";
  check("código de indicação fica salvo no navegador (validade de 30 dias)", storedCode === code, stored);
  check("parâmetro ref sai da barra de endereço", (await visitor.url()) === "/", await visitor.url());
  const tracked = `sessionStorage.getItem('mm_ref_click:${code}') === '1'`;
  await visitor.waitFor(tracked, { label: "controle de sessão do clique" });
  const trackCalls = (page) => page.apiCalls().filter((call) => call === "POST /api/genius/track-click").length;
  for (let i = 0; i < 50 && trackCalls(visitor) === 0; i++) await pause(200);
  check("chegar pelo link dispara exatamente 1 POST /api/genius/track-click", trackCalls(visitor) === 1, trackCalls(visitor));
  const extra = visitor.apiCalls().filter((call) => call !== "POST /api/genius/track-click");
  check("visitante anônimo pelo link não faz nenhuma outra chamada de API", extra.length === 0, extra.join(", "));
  await visitor.goto("/");
  await visitor.waitFor(vitrine, { label: "vitrine recarregada" });
  await pause(3500);
  check("recarregar a página não conta o clique de novo", trackCalls(visitor) === 1, trackCalls(visitor));
  let state = await summaryOf(owner.cookie);
  check("clique aparece no resumo de quem indicou", state?.clicks === 1 && state?.level === 0 && state?.coupon === null, JSON.stringify({ clicks: state?.clicks, level: state?.level }));

  const shared = await api(base, "POST", "/api/genius/share", { productId: product.id, network: "whatsapp" }, owner.cookie);
  check("compartilhamento pela API conta 1 de 3", shared.data?.counted === true && shared.data?.shares === 1 && shared.data?.next?.level === 1, JSON.stringify(shared.data));
  const visitor2 = await newPage({});
  await visitor2.goto(`${productPath}?ref=${code}`);
  await visitor2.waitFor("!!document.querySelector('#share-genius')", { label: "página do produto pelo link" });
  for (let i = 0; i < 50 && trackCalls(visitor2) === 0; i++) await pause(200);
  state = await summaryOf(owner.cookie);
  check("clique no produto compartilhado soma ao contador do produto", state?.clicks === 2 && state?.shared?.[0]?.clicks === 1 && state?.shared?.[0]?.productId === product.id, JSON.stringify(state?.shared));
  const beforeShare = visitor2.apiCalls().filter((call) => call !== "POST /api/genius/track-click");
  check("página de produto anônima não chama a API antes de interagir", beforeShare.length === 0, beforeShare.join(", "));

  await visitor2.click("#share-genius");
  await visitor2.waitFor("!!document.querySelector('[role=\"dialog\"][aria-labelledby=\"auth-modal-title\"]')", { label: "modal de login rápido" });
  check("compartilhar sem conta abre o login rápido", /Entre para ganhar desconto Genius/.test(await visitor2.text('[role="dialog"]')));
  await visitor2.click('[role="dialog"] #tab-register');
  await visitor2.waitFor("!!document.querySelector('[role=\"dialog\"] input[name=\"cpf\"]')", { label: "aba Criar conta no modal" });
  await visitor2.type('[role="dialog"] input[name="name"]', "Carla Compartilha");
  await visitor2.type('[role="dialog"] input[name="email"]', "carla@example.com");
  await visitor2.type('[role="dialog"] input[name="cpf"]', "12345678909");
  await visitor2.type('[role="dialog"] input[name="password"]', "senha-forte-123");
  await visitor2.type('[role="dialog"] input[name="confirm"]', "senha-forte-123");
  await visitor2.click('[role="dialog"] button[type="submit"]');
  await visitor2.waitFor("!!document.querySelector('[role=\"dialog\"][aria-labelledby=\"share-title\"]')", { label: "diálogo de compartilhamento após entrar" });
  const link = (await visitor2.value("#share-link")) ?? "";
  const ownCode = /ref=([a-hjkmnp-z2-9]{8})$/.exec(link)?.[1] ?? "";
  check("ao entrar, o link sai com o código de indicação do próprio cliente", link === `${base}${productPath}?ref=${ownCode}` && ownCode !== "" && ownCode !== code, link);
  check("modal de login fecha ao concluir o cadastro", !(await visitor2.exists('[aria-labelledby="auth-modal-title"]')));

  await visitor2.evaluate("(() => { window.__opened = []; window.open = (url) => { window.__opened.push(String(url)); return null; }; return true; })()");
  const shareCalls = () => visitor2.apiCalls().filter((call) => call === "POST /api/genius/share").length;
  await visitor2.click('[role="dialog"] [data-network="whatsapp"]');
  await visitor2.waitFor(hasStatus("1 de 3"), { label: "aviso de 1 de 3" });
  const opened = await visitor2.evaluate("window.__opened.join(' ')");
  check("WhatsApp abre o compartilhamento com o link de indicação", opened.startsWith("https://wa.me/") && opened.includes(encodeURIComponent(link)), opened.slice(0, 120));
  check("compartilhamento validado chama a API uma vez", shareCalls() === 1, shareCalls());
  await visitor2.click('[role="dialog"] [data-network="whatsapp"]');
  await visitor2.waitFor(hasStatus("já contou"), { label: "aviso de repetido" });
  check("mesma rede e produto não conta duas vezes", shareCalls() === 2);
  await visitor2.click('[role="dialog"] [data-network="facebook"]');
  await visitor2.waitFor(hasStatus("2 de 3"), { label: "aviso de 2 de 3" });
  await visitor2.click('[role="dialog"] [data-network="x"]');
  await visitor2.waitFor(hasStatus("liberou o cupom"), { label: "aviso de cupom liberado" });
  const statusText = (await visitor2.text('[role="dialog"] [role="status"]')) ?? "";
  const coupon = /GENIUS-[A-HJ-KM-NP-Z2-9]{8}/.exec(statusText)?.[0] ?? "";
  check("3 compartilhamentos liberam o cupom de 10%", /10% OFF/.test(statusText) && coupon !== "", statusText);
  await pause(400);
  await shots(visitor2, "7-compartilhar-desktop");
  await visitor2.press("Escape");
  await visitor2.waitFor("!document.querySelector('[role=\"dialog\"]')", { label: "diálogo fechado" });
  check("Escape fecha o diálogo de compartilhamento e devolve o foco ao botão", (await visitor2.evaluate("document.activeElement?.id")) === "share-genius");

  await visitor2.goto("/minha-conta");
  await visitor2.waitFor("document.body.textContent.includes('Olá, Carla')", { label: "conta da Carla" });
  await visitor2.click("#tab-genius");
  await visitor2.waitFor("!!document.querySelector('#genius-referral-link') && !!document.querySelector('[role=\"progressbar\"]')", { label: "painel Genius" });
  const panel = await visitor2.evaluate(`(() => ({
    text: document.querySelector('#account-panel').textContent,
    link: document.querySelector('#genius-referral-link').value,
    bars: [...document.querySelectorAll('[role="progressbar"]')].map((bar) => bar.getAttribute('aria-label') + '=' + bar.getAttribute('aria-valuenow') + '/' + bar.getAttribute('aria-valuemax')),
    overflow: document.documentElement.scrollWidth - window.innerWidth
  }))()`);
  check("aba Cupons Genius mostra Nível 1 e o cupom liberado", /Nível 1 · 10% OFF/.test(panel.text) && panel.text.includes(coupon), panel.text.slice(0, 160));
  check("progresso mostra 3 de 3 compartilhamentos e 1 compra a fazer", panel.bars.some((bar) => bar.startsWith("Compartilhamentos validados") && bar.endsWith("=3/3")) && panel.bars.some((bar) => bar.startsWith("Compras aprovadas=0/2")), panel.bars.join(" | "));
  check("produto compartilhado aparece na lista com as redes usadas", panel.text.includes(product.title.slice(0, 25)) && /WhatsApp, Facebook, X/.test(panel.text));
  check("regra de soma com o Pix é explicada com exemplo (R$ 85,50)", /R\$\s?85,50/.test(panel.text));
  check("aba Genius sem aviso de Em breve e sem rolagem horizontal", !/Em breve/.test(panel.text) && panel.overflow <= 0, panel.overflow);
  check("cupom mostra 10% OFF para 1 compra", /10% OFF para 1 compra/.test(panel.text));
  await shots(visitor2, "7-genius-desktop");
  await visitor2.evaluate("document.querySelector('#genius-link').scrollIntoView({ block: 'start' })");
  await shots(visitor2, "7-genius-desktop-meio");
  await visitor2.evaluate("window.scrollTo(0, document.body.scrollHeight)");
  await shots(visitor2, "7-genius-desktop-fim");
  const openShare = await visitor2.evaluate(`(() => {
    const button = [...document.querySelectorAll('#account-panel button')].find((item) => item.textContent.trim() === 'Compartilhar');
    if (button) button.setAttribute('data-e2e', 'open-share');
    return !!button;
  })()`);
  const sharesBefore = visitor2.apiCalls().filter((call) => call === "POST /api/genius/share").length;
  await visitor2.click('[data-e2e="open-share"]');
  await visitor2.waitFor("!!document.querySelector('[role=\"dialog\"][aria-labelledby=\"share-title\"]')", { label: "diálogo do link de indicação" });
  const storeLink = (await visitor2.value("#share-link")) ?? "";
  check("Minha conta: botão Compartilhar abre o diálogo com o link da loja", openShare && storeLink === `${base}/?ref=${ownCode}`, storeLink);
  await visitor2.click('[role="dialog"] [data-network="whatsapp"]');
  await pause(600);
  check("compartilhar o link da loja não conta como compartilhamento de produto", visitor2.apiCalls().filter((call) => call === "POST /api/genius/share").length === sharesBefore);
  await visitor2.press("Escape");
  await visitor2.waitFor("!document.querySelector('[role=\"dialog\"]')", { label: "diálogo do link fechado" });

  const { cookies } = await visitor2.send("Network.getCookies", { urls: [base] });
  const carlaCookie = `mm_session=${cookies.find((item) => item.name === "mm_session")?.value ?? ""}`;
  const validate = (body, cookie) => api(base, "POST", "/api/genius/validate-coupon", body, cookie);
  const ok = await validate({ code: coupon, cpf: "12345678909" }, carlaCookie);
  check("validate-coupon aceita código + CPF da conta sem queimar", ok.data?.valid === true && ok.data?.discountPercent === 10 && (await summaryOf(carlaCookie))?.coupon?.status === "active", JSON.stringify(ok.data));
  const lower = await validate({ code: `genius ${coupon.slice(7)}`, cpf: "123.456.789-09" }, carlaCookie);
  check("validate-coupon aceita minúsculas e CPF mascarado", lower.data?.valid === true, JSON.stringify(lower.data));
  const wrongCpf = await validate({ code: coupon, cpf: "52998224725" }, carlaCookie);
  const wrongOwner = await validate({ code: coupon, cpf: "529.982.247-25" }, owner.cookie);
  check("validate-coupon recusa CPF diferente e conta diferente", wrongCpf.data?.valid === false && wrongOwner.data?.valid === false, `${wrongCpf.data?.reason} | ${wrongOwner.data?.reason}`);
  const cross = await fetch(`${base}/api/genius/share`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example", Cookie: carlaCookie },
    body: JSON.stringify({ productId: product.id, network: "telegram" }),
  }).then((response) => response.status);
  check("API: compartilhamento de outra origem é recusado (403)", cross === 403, cross);

  const friend = await newPage({});
  await friend.goto(`/?ref=${ownCode}`);
  await friend.waitFor(vitrine, { label: "vitrine pelo link da Carla" });
  await friend.click('a[href="/minha-conta"]');
  await friend.waitFor("!!document.querySelector('#tab-register')", { label: "painel de cadastro" });
  await friend.click("#tab-register");
  await friend.waitFor("!!document.querySelector('input[name=\"cpf\"]')", { label: "formulário de cadastro" });
  await friend.type('input[name="name"]', "Fernando Indicado");
  await friend.type('input[name="email"]', "fernando@example.com");
  await friend.type('input[name="cpf"]', "52998224725");
  await friend.type('input[name="password"]', "senha-forte-123");
  await friend.type('input[name="confirm"]', "senha-forte-123");
  await friend.click('button[type="submit"]');
  await friend.waitFor("document.body.textContent.includes('Olá, Fernando')", { label: "cadastro do indicado" });
  for (let i = 0; i < 25; i++) {
    state = await summaryOf(carlaCookie);
    if (state?.clicks === 1) break;
    await pause(200);
  }
  check("cadastro feito depois de chegar pelo link conta como indicação", state?.referrals?.registered === 1 && state?.clicks === 1 && state?.referrals?.converted === 0, JSON.stringify({ clicks: state?.clicks, referrals: state?.referrals }));
  const friendState = await (async () => {
    const { cookies: friendCookies } = await friend.send("Network.getCookies", { urls: [base] });
    return summaryOf(`mm_session=${friendCookies.find((item) => item.name === "mm_session")?.value ?? ""}`);
  })();
  check("quem indicou não ganha nível só pelo cadastro do amigo", friendState?.level === 0 && state?.level === 1, JSON.stringify({ dono: state?.level, amigo: friendState?.level }));

  const mobile = await newPage({ mobile: true });
  await mobile.goto("/minha-conta");
  await mobile.waitFor("!!document.querySelector('#tab-login')", { label: "login mobile" });
  const loginStatus = await mobile.evaluate(
    `fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'carla@example.com', password: 'senha-forte-123' }) }).then((r) => r.status)`,
  );
  await mobile.goto("/minha-conta");
  await mobile.waitFor("document.body.textContent.includes('Olá, Carla')", { label: "sessão mobile" });
  check("login mobile pela API", loginStatus === 200, loginStatus);
  await mobile.click("#tab-genius");
  await mobile.waitFor("!!document.querySelector('#genius-referral-link')", { label: "painel Genius mobile" });
  const panelOverflow = await mobile.evaluate("document.documentElement.scrollWidth - window.innerWidth");
  check("mobile: aba Genius sem rolagem horizontal", panelOverflow <= 0, panelOverflow);
  await shots(mobile, "7-genius-mobile");
  await mobile.goto(productPath);
  await mobile.waitFor("!!document.querySelector('#share-genius')", { label: "produto mobile" });
  await mobile.click("#share-genius");
  await mobile.waitFor("!!document.querySelector('[role=\"dialog\"][aria-labelledby=\"share-title\"]')", { label: "diálogo de compartilhar mobile" });
  const dialogOverflow = await mobile.evaluate("document.documentElement.scrollWidth - window.innerWidth");
  check("mobile: diálogo de compartilhar abre direto para quem está logado, sem rolagem horizontal", dialogOverflow <= 0 && (await mobile.value("#share-link")) === link, `${dialogOverflow} ${await mobile.value("#share-link")}`);
  await pause(400);
  await shots(mobile, "7-compartilhar-mobile");
}
