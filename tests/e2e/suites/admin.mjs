import path from "node:path";
import { fixtureProducts, supplierUrl } from "./fixtureProducts.mjs";

export const title = "Painel admin";

const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value).replace(/\s/g, " ");
const clean = (value) => String(value ?? "").replace(/\s/g, " ").trim();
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
const json = (response) => response.json().catch(() => null);
const ROWS = "[...document.querySelectorAll('[data-order-row]')].map((el) => Number(el.dataset.orderRow))";
const CHIPS = `[...document.querySelectorAll('[data-filter]')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim())`;
const VIEWPORT = "({ viewport: window.innerWidth, overflow: document.documentElement.scrollWidth - window.innerWidth })";
const CARD_STATE = `(() => ({
  title: document.querySelector('#dispatch-title')?.textContent.trim() ?? '',
  status: document.querySelector('#dispatch-card [data-order-status]')?.textContent.trim() ?? '',
  notice: document.querySelector('#dispatch-card [role="status"]')?.textContent.replace(/\\s+/g, ' ').trim() ?? '',
  submit: !!document.querySelector('#ship-submit'),
  submitDisabled: document.querySelector('#ship-submit')?.disabled ?? null,
  hint: document.querySelector('#ship-hint')?.textContent.trim() ?? '',
  confirm: document.querySelector('#confirm-payment')?.textContent.trim() ?? '',
  cancel: document.querySelector('#cancel-order')?.textContent.trim() ?? ''
}))()`;

const api = (base, route, token, options = {}) =>
  fetch(`${base}/api/admin${route}`, { ...options, headers: { Authorization: `Bearer ${token}`, ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers } }).then(async (response) => ({
    status: response.status,
    data: await json(response),
  }));

const customerCookieOf = (response) => response.headers.getSetCookie().find((value) => value.startsWith("mm_session="))?.split(";")[0];

const signIn = async (page, token) => {
  await page.waitFor("!!document.querySelector('#admin-token')", { label: "login do painel" });
  await page.type("#admin-token", token);
  await page.click("#admin-login");
  await page.waitFor("!!document.querySelector('[data-kpi=\"revenueToday\"]')", { label: "painel aberto" });
};

const idle = (page, rows) =>
  page.waitFor(`document.querySelector('ul[aria-label="Pedidos"]')?.getAttribute('aria-busy') !== 'true' && document.querySelectorAll('[data-order-row]').length === ${rows}`, {
    label: `fila com ${rows} pedidos carregada`,
  });

const openOrder = async (page, id) => {
  await page.click(`[data-order-row="${id}"]`);
  await page.waitFor(`document.querySelector('#dispatch-title')?.textContent.trim() === 'Despacho do pedido #${id}'`, { label: `card do pedido ${id}` });
};

const noOverflow = async (page) => {
  const size = await page.evaluate(VIEWPORT);
  return size.viewport === 390 && size.overflow <= 0 ? "" : JSON.stringify(size);
};

export default async function run({ base, newPage, check, shots, adminToken }) {
  const [itemA, itemB] = fixtureProducts();
  const shell = await fetch(`${base}/painel-mx`);
  check(
    "/painel-mx responde 200 com X-Robots-Tag noindex, nofollow",
    shell.status === 200 && /noindex, ?nofollow/i.test(shell.headers.get("x-robots-tag") ?? ""),
    `${shell.status} ${shell.headers.get("x-robots-tag")}`,
  );
  const anonymous = await fetch(`${base}/api/admin/kpis`);
  const anonymousList = await fetch(`${base}/api/admin/orders`);
  check("API admin sem sessão devolve 401 sem dados", anonymous.status === 401 && anonymousList.status === 401 && (await json(anonymous)).error === "Acesso restrito.");
  const signup = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ name: "Cliente Comum", email: "cliente.comum@example.com", cpf: cpfFrom(930), password: "senha-forte-123" }),
  });
  const customerCookie = customerCookieOf(signup);
  check("preparação: conta de cliente comum criada", signup.status === 201 && Boolean(customerCookie), signup.status);
  const customer = await fetch(`${base}/api/admin/orders`, { headers: { Cookie: customerCookie } });
  check("sessão de cliente não abre a API admin", customer.status === 401);
  const forged = await fetch(`${base}/api/admin/orders`, { headers: { Cookie: "mx_admin=a.b.c" } });
  check("cookie de sessão admin forjado não abre a API admin", forged.status === 401);
  const wrongBearer = await api(base, "/kpis", "chave-errada-0123456789abcdef0123456789");
  check("Authorization errado devolve 401", wrongBearer.status === 401);
  const bearer = await api(base, "/kpis", adminToken);
  check("API admin aceita a chave pelo cabeçalho Authorization", bearer.status === 200 && bearer.data?.kpis?.byStatus?.paid === 3 && bearer.data?.kpis?.openTickets === 2, JSON.stringify(bearer.data).slice(0, 160));

  const page = await newPage({ permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  await page.goto("/painel-mx");
  await page.waitFor("!!document.querySelector('#admin-token')", { label: "login do painel" });
  const loginView = await page.evaluate(`(() => ({
    title: document.title,
    robots: document.querySelector('meta[name="robots"]')?.content ?? '',
    store: !!document.querySelector('#cart-button') || !!document.querySelector('header nav') || !!document.querySelector('footer'),
    links: document.querySelectorAll('a').length,
    h1: document.querySelector('h1')?.textContent.trim(),
    type: document.querySelector('#admin-token')?.type,
    overflow: document.documentElement.scrollWidth - window.innerWidth
  }))()`);
  check("painel: /painel-mx abre o login sem Header, Footer ou links da loja", loginView.h1 === "Painel MeLLi Max" && !loginView.store && loginView.links === 0 && loginView.type === "password" && loginView.overflow <= 0, JSON.stringify(loginView));
  check("painel: meta robots noindex, nofollow", loginView.robots === "noindex, nofollow" && /Painel/.test(loginView.title), `${loginView.title} | ${loginView.robots}`);
  check("painel: única chamada de API é a sessão admin", page.apiCalls().join(",") === "GET /api/admin/kpis", page.apiCalls().join(","));
  await page.type("#admin-token", "chave-errada-000000000000000000000000");
  await page.click("#admin-login");
  await page.waitFor("document.querySelector('#admin-error')?.textContent.includes('Chave de acesso incorreta')", { label: "aviso de chave incorreta" });
  check("painel: chave errada mostra aviso e continua no login", !(await page.exists("[data-kpi]")) && clean(await page.text("#admin-error")) === "Chave de acesso incorreta.");
  await shots(page, "11-painel-login-desktop");

  await page.setValue("#admin-token", adminToken);
  await page.click("#admin-login");
  await page.waitFor("!!document.querySelector('[data-kpi=\"revenueToday\"]')", { label: "painel aberto" });
  await idle(page, 3);
  const kpis = await page.evaluate(
    `(() => Object.fromEntries([...document.querySelectorAll('[data-kpi]')].map((el) => [el.dataset.kpi, el.querySelector('p:nth-of-type(2)').textContent.replace(/\\s+/g, ' ').trim()])))()`,
  );
  check(
    "painel: KPIs de faturamento do dia e do mês, ticket médio e chamados abertos",
    kpis.revenueToday === money(324.5) && kpis.revenueMonth === money(324.5) && kpis.averageTicket === money(162.25) && kpis.openTickets === "2",
    JSON.stringify(kpis),
  );
  const chips = await page.evaluate(CHIPS);
  check("fila: contadores por status nos filtros", chips.join(" | ") === "Todos (8) | Para enviar (3) | Aguardando pagamento (2) | Aguardando Pix (Cora) (1) | Enviados (1) | Entregues (1) | Cancelados (1)", chips.join(" | "));
  const queue = await page.evaluate(`(() => ({
    rows: ${ROWS},
    pressed: [...document.querySelectorAll('[data-order-row][aria-pressed="true"]')].map((el) => Number(el.dataset.orderRow)),
    title: document.querySelector('#dispatch-title')?.textContent.trim(),
    text: document.querySelector('[data-order-row="9101"]')?.textContent.replace(/\\s+/g, ' ').trim() ?? ''
  }))()`);
  check("fila: abre em Para enviar com o pedido pago mais antigo selecionado", queue.rows.join(",") === "9101,9102,9108" && queue.pressed.join(",") === "9101" && queue.title === "Despacho do pedido #9101", JSON.stringify(queue));
  check("fila: pedido mostra número, cliente, data, valor e status", /#9101/.test(queue.text) && /Ana Souza/.test(queue.text) && queue.text.includes(money(227.7)) && /Pagamento aprovado/.test(queue.text), queue.text);
  await shots(page, "11-painel-painel-desktop");

  const card = await page.evaluate(`(() => ({
    items: [...document.querySelectorAll('[data-dispatch-item]')].map((li) => ({ sku: li.querySelector('[data-sku]').textContent, qty: li.querySelector('[data-qty]').textContent, link: li.querySelector('a[target="_blank"]')?.getAttribute('href') ?? '', rel: li.querySelector('a[target="_blank"]')?.rel ?? '', text: li.querySelector('a[target="_blank"]')?.textContent.trim() ?? '', img: li.querySelector('img')?.getAttribute('src') ?? '', info: li.textContent.replace(/\\s+/g, ' ').trim() })),
    fields: [...document.querySelectorAll('[data-copy]')].map((li) => [li.dataset.copy, li.querySelector('[data-value]').textContent.trim(), li.querySelector('button')?.getAttribute('aria-label') ?? null]),
    checks: [...document.querySelectorAll('[data-check]')].map((el) => [el.dataset.check, el.checked, el.parentElement.textContent.trim()]),
    submitDisabled: document.querySelector('#ship-submit').disabled,
    hint: document.querySelector('#ship-hint').textContent.trim()
  }))()`);
  check(
    "despacho: foto, SKU, quantidade exata, origem e botão Abrir Fornecedor no AliExpress",
    card.items.length === 2 &&
      card.items[0].sku === itemA.sku &&
      card.items[0].qty === "1" &&
      card.items[1].sku === itemB.sku &&
      card.items[1].qty === "2" &&
      card.items.every(
        (item) => /Origem: Brasil/.test(item.info) && item.img.startsWith("https://") && item.link === `https://www.aliexpress.com/item/${item.sku}.html` && item.rel === "noopener noreferrer nofollow" && item.text === "Abrir Fornecedor no AliExpress",
      ),
    JSON.stringify(card.items).slice(0, 420),
  );
  check(
    "despacho: 9 blocos de cópia com os valores prontos para colar",
    JSON.stringify(card.fields) ===
      JSON.stringify([
        ["name", "Ana Souza", "Copiar Nome Completo"],
        ["cpf", "52998224725", "Copiar CPF"],
        ["birthDate", "12/05/1990", "Copiar Data de Nascimento"],
        ["phone", "11988887777", "Copiar Telefone"],
        ["cep", "01310000", "Copiar CEP"],
        ["street", "Avenida Paulista, 1000", "Copiar Endereço + Número"],
        ["complement", "apto 12, bloco B", "Copiar Complemento"],
        ["neighborhood", "Bela Vista", "Copiar Bairro"],
        ["city", "São Paulo/SP", "Copiar Cidade/UF"],
      ]),
    JSON.stringify(card.fields),
  );
  const dispatchAttributes = await page.evaluate(`(() => {
    const card = document.querySelector('#dispatch-card');
    const get = (name) => card.getAttribute('data-dispatch-' + name) ?? null;
    return {
      ...Object.fromEntries(['order', 'name', 'cpf', 'phone', 'cep', 'street', 'number', 'complement', 'neighborhood', 'city', 'state', 'token'].map((name) => [name, get(name)])),
      items: [...card.querySelectorAll('[data-dispatch-item]')].map((li) => [li.getAttribute('data-dispatch-sku'), li.getAttribute('data-dispatch-qty'), li.getAttribute('data-dispatch-title'), li.getAttribute('data-dispatch-supplier-url')])
    };
  })()`);
  check(
    "despacho: atributos data-dispatch-* repetem o pedido mostrado, sem token de acesso",
    JSON.stringify(dispatchAttributes) ===
      JSON.stringify({
        order: "9101",
        name: "Ana Souza",
        cpf: "52998224725",
        phone: "11988887777",
        cep: "01310000",
        street: "Avenida Paulista",
        number: "1000",
        complement: "apto 12, bloco B",
        neighborhood: "Bela Vista",
        city: "São Paulo",
        state: "SP",
        token: null,
        items: [
          [itemA.sku, "1", itemA.title, supplierUrl(itemA.sku)],
          [itemB.sku, "2", itemB.title, supplierUrl(itemB.sku)],
        ],
      }),
    JSON.stringify(dispatchAttributes).slice(0, 300),
  );
  check("despacho: sem a extensão instalada o painel não mostra Enviar para Extensão", !(await page.exists("#dispatch-send-extension")));

  check(
    "despacho: checklist com as 4 conferências desmarcadas e Salvar envio bloqueado",
    card.checks.map(([key, , label]) => `${key}=${label}`).join(" | ") === "cart=1. Carrinho AliExpress vazio | origin=2. Origem BR/CN conferida | address=3. Endereço/Complemento/CPF batendo 100% | paid=4. Pix pago" &&
      card.checks.every(([, checked]) => !checked) &&
      card.submitDisabled === true &&
      /4 conferências/.test(card.hint),
    JSON.stringify(card.checks),
  );

  await page.waitFor("[...document.querySelectorAll('[data-dispatch-item] img')].every((img) => img.complete && img.naturalWidth > 0)", { label: "fotos dos produtos", timeout: 20000 });
  check("despacho: fotos dos produtos carregam", (await page.evaluate("[...document.querySelectorAll('[data-dispatch-item] img')].every((img) => img.naturalWidth > 0)")) === true);

  const clip = async (key) => {
    await page.click(`[data-copy="${key}"] button`);
    await page.waitFor(`document.querySelector('[data-copy="${key}"]').textContent.includes('Copiado!')`, { label: `cópia de ${key}` });
    return page.evaluate("navigator.clipboard.readText()");
  };
  const copied = [];
  for (const key of ["name", "cep", "birthDate", "city"]) copied.push([key, await clip(key).catch((error) => `erro: ${error.message.slice(0, 60)}`)]);
  check(
    "despacho: Copiar leva o valor certo para a área de transferência",
    JSON.stringify(copied) === JSON.stringify([
      ["name", "Ana Souza"],
      ["cep", "01310000"],
      ["birthDate", "12/05/1990"],
      ["city", "São Paulo/SP"],
    ]),
    JSON.stringify(copied),
  );

  for (const key of ["cart", "origin", "address"]) await page.click(`[data-check="${key}"]`);
  check("despacho: 3 de 4 conferências mantêm Salvar envio bloqueado", (await page.evaluate("document.querySelector('#ship-submit').disabled")) === true);
  await page.click('[data-check="paid"]');
  check("despacho: 4 conferências sem rastreio mantêm Salvar envio bloqueado", (await page.evaluate("document.querySelector('#ship-submit').disabled")) === true);
  await page.type("#tracking-code", "jtbr 555-abc");
  check("despacho: sem transportadora Salvar envio continua bloqueado", (await page.evaluate("document.querySelector('#ship-submit').disabled")) === true);
  await page.type("#carrier", "Correios");
  await page.waitFor("!document.querySelector('#ship-submit').disabled", { label: "Salvar envio liberado" });
  check("despacho: 4 conferências, rastreio e transportadora liberam Salvar envio", true);
  await page.evaluate("document.querySelector('#ship-submit').scrollIntoView({ block: 'center' }); true");
  await shots(page, "11-painel-checklist-desktop");
  await page.click("#ship-submit");
  await idle(page, 2);
  const shippedRow = (await api(base, "/orders?status=shipped", adminToken)).data?.orders?.find((order) => order.id === 9101);
  check("despacho: envio salvo com rastreio em maiúsculas, transportadora e data", shippedRow?.status === "shipped" && shippedRow.trackingCode === "JTBR 555-ABC" && shippedRow.carrier === "Correios" && Boolean(shippedRow.shippedAt), JSON.stringify(shippedRow && [shippedRow.status, shippedRow.trackingCode, shippedRow.carrier]));
  const afterShip = await page.evaluate(CHIPS);
  check("fila: contadores atualizam depois do envio", afterShip.join(" | ") === "Todos (8) | Para enviar (2) | Aguardando pagamento (2) | Aguardando Pix (Cora) (1) | Enviados (2) | Entregues (1) | Cancelados (1)", afterShip.join(" | "));

  await page.click('[data-filter="shipped"]');
  await idle(page, 2);
  check("fila: Enviados lista os pedidos despachados do mais novo ao mais antigo", (await page.evaluate(ROWS)).join(",") === "9105,9101");
  await openOrder(page, 9101);
  const sent = await page.evaluate(CARD_STATE);
  check("despacho: pedido enviado mostra rastreio e transportadora e não deixa enviar de novo", sent.status === "Enviado" && /JTBR 555-ABC/.test(sent.notice) && /Correios/.test(sent.notice) && !sent.submit, JSON.stringify(sent));

  await page.click('[data-filter="pix_cora"]');
  await idle(page, 1);
  const cora = await page.evaluate(`(() => {
    const row = document.querySelector('[data-order-row="9103"]');
    return {
      rows: ${ROWS},
      txid: document.querySelector('[data-order-txid="9103"]')?.textContent.replace(/\\s+/g, ' ').trim() ?? '',
      row: row?.textContent.replace(/\\s+/g, ' ').trim() ?? '',
      buttons: [...document.querySelectorAll('[id^="confirm-pix-"]')].map((button) => [button.id, button.textContent.trim()])
    };
  })()`);
  check("fila Aguardando Pix (Cora): só o Pix aguardando, com número, txid, cliente, valor com desconto e o botão de 1 clique", cora.rows.join(",") === "9103" && cora.txid === "Txid MMLX00009103" && /#9103/.test(cora.row) && /Ana Souza/.test(cora.row) && cora.row.includes(money(75.9)) && JSON.stringify(cora.buttons) === JSON.stringify([["confirm-pix-9103", "Confirmar Pagamento"]]), JSON.stringify(cora));
  await openOrder(page, 9103);
  const coraCard = await page.evaluate(`(() => ({ ...${CARD_STATE}, txid: document.querySelector('#dispatch-card dl')?.textContent.replace(/\\s+/g, ' ').trim() ?? '' }))()`);
  check("despacho Pix (Cora): mostra o txid e o botão Confirmar Pagamento de 1 clique, sem liberar envio", coraCard.status === "Aguardando pagamento" && coraCard.confirm === "Confirmar Pagamento" && /Txid Pix MMLX00009103/.test(coraCard.txid) && coraCard.cancel === "Cancelar pedido" && !coraCard.submit, JSON.stringify(coraCard));
  await page.click("#confirm-payment");
  await page.waitFor("document.body.textContent.includes('Nenhum pedido nesta fila')", { label: "fila Cora vazia depois da confirmação" });
  const coraPaid = (await api(base, "/orders?status=paid", adminToken)).data?.orders?.find((order) => order.id === 9103);
  check("despacho Pix (Cora): Confirmar Pagamento com 1 clique marca o pedido como pago com data", coraPaid?.status === "paid" && Boolean(coraPaid.paidAt) && coraPaid.paymentTxid === "MMLX00009103" && coraPaid.paymentStatus === "paid", JSON.stringify(coraPaid && [coraPaid.status, coraPaid.paidAt, coraPaid.paymentTxid]));
  const afterCora = await page.evaluate(CHIPS);
  check("fila: contadores atualizam depois da confirmação do Pix", afterCora.join(" | ") === "Todos (8) | Para enviar (3) | Aguardando pagamento (1) | Aguardando Pix (Cora) (0) | Enviados (2) | Entregues (1) | Cancelados (1)", afterCora.join(" | "));

  await page.click('[data-filter="awaiting_payment"]');
  await idle(page, 1);
  check("fila: Aguardando pagamento lista só o pedido que ainda falta pagar", (await page.evaluate(ROWS)).join(",") === "9104");
  await openOrder(page, 9104);
  const pending = await page.evaluate(CARD_STATE);
  check("despacho: pedido de cripto aguardando pede a confirmação em dois cliques e não libera envio", pending.status === "Aguardando pagamento" && pending.confirm === "Confirmar pagamento recebido" && pending.cancel === "Cancelar pedido" && !pending.submit, JSON.stringify(pending));
  await page.click("#confirm-payment");
  await page.waitFor("document.querySelector('#confirm-payment')?.textContent.includes('Clique de novo')", { label: "confirmação em dois cliques" });
  check("despacho: confirmar pagamento fora do Pix Direto exige um segundo clique", (await page.evaluate(ROWS)).join(",") === "9104");
  await page.click("#cancel-order");
  await page.waitFor("document.querySelector('#cancel-order')?.textContent.includes('Clique de novo')", { label: "cancelamento em dois cliques" });
  await page.click("#cancel-order");
  await page.waitFor("document.body.textContent.includes('Nenhum pedido nesta fila')", { label: "fila vazia" });
  const cancelledRow = (await api(base, "/orders?status=cancelled", adminToken)).data?.orders?.map((order) => order.id);
  check("despacho: cancelar tira o pedido da fila e registra o cancelamento", cancelledRow?.join(",") === "9107,9104", JSON.stringify(cancelledRow));

  await page.click('[data-filter="all"]');
  await idle(page, 8);
  check("fila: filtro Todos lista os 8 pedidos do mais novo ao mais antigo", (await page.evaluate(ROWS)).join(",") === "9108,9107,9106,9105,9104,9103,9102,9101");
  const search = async (term, expected, label) => {
    await page.setValue("#order-search", term);
    await idle(page, expected ? expected.split(",").length : 0);
    await pause(450);
    check(label, (await page.evaluate(ROWS)).join(",") === expected, `${term}: ${(await page.evaluate(ROWS)).join(",")}`);
  };
  await search("bruno", "9108,9106,9104,9102", "fila: busca pelo nome do cliente");
  await search("9105", "9105", "fila: busca pelo número do pedido");
  await search("153.509.460-56", "9108,9106,9104,9102", "fila: busca pelo CPF com ou sem pontuação");
  await search("zzz-sem-resultado", "", "fila: busca sem resultado deixa a fila vazia");
  await page.waitFor("document.body.textContent.includes('Nenhum pedido nesta fila')", { label: "resultado vazio" });
  await search("ana", "9107,9105,9103,9101", "fila: busca por parte do nome");
  await openOrder(page, 9103);
  const noComplement = await page.evaluate(`(() => { const li = document.querySelector('[data-copy="complement"]'); return { text: li.querySelector('[data-value]').textContent.trim(), button: !!li.querySelector('button') }; })()`);
  check("despacho: pedido sem complemento diz isso e não oferece Copiar", noComplement.text === "Sem complemento" && !noComplement.button, JSON.stringify(noComplement));

  await page.click("#admin-tab-tickets");
  await page.waitFor("document.querySelectorAll('[data-ticket]').length === 3", { label: "lista de chamados" });
  const tickets = await page.evaluate(`[...document.querySelectorAll('[data-ticket]')].map((el) => [Number(el.dataset.ticket), el.textContent.replace(/\\s+/g, ' ').trim().includes('Aberto')])`);
  check("chamados: lista com os abertos primeiro", JSON.stringify(tickets) === JSON.stringify([[9202, true], [9201, true], [9203, false]]), JSON.stringify(tickets));
  const ticketText = await page.evaluate("document.querySelector('[data-ticket=\"9201\"]').textContent.replace(/\\s+/g, ' ').trim()");
  check("chamados: mostra assunto, mensagem, cliente e pedido", /Onde está meu pedido\?/.test(ticketText) && /Ana Souza/.test(ticketText) && /Pedido #9105/.test(ticketText), ticketText.slice(0, 200));
  await shots(page, "11-painel-tickets-desktop");
  await page.type("#ticket-reply-9201", "Seu pedido já está a caminho; o rastreio é JTBR900000001.");
  await page.click('[data-ticket="9201"] [data-ticket-action="reply"]');
  await page.waitFor("document.querySelector('#ticket-reply-9201').value === '' && !document.querySelector('[data-ticket=\"9201\"] [role=\"alert\"]')", { label: "resposta enviada" });
  check("chamados: responder salva a resposta e mantém o chamado aberto", (await page.evaluate("document.querySelector('[data-ticket=\"9201\"]').textContent.includes('Aberto') && !!document.querySelector('#ticket-reply-9201')")) === true);
  await page.type("#ticket-reply-9202", "Vamos trocar pelo tamanho G. Aguarde nosso e-mail.");
  await page.click('[data-ticket="9202"] [data-ticket-action="close"]');
  await page.waitFor("!document.querySelector('#ticket-reply-9202') && document.querySelector('[data-ticket=\"9202\"]').textContent.includes('Encerrado')", { label: "chamado encerrado" });
  const closedText = await page.evaluate("document.querySelector('[data-ticket=\"9202\"]').textContent.replace(/\\s+/g, ' ').trim()");
  const ticketsApi = await api(base, "/tickets", adminToken);
  check(
    "chamados: responder e encerrar grava a resposta e encerra",
    /Resposta: Vamos trocar pelo tamanho G/.test(closedText) && ticketsApi.data.tickets.find((ticket) => ticket.id === 9202)?.status === "closed" && ticketsApi.data.tickets.find((ticket) => ticket.id === 9201)?.adminReply.startsWith("Seu pedido já está a caminho"),
    closedText.slice(0, 200),
  );

  const { cookies } = await page.send("Network.getCookies", { urls: [`${base}/api/admin/kpis`] });
  const sessionCookie = cookies.find((item) => item.name === "mx_admin");
  await page.click("#admin-logout");
  await page.waitFor("!!document.querySelector('#admin-token')", { label: "tela de login depois de sair" });
  const afterLogout = await page.evaluate("fetch('/api/admin/kpis').then((response) => response.status)");
  check("painel: Sair encerra a sessão admin", afterLogout === 401, afterLogout);
  const replay = sessionCookie ? await fetch(`${base}/api/admin/kpis`, { headers: { Cookie: `mx_admin=${sessionCookie.value}` } }) : null;
  check(
    "painel: depois de sair, o cookie da sessão antiga é recusado pelo servidor e a chave de API segue valendo",
    Boolean(sessionCookie?.httpOnly) && replay?.status === 401 && (await api(base, "/kpis", adminToken)).status === 200,
    `${replay?.status} httpOnly=${sessionCookie?.httpOnly}`,
  );

  const fakeExtension = `(() => {
    document.documentElement.dataset.mellimaxDispatch = '1';
    window.__dispatch = [];
    document.addEventListener('mellimax:dispatch', (event) => {
      const payload = JSON.parse(event.detail);
      window.__dispatch.push(payload);
      setTimeout(() => document.dispatchEvent(new CustomEvent('mellimax:dispatch-saved', { detail: JSON.stringify({ ok: true, orderId: payload.orderId }) })), 150);
    });
    return true;
  })()`;
  await page.evaluate(fakeExtension);
  await signIn(page, adminToken);
  await idle(page, 3);
  check("extensão simulada: painel mostra Enviar para Extensão quando a extensão avisa a página", await page.exists("#dispatch-send-extension"));
  await page.click("#dispatch-send-extension");
  await page.waitFor("document.body.textContent.includes('pronto na extensão.')", { label: "confirmação de envio à extensão" });
  const sentToExtension = await page.evaluate("({ title: document.querySelector('#dispatch-title').textContent.trim(), payload: window.__dispatch[0] })");
  check(
    "extensão simulada: Enviar para Extensão manda o pedido aberto sem token nem valores",
    sentToExtension.payload?.orderId === 9102 &&
      sentToExtension.payload?.name === "Bruno Costa" &&
      sentToExtension.payload?.cpf === "15350946056" &&
      sentToExtension.payload?.complement === "" &&
      sentToExtension.payload?.items.length === 1 &&
      sentToExtension.title === "Despacho do pedido #9102" &&
      !("token" in sentToExtension.payload) &&
      !("total" in sentToExtension.payload),
    JSON.stringify(sentToExtension).slice(0, 260),
  );
  await shots(page, "11-painel-extensao-desktop");
  await page.click("#admin-logout");
  await page.waitFor("!!document.querySelector('#admin-token')", { label: "tela de login depois de sair" });

  const mobile = await newPage({ mobile: true });
  await mobile.goto("/painel-mx");
  await mobile.evaluate("document.documentElement.dataset.mellimaxDispatch = '1'; true");
  await signIn(mobile, adminToken);
  await idle(mobile, 3);
  await mobile.waitFor("!!document.querySelector('#dispatch-card') && !!document.querySelector('[data-order-row]')", { label: "card de despacho e fila no celular" });
  const mobileLayout = await mobile.evaluate(`(() => {
    const card = document.querySelector('#dispatch-card').getBoundingClientRect();
    const queue = document.querySelector('[data-order-row]').getBoundingClientRect();
    return { ...${VIEWPORT}, kpis: document.querySelectorAll('[data-kpi]').length, cardFirst: card.top < queue.top, store: !!document.querySelector('#cart-button'), title: document.querySelector('#dispatch-title')?.textContent.trim(), rows: ${ROWS}, wide: [...document.querySelectorAll('#root *')].filter((el) => el.getBoundingClientRect().right > 392).slice(0, 6).map((el) => el.tagName + '.' + String(el.className).slice(0, 50) + ' r=' + Math.round(el.getBoundingClientRect().right)) };
  })()`);
  check("mobile: painel em 390px sem rolagem horizontal, com 5 KPIs e sem Header da loja", mobileLayout.viewport === 390 && mobileLayout.overflow <= 0 && mobileLayout.kpis === 5 && !mobileLayout.store, JSON.stringify(mobileLayout));
  check("mobile: card de despacho vem antes da fila com o pedido mais antigo para enviar", mobileLayout.cardFirst && mobileLayout.title === "Despacho do pedido #9102" && mobileLayout.rows.join(",") === "9102,9103,9108", JSON.stringify(mobileLayout));
  await shots(mobile, "11-painel-mobile");
  const mobileCard = await mobile.evaluate(
    `(() => ({ ...${VIEWPORT}, fields: document.querySelectorAll('[data-copy]').length, checks: document.querySelectorAll('[data-check]').length, disabled: document.querySelector('#ship-submit').disabled }))()`,
  );
  check("mobile: card com os 9 blocos de cópia, as 4 conferências e envio bloqueado", mobileCard.fields === 9 && mobileCard.checks === 4 && mobileCard.disabled && mobileCard.viewport === 390 && mobileCard.overflow <= 0, JSON.stringify(mobileCard));
  check("mobile: Enviar para Extensão aparece com a extensão e não gera rolagem", (await mobile.exists("#dispatch-send-extension")) && (await noOverflow(mobile)) === "");
  await mobile.evaluate(fakeExtension);
  await mobile.click("#dispatch-send-extension");
  await mobile.waitFor("document.body.textContent.includes('pronto na extensão.')", { label: "envio à extensão no mobile" });
  check("mobile: Enviar para Extensão confirma o pedido na tela de 390px", true);
  await mobile.evaluate("document.querySelector('[data-check=\"cart\"]').scrollIntoView({ block: 'center' }); true");
  await shots(mobile, "11-painel-despacho-mobile");
  for (const key of ["cart", "origin", "address", "paid"]) await mobile.click(`[data-check="${key}"]`);
  await mobile.type("#tracking-code", "JTBR777888999");
  await mobile.type("#carrier", "J&T Express");
  await mobile.waitFor("!document.querySelector('#ship-submit').disabled", { label: "envio liberado no mobile" });
  await mobile.click("#ship-submit");
  await idle(mobile, 2);
  const mobileShipped = (await api(base, "/orders?status=shipped", adminToken)).data?.orders?.find((order) => order.id === 9102);
  check("mobile: salvar envio funciona", mobileShipped?.trackingCode === "JTBR777888999" && mobileShipped.carrier === "J&T Express", JSON.stringify(mobileShipped && [mobileShipped.trackingCode, mobileShipped.carrier]));
  check("mobile: nenhuma rolagem horizontal depois do envio", (await noOverflow(mobile)) === "", await noOverflow(mobile));
}
