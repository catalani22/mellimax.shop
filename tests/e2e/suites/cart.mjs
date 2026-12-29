import fs from "node:fs";
import path from "node:path";

export const title = "Carrinho e checkout";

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
const cpfMask = (digits) => digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
const cents = (value) => Math.round(value * 100);
const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value).replace(/\s/g, " ");
const clean = (value) => String(value ?? "").replace(/\s/g, " ").trim();
const breakdown = (subtotal, couponPercent = 0, method = "infinitepay") => {
  const total = cents(subtotal);
  const coupon = Math.round((total * couponPercent) / 100);
  const after = total - coupon;
  const payment = Math.round((after * (method === "infinitepay" ? 0 : 5)) / 100);
  return { subtotal: total / 100, coupon: coupon / 100, payment: payment / 100, total: (after - payment) / 100 };
};

const api = async (base, method, pathname, body, cookie) => {
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(method === "GET" ? {} : { Origin: base }), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: response.status,
    data: await response.json().catch(() => null),
    cookie: response.headers.getSetCookie().find((item) => item.startsWith("mm_session="))?.split(";")[0] ?? "",
  };
};
const sessionOf = (page) =>
  page.send("Network.getCookies", { urls: [page.base] }).then(({ cookies }) => {
    const session = cookies.find((cookie) => cookie.name === "mm_session");
    return session ? `mm_session=${session.value}` : "";
  });
const drawerOpen = "!!document.querySelector('#cart-drawer')";
const settled = (page) => page.waitFor("document.getAnimations().length === 0", { label: "animações concluídas" });
const drawerClosed = "!document.querySelector('#cart-drawer')";

export default async function run({ base, newPage, check, shots }) {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  const first = catalog.find((item) => item.id <= 60 && item.active && !item.variant_groups && !item.needs_choice && item.image_count >= 2);
  const second = catalog.find((item) => item.id <= 60 && item.active && !item.variant_groups && !item.needs_choice && item.id !== first.id && item.price_brl !== first.price_brl);

  const page = await newPage({ permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] });
  await page.goto(`/produto/${first.slug}`);
  await page.waitFor("!!document.querySelector('#add-to-cart')", { label: "página do produto" });
  const initial = await page.evaluate(`(() => ({ label: document.querySelector('#cart-button').getAttribute('aria-label'), badge: !!document.querySelector('#cart-count'), stored: localStorage.getItem('mm_cart') }))()`);
  check("carrinho começa vazio: sem contador e sem armazenamento", initial.label === "Carrinho: 0 itens" && !initial.badge && initial.stored === null, JSON.stringify(initial));
  const callsBefore = page.apiCalls().length;

  await page.click("#add-to-cart");
  await page.waitFor(drawerOpen, { label: "drawer do carrinho" });
  await settled(page);
  const opened = await page.evaluate(`(() => ({
    items: [...document.querySelectorAll('[data-cart-item]')].map((el) => Number(el.dataset.cartItem)),
    badge: document.querySelector('#cart-count')?.textContent.trim() ?? null,
    label: document.querySelector('#cart-button').getAttribute('aria-label'),
    expanded: document.querySelector('#cart-button').getAttribute('aria-expanded'),
    stored: JSON.parse(localStorage.getItem('mm_cart') || '[]').map((item) => item.id),
    focused: document.activeElement?.getAttribute('aria-label'),
    qty: document.querySelector('[data-cart-item] [aria-live]')?.textContent.trim()
  }))()`);
  check("Adicionar ao carrinho abre o drawer com o produto e o contador 1", opened.items.length === 1 && opened.items[0] === first.id && opened.badge === "1" && opened.label === "Carrinho: 1 item" && opened.expanded === "true" && opened.qty === "1", JSON.stringify(opened));
  check("carrinho fica salvo no localStorage", opened.stored.length === 1 && opened.stored[0] === first.id, JSON.stringify(opened.stored));
  check("drawer: foco vai para o botão Fechar", opened.focused === "Fechar carrinho", opened.focused);
  check("carrinho anônimo: zero chamadas /api", page.apiCalls().length === callsBefore, page.apiCalls().join(","));
  await shots(page, "8-carrinho-drawer-desktop");

  await page.click('[data-action="increase"]');
  await page.waitFor("document.querySelector('#cart-count')?.textContent.trim() === '2'", { label: "contador 2" });
  await page.click('[data-action="decrease"]');
  await page.waitFor("document.querySelector('#cart-count')?.textContent.trim() === '1'", { label: "contador 1" });
  check("drawer: aumenta e diminui a quantidade", (await page.evaluate("document.querySelector('[data-action=\"decrease\"]').disabled")) === true);
  await page.press("Escape");
  await page.waitFor(drawerClosed, { label: "drawer fechado" });
  check("drawer: Esc fecha e devolve o foco ao botão da página", (await page.evaluate("document.activeElement?.id")) === "add-to-cart", await page.evaluate("document.activeElement?.id"));

  await page.click("#cart-button");
  await page.waitFor(drawerOpen, { label: "drawer pelo ícone" });
  await settled(page);
  check("ícone do carrinho reabre o drawer com o item salvo", (await page.count("[data-cart-item]")) === 1);
  await page.goto(`/produto/${second.slug}`);
  await page.waitFor("!!document.querySelector('#add-to-cart')", { label: "segundo produto" });
  check("carrinho persiste depois de trocar de página", (await page.text("#cart-count")) === "1");
  await page.click("#add-to-cart");
  await page.waitFor("document.querySelectorAll('[data-cart-item]').length === 2", { label: "dois itens no drawer" });
  await settled(page);
  const both = (cents(first.price_brl) + cents(second.price_brl)) / 100;
  const subtotalShown = clean(await page.evaluate("document.querySelector('#cart-drawer footer p span:last-child').textContent"));
  check("drawer: subtotal soma os produtos", subtotalShown === money(both), `${subtotalShown} x ${money(both)}`);
  await page.click(`[data-cart-item="${first.id}"] [data-action="remove"]`);
  await page.waitFor("document.querySelectorAll('[data-cart-item]').length === 1", { label: "item removido" });
  check("drawer: remover tira o produto do carrinho", !(await page.exists(`[data-cart-item="${first.id}"]`)) && (await page.text("#cart-count")) === "1");
  check("visitante anônimo ainda sem chamadas /api", page.apiCalls().length === callsBefore, page.apiCalls().join(","));

  await page.press("Escape");
  await page.waitFor(drawerClosed);
  await page.click("#buy-now");
  await page.waitFor("location.pathname === '/checkout'", { label: "Comprar agora vai para /checkout" });
  await page.waitFor("!!document.querySelector('#tab-login')", { label: "login no checkout" });
  const qty = 2;
  const subtotal = (cents(second.price_brl) * qty) / 100;
  const anonymous = await page.evaluate(`(() => ({
    heading: document.querySelector('h1')?.textContent.trim(),
    products: document.querySelectorAll('[aria-label="Produtos do pedido"] li').length,
    badge: document.querySelector('#cart-count')?.textContent.trim() ?? null,
    total: document.querySelector('#checkout-total')?.textContent.trim(),
    line: document.querySelector('[aria-label="Produtos do pedido"] li p:nth-of-type(2)')?.textContent.trim()
  }))()`);
  check("Comprar agora soma ao carrinho e exige login", anonymous.heading === "Finalizar pedido" && /Entrar|Criar conta/.test(await page.text("main")) && anonymous.badge === "2" && anonymous.products === 1 && anonymous.line.startsWith("2 ×"), JSON.stringify(anonymous));
  check("checkout anônimo mostra o resumo com total no Pix", clean(anonymous.total) === money(breakdown(subtotal, 0, 'pix_cora').total), `${anonymous.total} x ${money(breakdown(subtotal, 0, 'pix_cora').total)}`);
  check("checkout anônimo só chama /api/auth/config", page.apiCalls().filter((call) => call !== "GET /api/auth/config").length === callsBefore, page.apiCalls().join(","));
  await shots(page, "8-checkout-login-desktop");

  const email = "carlos@example.com";
  const password = "senha-forte-123";
  const cpf = cpfFrom(810);
  await page.click("#tab-register");
  await page.waitFor("!!document.querySelector('input[name=\"cpf\"]')", { label: "cadastro no checkout" });
  await page.type('input[name="name"]', "Carlos Lima");
  await page.type('input[name="email"]', email);
  await page.type('input[name="cpf"]', cpf);
  await page.type('input[name="password"]', password);
  await page.type('input[name="confirm"]', password);
  await page.click("main form button[type='submit']");
  await page.waitFor("!!document.querySelector('#checkout-form')", { label: "formulário de checkout" });
  const prefill = await page.evaluate(`(() => ({
    name: document.querySelector('input[name="fullName"]').value,
    cpf: document.querySelector('input[name="cpf"]').value,
    payment: document.querySelector('input[name="paymentMethod"]:checked').value,
    coupon: document.querySelector('#coupon-code').value,
    badge: document.querySelector('#cart-count')?.textContent.trim() ?? null
  }))()`);
  check("cadastro no checkout libera o formulário com nome e CPF da conta", prefill.name === "Carlos Lima" && prefill.cpf === cpfMask(cpf) && prefill.badge === "2", JSON.stringify(prefill));
  check("Pix Direto (Cora) é a forma de pagamento padrão", prefill.payment === "pix_cora", prefill.payment);
  check("conta sem cupom Genius: campo do cupom vazio", prefill.coupon === "", prefill.coupon);

  await page.click("#checkout-submit");
  await page.waitFor("document.querySelector('#checkout-error')?.textContent.includes('Confira os campos')", { label: "aviso de campos obrigatórios" });
  const missing = await page.evaluate(`[...document.querySelectorAll('[aria-invalid="true"]')].map((el) => el.name).sort()`);
  check("checkout: campos obrigatórios destacados sem chamar a API", missing.join(",") === "birthDate,cep,city,neighborhood,number,phone,state,street" && !page.apiCalls().includes("POST /api/orders"), missing.join(","));
  await shots(page, "8-checkout-validacao-desktop");

  const cookie = await sessionOf(page);
  for (const network of ["whatsapp", "facebook", "x"]) {
    const begun = await api(base, "POST", "/api/genius/share", { productId: first.id, network }, cookie);
    await pause(2300);
    const done = await api(base, "POST", "/api/genius/share/complete", { ticket: begun.data?.ticket }, cookie);
    check(`compartilhamento ${network} validado pela API`, begun.status === 200 && done.status === 200 && done.data?.counted === true, `${begun.status} ${done.status} ${JSON.stringify(done.data)}`);
  }
  const summary = await api(base, "GET", "/api/genius/summary", undefined, cookie);
  const couponCode = summary.data?.coupon?.code ?? "";
  check("três compartilhamentos liberam o cupom Genius de 10%", summary.data?.level === 1 && summary.data?.discountPercent === 10 && /^GENIUS-[A-HJ-KM-NP-Z2-9]{8}$/.test(couponCode), JSON.stringify(summary.data && { level: summary.data.level, discountPercent: summary.data.discountPercent }));

  await page.goto("/checkout");
  await page.waitFor("!!document.querySelector('#checkout-form')", { label: "checkout com cupom" });
  await page.waitFor("document.querySelector('#coupon-code').value !== ''", { label: "cupom preenchido sozinho" });
  const withCoupon = await page.evaluate(`(() => ({ coupon: document.querySelector('#coupon-code').value, status: document.querySelector('#coupon-title').parentElement.querySelector('[role="status"]')?.textContent.trim() ?? '', total: document.querySelector('#checkout-total').textContent.trim() }))()`);
  check("checkout: cupom Genius ativo é aplicado sozinho", withCoupon.coupon === couponCode && /10% OFF aplicado/.test(withCoupon.status), JSON.stringify(withCoupon));
  check("checkout: total com cupom e Pix recalculado", clean(withCoupon.total) === money(breakdown(subtotal, 10, 'pix_cora').total), `${withCoupon.total} x ${money(breakdown(subtotal, 10, 'pix_cora').total)}`);

  await page.click("#payment-infinitepay");
  await page.waitFor("document.querySelector('#checkout-total').textContent.trim() !== " + JSON.stringify(withCoupon.total), { label: "total no cartão" });
  const cardTotal = clean(await page.text("#checkout-total"));
  const installments = clean(await page.evaluate("document.querySelector('#payment-infinitepay').textContent"));
  check("cartão: total sem desconto de pagamento, selo Até 12x e nota do Pix automático com 5% OFF", cardTotal === money(breakdown(subtotal, 10, 'infinitepay').total) && /Até 12x · Aprovação rápida/.test(installments) && /cartão em até 12x ou Pix automático com 5% OFF/.test(installments) && !/sem juros/.test(installments), `${cardTotal} x ${money(breakdown(subtotal, 10, 'infinitepay').total)} | ${installments}`);
  check("cartão: resumo mostra até 12x sem prometer isenção de juros", clean(await page.evaluate("document.querySelector('aside[aria-labelledby=\"summary-title\"]').textContent")).includes(`até 12x de ${money(breakdown(subtotal, 10, 'infinitepay').total / 12)}`) && !/sem juros/.test(clean(await page.evaluate("document.querySelector('aside[aria-labelledby=\"summary-title\"]').textContent"))));
  await page.click("#payment-crypto_nowpayments");
  const cryptoTotal = clean(await page.text("#checkout-total"));
  check("cripto: 5% OFF sobre o valor com cupom", cryptoTotal === money(breakdown(subtotal, 10, 'crypto_nowpayments').total), `${cryptoTotal} x ${money(breakdown(subtotal, 10, 'crypto_nowpayments').total)}`);
  await page.click("#payment-pix_cora");
  const pixTotal = clean(await page.text("#checkout-total"));
  check("pix: mesmo total da cripto", pixTotal === cryptoTotal && pixTotal !== cardTotal, `${pixTotal} x ${cardTotal}`);

  await page.setValue("#coupon-code", "GENIUS-ZZZZZZZZ");
  await page.click("#coupon-apply");
  await page.waitFor("(() => { const el = document.querySelector('#coupon-title').parentElement.querySelector('[role=\"alert\"]'); return !!el && el.textContent.includes('Cupom inválido'); })()", { label: "aviso de cupom inválido" });
  check("cupom inválido mostra aviso e tira o desconto", clean(await page.text("#checkout-total")) === money(breakdown(subtotal, 0, 'pix_cora').total));
  await page.setValue("#coupon-code", couponCode);
  await page.click("#coupon-apply");
  await page.waitFor("(() => { const el = document.querySelector('#coupon-title').parentElement.querySelector('[role=\"status\"]'); return !!el && el.textContent.includes('10% OFF aplicado'); })()", { label: "cupom válido reaplicado" });
  check("cupom válido volta a aplicar 10%", clean(await page.text("#checkout-total")) === money(breakdown(subtotal, 10, 'pix_cora').total));
  await shots(page, "8-checkout-desktop");

  await page.setValue('input[name="birthDate"]', "1990-05-12");
  await page.type('input[name="phone"]', "11988887777");
  await page.type('input[name="cep"]', "01310000");
  await page.evaluate("(() => { document.querySelector('input[name=\"cep\"]').blur(); return true; })()");
  await page.waitFor("document.querySelector('input[name=\"city\"]').value !== ''", { label: "ViaCEP no checkout", timeout: 20000 });
  await page.type('input[name="number"]', "1000");
  await page.type('input[name="complement"]', "apto 12");
  const delivery = clean(await page.evaluate("document.querySelector('aside[aria-labelledby=\"summary-title\"]').textContent"));
  check("resumo mostra prazo de entrega e frete grátis", /Entrega em todo Brasil de 4 a 8 dias úteis/.test(delivery) && /Frete\s*Grátis/.test(delivery), delivery.slice(0, 160));

  await page.click("#checkout-submit");
  await page.waitFor("/^\\/pedido\\/\\d+$/.test(location.pathname)", { label: "página do pedido" });
  await page.waitFor("!!document.querySelector('[data-order-status]')", { label: "detalhes do pedido" });
  const orderId = Number((await page.url()).split("/").pop());
  const expected = breakdown(subtotal, 10, 'pix_cora');
  const orderPage = await page.evaluate(`(() => {
    const totals = [...document.querySelectorAll('aside[aria-labelledby="order-total-title"] dl > div')].map((row) => [row.querySelector('dt').textContent.trim(), row.querySelector('dd').textContent.trim()]);
    return {
      heading: document.querySelector('h1')?.textContent.trim(),
      status: document.querySelector('[data-order-status]')?.textContent.trim(),
      items: [...document.querySelectorAll('section[aria-labelledby="order-items-title"] li')].map((li) => li.querySelector('p:nth-of-type(2)').textContent.trim()),
      totals,
      badge: document.querySelector('#cart-count')?.textContent.trim() ?? null,
      stored: localStorage.getItem('mm_cart'),
      shipping: document.querySelector('address')?.textContent.replace(/\\s+/g, ' ').trim(),
      notice: document.querySelector('section[aria-labelledby="order-payment-title"]')?.textContent.replace(/\\s+/g, ' ').trim()
    };
  })()`);
  check("pedido criado com status Aguardando pagamento", orderPage.heading === `Pedido #${orderId}` && orderPage.status === "Aguardando pagamento", JSON.stringify({ heading: orderPage.heading, status: orderPage.status }));
  check("pedido: itens com quantidade e preço unitário", orderPage.items.length === 1 && clean(orderPage.items[0]).startsWith(`2 × ${money(second.price_brl)}`), JSON.stringify(orderPage.items));
  const totalsMap = Object.fromEntries(orderPage.totals.map(([label, value]) => [clean(label), clean(value)]));
  check(
    "pedido: totais com cupom e Pix",
    totalsMap.Subtotal === money(expected.subtotal) && totalsMap["Cupom Genius " + couponCode] === "−" + money(expected.coupon) && totalsMap["Desconto no Pix Direto (Cora)"] === "−" + money(expected.payment) && totalsMap.Total === money(expected.total),
    JSON.stringify(totalsMap),
  );
  check("pedido: endereço com complemento e dados de quem recebe", /Carlos Lima/.test(orderPage.shipping) && /apto 12/.test(orderPage.shipping) && /01310-000/.test(orderPage.shipping) && /Nascimento 12\/05\/1990/.test(orderPage.shipping), orderPage.shipping.slice(0, 200));
  check("carrinho esvaziado depois do pedido", orderPage.badge === null && orderPage.stored === null, JSON.stringify({ badge: orderPage.badge, stored: orderPage.stored }));
  check("pedido Pix Direto: orientação de pagamento com o valor do pedido", /Pague .* por Pix para confirmar o pedido/.test(orderPage.notice) && orderPage.notice.includes(money(expected.total)) && !/Pagamento online ainda não disponível/.test(orderPage.notice), orderPage.notice.slice(0, 200));
  const stored = await api(base, "GET", `/api/orders/${orderId}`, undefined, cookie);
  const order = stored.data?.order ?? {};
  const pixScreen = await page.evaluate(`(() => ({
    size: Number(document.querySelector('[data-pix-payment] svg[data-qr-size]')?.dataset.qrSize ?? 0),
    modules: (document.querySelector('[data-pix-payment] svg path')?.getAttribute('d') ?? '').split('h1v1h-1z').length - 1,
    external: document.querySelectorAll('[data-pix-payment] img, [data-pix-payment] image').length,
    code: document.querySelector('#pix-code')?.value ?? '',
    copy: document.querySelector('#pix-copy')?.textContent.trim() ?? '',
    whatsapp: document.querySelector('#pix-whatsapp')?.getAttribute('href') ?? '',
    polling: document.querySelector('[data-order-polling]')?.textContent.trim() ?? ''
  }))()`);
  check("Pix Direto: QR Code desenhado em SVG no navegador, sem imagem externa", pixScreen.size === 49 && pixScreen.modules > 700 && pixScreen.external === 0, JSON.stringify(pixScreen).slice(0, 200));
  check("Pix Direto: copia e cola traz o mesmo BR Code da API, com o botão Copiar código Pix e a verificação automática", pixScreen.code === stored.data?.order?.payment?.brCode && pixScreen.code.length > 140 && pixScreen.copy === "Copiar código Pix" && /Verificando o pagamento automaticamente/.test(pixScreen.polling), JSON.stringify({ code: pixScreen.code.slice(0, 40), copy: pixScreen.copy, polling: pixScreen.polling }));
  check("Pix Direto: botão de comprovante abre o WhatsApp (21) 98627-1011", pixScreen.whatsapp.startsWith("https://wa.me/5521986271011?text=") && decodeURIComponent(pixScreen.whatsapp).includes(`pedido #${orderId}`), pixScreen.whatsapp.slice(0, 80));
  await page.click("#pix-copy");
  await page.waitFor("document.querySelector('#pix-copy')?.textContent.includes('Copiado!')", { label: "código Pix copiado" });
  const clipped = await page.evaluate("navigator.clipboard.readText()");
  check("Pix Direto: Copiar código Pix leva o BR Code para a área de transferência", clipped === pixScreen.code, String(clipped).slice(0, 40));
  await shots(page, "8-pedido-desktop");

  check(
    "API: pedido gravado como aguardando pagamento com endereço completo",
    stored.status === 200 && order.status === "awaiting_payment" && order.paymentMethod === "pix_cora" && order.total === expected.total && order.couponDiscount === expected.coupon && order.paymentDiscount === expected.payment && order.couponCode === couponCode && order.items?.[0]?.qty === 2 && order.items?.[0]?.unitPrice === second.price_brl && order.items?.[0]?.sku === second.sku && order.shipping?.complement === "apto 12" && order.shipping?.birthDate === "1990-05-12" && order.shipping?.cpf === cpf && order.shipping?.fullName === "Carlos Lima",
    JSON.stringify(order).slice(0, 300),
  );
  check("API: pedido Pix Direto devolve o txid derivado do pedido e um BR Code completo", order.payment?.method === "pix_cora" && order.payment?.status === "awaiting" && order.payment?.txid === `MMLX${String(orderId).padStart(8, "0")}` && order.payment?.url === null && /^00020126[0-9]{2}0014br\.gov\.bcb\.pix01/.test(order.payment?.brCode ?? "") && /52040000530398654[0-9]{2}[0-9.]+5802BR5914MELLI MAX SHOP6006CAMPOS62[0-9]{2}05[0-9]{2}MMLX[0-9]{8}6304[0-9A-F]{4}$/.test(order.payment?.brCode ?? ""), JSON.stringify(order.payment).slice(0, 220));
  const tampered = await api(base, "POST", "/api/orders", { items: [{ productId: second.id, qty: 1, price: 1 }], paymentMethod: "pix_cora", shipping: order.shipping, expectedSubtotal: 1 }, cookie);
  check("API: preço alterado no navegador é recusado (409) com o valor real", tampered.status === 409 && tampered.data?.priceChanged === true && tampered.data?.subtotal === second.price_brl, `${tampered.status} ${JSON.stringify(tampered.data).slice(0, 160)}`);
  const forged = await api(base, "POST", "/api/orders", { items: [{ productId: 999999, qty: 1 }], paymentMethod: "pix_cora", shipping: order.shipping }, cookie);
  check("API: produto inexistente é recusado (409)", forged.status === 409 && Array.isArray(forged.data?.unavailable), `${forged.status}`);
  const anonymousOrder = await api(base, "GET", `/api/orders/${orderId}`);
  check("API: pedido não aparece para visitante anônimo (401)", anonymousOrder.status === 401, anonymousOrder.status);

  const other = await api(base, "POST", "/api/auth/register", { name: "Bia Souza", email: "bia.pedidos@example.com", cpf: cpfFrom(820), password });
  check("segunda conta criada", other.status === 201, other.status);
  const otherSession = other.cookie;
  const foreign = await api(base, "GET", `/api/orders/${orderId}`, undefined, otherSession);
  const foreignList = await api(base, "GET", "/api/orders", undefined, otherSession);
  check("API: pedido de outro cliente dá 404 e a lista dele vem vazia", foreign.status === 404 && foreignList.status === 200 && Array.isArray(foreignList.data?.orders) && foreignList.data.orders.length === 0, `${foreign.status} ${foreignList.status}`);
  const mine = await api(base, "GET", "/api/orders", undefined, cookie);
  check("API: lista do dono traz o pedido", mine.status === 200 && mine.data?.orders?.length === 1 && mine.data.orders[0].id === orderId && mine.data.orders[0].shipping === null, JSON.stringify(mine.data).slice(0, 160));
  const couponAfter = await api(base, "GET", "/api/genius/summary", undefined, cookie);
  check("cupom continua ativo depois do pedido (queima só no pagamento)", couponAfter.data?.coupon?.status === "active" && couponAfter.data?.coupon?.timesUsed === 0, JSON.stringify(couponAfter.data?.coupon));

  await page.goto("/minha-conta");
  await page.waitFor("document.body.textContent.includes('Olá, Carlos')", { label: "minha conta" });
  await page.click("#tab-pedidos");
  await page.waitFor("!!document.querySelector('[data-order]')", { label: "lista de pedidos" });
  const listed = await page.evaluate(`(() => { const el = document.querySelector('[data-order]'); return { id: Number(el.dataset.order), link: el.querySelector('a')?.getAttribute('href'), text: el.textContent.replace(/\\s+/g, ' ').trim() }; })()`);
  check("aba Meus pedidos lista o pedido com status, forma e total", listed.id === orderId && listed.link === `/pedido/${orderId}` && /Aguardando pagamento/.test(listed.text) && listed.text.includes(money(expected.total)) && listed.text.includes("Pix"), JSON.stringify(listed).slice(0, 240));
  check("aba Meus pedidos sem aviso de Em breve", !/Em breve/.test(await page.text("#account-panel")));
  await shots(page, "8-conta-pedidos-desktop");
  await page.click(`[data-order="${orderId}"] a`);
  await page.waitFor(`location.pathname === '/pedido/${orderId}'`, { label: "pedido pela lista" });
  await page.waitFor(`document.querySelector("h1")?.textContent.trim() === "Pedido #${orderId}" && !!document.querySelector('[data-order-status]')`, { label: "detalhes pela lista" });
  check("Meus pedidos leva à página do pedido", clean(await page.text("h1")) === `Pedido #${orderId}`, `${await page.text("h1")} | ${await page.url()}`);

  await page.goto("/checkout");
  await page.waitFor("document.body.textContent.includes('Seu carrinho está vazio')", { label: "checkout vazio" });
  check("/checkout com carrinho vazio orienta a voltar à loja", (await page.count('a[href="/"]')) >= 1);

  const empty = await newPage({});
  await empty.goto("/minha-conta");
  await empty.waitFor("!!document.querySelector('#tab-login')", { label: "login da segunda conta" });
  await empty.type('input[name="email"]', "bia.pedidos@example.com");
  await empty.type('input[name="password"]', password);
  await empty.click('button[type="submit"]');
  await empty.waitFor("document.body.textContent.includes('Olá, Bia')", { label: "segunda conta logada" });
  await empty.click("#tab-pedidos");
  await empty.waitFor("document.querySelector('#account-panel').textContent.includes('ainda não fez')", { label: "lista vazia" });
  check("Meus pedidos sem compras mostra estado vazio", /Você ainda não fez nenhum pedido/.test(await empty.text("#account-panel")) && !/Em breve/.test(await empty.text("#account-panel")));
  await empty.goto("/pedido/abc");
  await empty.waitFor("document.body.textContent.includes('Pedido não encontrado')", { label: "pedido inexistente" });
  check("/pedido com id inválido mostra Pedido não encontrado", true);

  const mobile = await newPage({ mobile: true });
  await mobile.goto(`/produto/${first.slug}`);
  await mobile.waitFor("!!document.querySelector('#add-to-cart')", { label: "produto no mobile" });
  await mobile.evaluate("document.querySelector('#add-to-cart').click(); true");
  await mobile.waitFor(drawerOpen, { label: "drawer mobile" });
  await settled(mobile);
  const mobileDrawer = await mobile.evaluate(`(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, width: document.querySelector('#cart-drawer').getBoundingClientRect().width, viewport: window.innerWidth, bodyOverflow: document.body.style.overflow }))()`);
  check("mobile: drawer do carrinho cabe na tela sem rolagem horizontal", mobileDrawer.overflow <= 0 && mobileDrawer.width <= mobileDrawer.viewport && mobileDrawer.bodyOverflow === "hidden", JSON.stringify(mobileDrawer));
  await shots(mobile, "8-carrinho-drawer-mobile");
  await mobile.evaluate("document.querySelector('#cart-checkout').click(); true");
  await mobile.waitFor("location.pathname === '/checkout'", { label: "checkout mobile" });
  await mobile.waitFor("!!document.querySelector('#tab-login')", { label: "login mobile" });
  check("mobile: /checkout sem rolagem horizontal", (await mobile.evaluate("document.documentElement.scrollWidth - window.innerWidth")) <= 0);
  await shots(mobile, "8-checkout-login-mobile");

  const mobileUser = await newPage({ mobile: true });
  await mobileUser.goto("/minha-conta");
  await mobileUser.waitFor("!!document.querySelector('#tab-login')", { label: "login mobile" });
  await mobileUser.type('input[name="email"]', "bia.pedidos@example.com");
  await mobileUser.type('input[name="password"]', password);
  await mobileUser.click('button[type="submit"]');
  await mobileUser.waitFor("document.body.textContent.includes('Olá, Bia')", { label: "login mobile ok" });
  await mobileUser.goto(`/produto/${second.slug}`);
  await mobileUser.waitFor("!!document.querySelector('#buy-now')", { label: "produto mobile" });
  await mobileUser.evaluate("document.querySelector('#buy-now').click(); true");
  await mobileUser.waitFor("location.pathname === '/checkout' && !!document.querySelector('#checkout-form')", { label: "formulario mobile" });
  const mobileForm = await mobileUser.evaluate(`(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, prefill: document.querySelector('input[name="fullName"]').value, options: [...document.querySelectorAll('[name="paymentMethod"]')].map((el) => el.value) }))()`);
  check("mobile: formulário de checkout completo sem rolagem horizontal", mobileForm.overflow <= 0 && mobileForm.prefill === "Bia Souza" && mobileForm.options.join(",") === "pix_cora,infinitepay,crypto_nowpayments", JSON.stringify(mobileForm));
  const mobileOptions = await mobileUser.evaluate(`[...document.querySelectorAll('[role="radiogroup"] > label')].map((label) => ({ id: label.id, badge: label.querySelector('[data-payment-badge]')?.textContent.trim() ?? '', disabled: label.querySelector('input')?.disabled ?? null }))`);
  check(
    "checkout: três formas na ordem de prioridade, cada uma com o selo curto",
    JSON.stringify(mobileOptions) ===
      JSON.stringify([
        { id: "payment-pix_cora", badge: "5% OFF · Instantâneo", disabled: false },
        { id: "payment-infinitepay", badge: "Até 12x · Aprovação rápida", disabled: false },
        { id: "payment-crypto_nowpayments", badge: "5% OFF · BTC / USDC", disabled: false },
      ]),
    JSON.stringify(mobileOptions),
  );
  await shots(mobileUser, "8-checkout-mobile");
}
