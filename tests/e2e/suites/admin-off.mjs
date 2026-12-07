export const title = "Painel admin sem chave";

export default async function run({ base, newPage, check, shots }) {
  const token = "chave-que-nao-esta-configurada-0123456789abcdef";
  const kpis = await fetch(`${base}/api/admin/kpis`, { headers: { Authorization: `Bearer ${token}` } });
  const kpisBody = await kpis.json().catch(() => null);
  check("sem chave configurada: API admin devolve 503 controlado mesmo com Authorization", kpis.status === 503 && JSON.stringify(kpisBody) === JSON.stringify({ error: "Painel indisponível no momento." }), `${kpis.status} ${JSON.stringify(kpisBody)}`);
  const login = await fetch(`${base}/api/admin/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ token }) });
  check("sem chave configurada: login devolve 503 e não cria sessão", login.status === 503 && login.headers.get("set-cookie") === null, `${login.status} ${login.headers.get("set-cookie")}`);
  const ship = await fetch(`${base}/api/admin/orders/1/ship`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base, Authorization: `Bearer ${token}` }, body: JSON.stringify({ trackingCode: "ABC123", carrier: "Correios" }) });
  check("sem chave configurada: nenhuma ação de admin é executada", ship.status === 503);

  const page = await newPage({});
  await page.goto("/painel-mx");
  await page.waitFor("!!document.querySelector('#admin-unavailable')", { label: "aviso de painel indisponível" });
  const view = await page.evaluate(`(() => ({
    h1: document.querySelector('h1')?.textContent.trim(),
    text: document.querySelector('#admin-unavailable').textContent.trim(),
    login: !!document.querySelector('#admin-token'),
    kpis: document.querySelectorAll('[data-kpi]').length,
    robots: document.querySelector('meta[name="robots"]')?.content ?? '',
    overflow: document.documentElement.scrollWidth - window.innerWidth
  }))()`);
  check("painel sem chave: mostra aviso amigável, sem formulário de login e sem KPIs", view.h1 === "Painel indisponível no momento" && /chave de acesso do painel ainda não foi configurada/.test(view.text) && !view.login && view.kpis === 0 && view.overflow <= 0, JSON.stringify(view));
  check("painel sem chave: meta robots noindex, nofollow", view.robots === "noindex, nofollow", view.robots);
  check("painel sem chave: loja pública continua no ar", (await fetch(`${base}/api/health`)).status === 200);
  await shots(page, "11-painel-indisponivel-desktop");
}
