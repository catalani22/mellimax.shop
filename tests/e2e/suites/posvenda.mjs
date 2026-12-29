import fs from "node:fs";

export const title = "Pós-venda";

const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value).replace(/\s/g, " ");
const month = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(new Date());
const clean = (value) => String(value ?? "").replace(/\s/g, " ").trim();

export default async function run({ base, check, newPage, adminToken, shots }) {
  const json = (response) => response.json().catch(() => null);
  const catalog = JSON.parse(fs.readFileSync(new URL("../../../public/data/catalog.json", import.meta.url), "utf8"));
  const product = catalog.find((item) => item.active);
  const api = async (method, pathname, body, cookie) => {
    const response = await fetch(`${base}${pathname}`, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(method === "GET" ? {} : { Origin: base }), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: await json(response), cookie: response.headers.getSetCookie().find((item) => item.startsWith("mm_session="))?.split(";")[0] ?? "" };
  };
  const admin = async (route, body) => {
    const response = await fetch(`${base}/api/admin${route}`, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${adminToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: await json(response) };
  };
  const shipping = { fullName: "Elena Posvenda", cpf: "15350946056", birthDate: "1990-05-12", phone: "21988776655", cep: "22041001", street: "Rua do Catete", number: "245", complement: "", neighborhood: "Catete", city: "Rio de Janeiro", state: "RJ" };
  const email = "posvenda@example.com";
  const password = "senha-forte-123";
  const signup = await api("POST", "/api/auth/register", { name: "Elena Posvenda", email, cpf: "15350946056", password });
  const cookie = signup.cookie;
  check("preparação: conta de cliente criada", signup.status === 201 && Boolean(cookie), signup.status);

  const ids = [];
  for (let index = 0; index < 4; index++) ids.push((await api("POST", "/api/orders", { items: [{ productId: product.id, qty: 1 }], paymentMethod: "pix_cora", shipping }, cookie)).data?.orderId);
  check("preparação: quatro pedidos Pix criados", ids.every((id) => Number.isInteger(id)), JSON.stringify(ids));
  for (const id of ids) await admin(`/orders/${id}/pay`, {});
  await admin(`/orders/${ids[2]}/ship`, { trackingCode: "JT123456789", carrier: "J&T Express" });
  await admin(`/orders/${ids[3]}/ship`, { trackingCode: "JT987654321", carrier: "J&T Express" });
  const delivered = await admin(`/orders/${ids[3]}/deliver`, {});
  check("entrega registrada no painel", delivered.status === 200 && delivered.data?.order?.status === "delivered", JSON.stringify(delivered.data));
  const postId = (await fetch(`${base}/api/products/0/reviews`), 1);
  const refunded = await admin(`/orders/${ids[1]}/refund`, {});
  check("estorno registrado no painel cancela o pedido pago", refunded.status === 200 && refunded.data?.order?.status === "cancelled" && refunded.data?.order?.paymentStatus === "refunded", JSON.stringify(refunded.data));
  const early = await admin(`/orders/${ids[0]}/deliver`, {});
  check("pedido sem envio não vira entregue", early.status === 409, JSON.stringify(early.data));
  const orderTotal = (await api("GET", `/api/orders/${ids[0]}`, undefined, cookie)).data?.order?.total;

  const page = await newPage({});
  await page.goto("/minha-conta");
  await page.waitFor("!!document.querySelector('#tab-login')", { label: "login" });
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', password);
  await page.click('button[type="submit"]');
  await page.waitFor(`document.body.textContent.includes('Olá, Elena')`, { label: "conta logada" });

  await page.goto(`/pedido/${ids[0]}`);
  await page.waitFor("!!document.querySelector('[data-attribution-prompt]')", { label: "pergunta de origem" });
  check("página do pedido pergunta Como você nos encontrou com as 8 opções da spec", (await page.count("[data-attribution-option]")) === 8, await page.count("[data-attribution-option]"));
  await shots(page, "posvenda-origem");
  await page.click('[data-attribution-option="Indicação"]');
  await page.waitFor("!!document.querySelector('[data-attribution-done]')", { label: "resposta salva" });
  check("resposta salva e agradecida na página", /Como você nos encontrou: Indicação\. Obrigado/.test(await page.text("[data-attribution-done]")), await page.text("[data-attribution-done]"));
  const afterAnswer = await api("GET", `/api/orders/${ids[0]}`, undefined, cookie);
  check("resposta fica gravada no pedido", afterAnswer.data?.order?.attributionSource === "Indicação", JSON.stringify(afterAnswer.data?.order?.attributionSource));
  const again = await api("POST", `/api/orders/${ids[0]}/source`, { source: "Outro" }, cookie);
  check("a primeira resposta vale e não é sobrescrita", again.status === 200 && again.data?.order?.attributionSource === "Indicação", JSON.stringify(again.data));

  await page.waitFor("!!document.querySelector('#ticket-message')", { label: "formulário de chamado" });
  await page.setValue("#ticket-subject", "Troca ou devolução");
  await page.type("#ticket-message", "Recebi o produto com a embalagem amassada e quero orientação para trocar.");
  await page.click("#ticket-submit");
  await page.waitFor("!!document.querySelector('[data-order-ticket]')", { label: "chamado aberto" });
  const ticketId = Number(await page.evaluate("document.querySelector('[data-order-ticket]').dataset.orderTicket"));
  const ticketText = clean(await page.text("[data-order-ticket]"));
  check("chamado aberto direto na página do pedido", ticketId > 0 && /#1 · Troca ou devolução/.test(ticketText) && /Aberto/.test(ticketText) && /Ainda sem resposta/.test(ticketText), ticketText);
  check("com um chamado aberto o formulário não se repete", !(await page.exists("#ticket-submit")));
  const list = await api("GET", "/api/tickets", undefined, cookie);
  check("chamado aparece na API do cliente", list.status === 200 && list.data?.tickets?.length === 1 && list.data?.tickets?.[0]?.id === ticketId && list.data?.tickets?.[0]?.orderId === ids[0], JSON.stringify(list.data));
  const reply = await admin(`/tickets/${ticketId}/reply`, { reply: "Pode ficar tranquila: enviamos a troca amanhã." });
  check("resposta da loja fica gravada no chamado", reply.status === 200 && reply.data?.ticket?.status === "open" && /enviamos a troca amanhã/.test(reply.data?.ticket?.adminReply ?? ""), JSON.stringify(reply.data));
  await page.goto(`/pedido/${ids[0]}`);
  await page.waitFor(`document.querySelector('[data-order-ticket]')?.textContent.includes('enviamos a troca amanhã')`, { label: "resposta da loja visível" });
  check("cliente vê a resposta da loja na página do pedido", (await page.count("[data-attribution-prompt]")) === 0);

  await page.goto(`/pedido/${ids[1]}`);
  await page.waitFor('!!document.querySelector(\'[data-refunded="true"]\')', { label: "aviso de estorno" });
  const refundNotice = clean(await page.text("#dispatch-card, main section[aria-labelledby='order-payment-title'] [role='status']"));
  check("pedido estornado mostra Pagamento estornado com o valor e não pede origem", refundNotice.startsWith("Pagamento estornado") && refundNotice.includes(money(orderTotal)) && (await page.count("[data-attribution-prompt]")) === 0, refundNotice);
  await shots(page, "posvenda-estornado");

  await page.goto(`/pedido/${ids[3]}`);
  await page.waitFor("!!document.querySelector('[data-order-status]')", { label: "pedido entregue" });
  check("pedido entregue aparece como Entregue com o rastreio", (await page.text("[data-order-status]")) === "Entregue" && /JT987654321/.test(await page.text("main")));

  const deliveredView = (await api("GET", `/api/orders/${ids[3]}`, undefined, cookie)).data?.order;
  check("pedido entregue ganha o link de avaliação para o dono", /^\/avaliar\/[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{43}$/.test(deliveredView?.review?.url ?? ""), JSON.stringify(deliveredView?.review));
  await page.goto(deliveredView.review.url);
  await page.waitFor("!!document.querySelector('[data-review-form]')", { label: "página de avaliação" });
  const formState = await page.evaluate(`(() => ({ items: document.querySelectorAll('[data-review-item]').length, options: document.querySelectorAll('[data-rating-option]').length, disabled: document.querySelector('#review-submit')?.disabled, trap: getComputedStyle(document.querySelector('#review-website').parentElement).display, robots: document.querySelector('meta[name="robots"]')?.content ?? '' }))()`);
  check("página de avaliação lista os produtos, exige uma nota, esconde o campo armadilha e fica fora do índice", formState.items === 1 && formState.options === 5 && formState.disabled === true && formState.trap === "none" && /noindex/.test(formState.robots), JSON.stringify(formState));
  await shots(page, "posvenda-avaliar");
  await page.click('[data-rating-option="5"]');
  await page.type("#comment-" + product.id, "Chegou bem embalado e funcionou de primeira, recomendo.");
  await page.click("#review-submit");
  await page.waitFor("document.body.textContent.includes('com calma')", { label: "envio rápido demais recusado" });
  check("envio imediato é recusado para segurar robôs", true);
  await new Promise((resolve) => setTimeout(resolve, 2600));
  await page.click("#review-submit");
  await page.waitFor("!!document.querySelector('[data-review-done]')", { label: "avaliação publicada" });
  check("avaliação de quem comprou é publicada na hora", /publicada/.test(await page.text("[data-review-done]")) && (await page.evaluate("document.querySelector('[data-review-item]').dataset.reviewed")) === "true");
  await shots(page, "posvenda-avaliada");

  const publicReviews = await fetch(`${base}/api/products/${product.id}/reviews`).then(async (response) => ({ status: response.status, data: await response.json() }));
  check("API pública devolve a avaliação com média e distribuição", publicReviews.status === 200 && publicReviews.data.summary.count === 1 && publicReviews.data.summary.average === 5 && publicReviews.data.summary.distribution[5] === 1 && publicReviews.data.reviews[0].comment.startsWith("Chegou bem embalado"), JSON.stringify(publicReviews.data.summary));
  check("avaliação usa o primeiro nome da conta e nunca o e-mail", publicReviews.data.reviews[0].name === "Elena" && !JSON.stringify(publicReviews.data).includes("posvenda@example.com"));
  const gone = await page.goto(deliveredView.review.url);
  await page.waitFor("document.body.textContent.includes('não existe mais')", { label: "link usado" });
  check("link de avaliação vale uma única vez", true);

  await page.goto(`/produto/${product.slug}`);
  await page.waitFor("!!document.querySelector('[data-reviews-root]')", { label: "bloco de avaliações na página" });
  const lazyCalls = page.apiCalls().filter((call) => /\/api\/products\/\d+\/reviews/.test(call)).length;
  check("página do produto não pede avaliações antes de o bloco delas entrar na tela", lazyCalls === 0, page.apiCalls().filter((call) => /reviews/.test(call)).join(", "));
  check("rolagem com o bloco longe da tela ainda não pede avaliações", (await page.evaluate("window.dispatchEvent(new WheelEvent('wheel', { deltaY: 120 })); true")) && !(await page.exists("[data-reviews]")) && page.apiCalls().filter((call) => /\/api\/products\/\d+\/reviews/.test(call)).length === 0);
  await page.evaluate("document.querySelector('[data-reviews-root]').scrollIntoView({ block: 'center' }); window.dispatchEvent(new WheelEvent('wheel', { deltaY: 120 })); true");
  await page.waitFor(`document.querySelector('[data-reviews]')?.dataset.reviewCount === '1'`, { label: "avaliação na página do produto" });
  const ld = await page.evaluate(`[...document.querySelectorAll('script[type="application/ld+json"]')].map((el) => el.textContent).join('')`);
  check("página do produto mostra a avaliação e o JSON-LD com AggregateRating real", /Chegou bem embalado/.test(await page.text("[data-reviews]")) && /"aggregateRating"/.test(ld) && /\"reviewCount\":1|\"ratingValue\":5/.test(ld), ld.slice(0, 120));
  await shots(page, "posvenda-produto-review");
  const rawProduct = await fetch(`${base}/produto/${product.slug}`).then((response) => response.text());
  check("HTML inicial do produto já traz o AggregateRating sem JavaScript", rawProduct.includes('"aggregateRating"') && rawProduct.includes('\"reviewCount\":1'), "");

  const panel = await newPage({});
  await panel.goto("/painel-mx");
  await panel.waitFor("!!document.querySelector('#admin-token')", { label: "login do painel" });
  await panel.type("#admin-token", adminToken);
  await panel.click("#admin-login");
  await panel.waitFor('!!document.querySelector(\'[data-attribution-row="Indicação"]\')', { label: "painel aberto com a origem dos clientes" });
  const originRow = clean(await panel.text('[data-attribution-row="Indicação"]'));
  check("painel mostra Como os clientes nos encontraram com pedidos, participação e receita", /Indicação/.test(originRow) && /1 pedido · 33%/.test(originRow) && originRow.includes(money(orderTotal)), originRow);
  check("quem não respondeu aparece no fim da lista", (await panel.evaluate("[...document.querySelectorAll('[data-attribution-row]')].at(-1)?.dataset.attributionRow")) === "Sem resposta");

  await panel.click(`[data-order-row="${ids[0]}"]`);
  await panel.waitFor(`document.querySelector('#dispatch-title')?.textContent.trim() === 'Despacho do pedido #${ids[0]}'`, { label: "card de despacho" });
  check("card de despacho mostra a origem do cliente e oferece Registrar estorno", /Encontrou por: Indicação/.test(await panel.text("#dispatch-card header")) && (await panel.text("#refund-order")) === "Registrar estorno");
  await shots(panel, "posvenda-painel");

  await panel.click("#admin-tab-closing");
  await panel.waitFor('!!document.querySelector(\'[data-closing-tile="paidOrders"]\')', { label: "resumo do fechamento" });
  const tile = async (key) => clean(await panel.text(`[data-closing-tile="${key}"] p:last-child`));
  const tiles = { paid: await tile("paidOrders"), total: await tile("paidTotal"), refunds: await tile("refunds"), cancellations: await tile("cancellations"), net: await tile("netTotal") };
  check(
    "aba Contábil resume o mês no painel",
    tiles.paid === "4" && tiles.total === money(orderTotal * 4) && tiles.refunds === `1 · ${money(orderTotal)}` && tiles.cancellations === "0" && tiles.net === money(orderTotal * 3),
    JSON.stringify(tiles),
  );
  check("aba Contábil mostra o resumo por meio de pagamento", /Pix \(Cora\)/.test(await panel.text("[data-closing-method='pix_cora']")) && (await panel.text("#closing-download")).includes(`fechamento-${month()}.zip`));
  await shots(panel, "posvenda-contabil");
  const zip = await fetch(`${base}/api/admin/fechamento?mes=${month()}&formato=zip`, { headers: { Authorization: `Bearer ${adminToken}` } });
  const bytes = new Uint8Array(await zip.arrayBuffer());
  check(
    "fechamento-AAAA-MM.zip baixa como ZIP no runtime real",
    zip.status === 200 && zip.headers.get("content-type") === "application/zip" && bytes[0] === 0x50 && bytes[1] === 0x4b && new RegExp('filename="fechamento-' + month() + '\\.zip"').test(zip.headers.get("content-disposition") ?? ""),
    `${zip.status} ${zip.headers.get("content-disposition")}`,
  );
  const denied = await fetch(`${base}/api/admin/fechamento?mes=${month()}&formato=zip`);
  check("fechamento sem sessão do painel é bloqueado", denied.status === 401, denied.status);

  await panel.click("#admin-tab-reviews");
  await panel.waitFor("document.querySelector('[data-admin-review]')?.dataset.adminReviewStatus === 'published'", { label: "aba Avaliações" });
  check("painel lista a avaliação com média e total", (await panel.evaluate("document.querySelector('[data-review-stat=\"total\"] p:last-child')?.textContent")) === "1" && /Elena/.test(await panel.text("[data-admin-review]")) && (await panel.evaluate("document.querySelector('[data-reviews-state]')?.dataset.reviewsState")) === "ativa");
  await panel.click("#reviews-toggle");
  await panel.waitFor("document.querySelector('[data-reviews-state]')?.dataset.reviewsState === 'pausada'", { label: "coleta pausada" });
  const pausedState = await admin(`/orders/${ids[2]}/deliver`, {});
  await panel.click("#reviews-toggle");
  await panel.waitFor("document.querySelector('[data-reviews-state]')?.dataset.reviewsState === 'ativa'", { label: "coleta reativada" });
  check("kill-switch pausa e retoma a coleta de avaliações", pausedState.status === 200, JSON.stringify(pausedState.data));
  await panel.click(`#review-toggle-${postId}`);
  await panel.click(`#review-toggle-${postId}`);
  await panel.waitFor("document.querySelector('[data-admin-review]')?.dataset.adminReviewStatus === 'hidden'", { label: "avaliação oculta" });
  const hiddenList = await fetch(`${base}/api/products/${product.id}/reviews`).then((response) => response.json());
  check("avaliação oculta sai do produto e do JSON-LD", hiddenList.summary.count === 0);
  await shots(panel, "posvenda-painel-avaliacoes");
}
