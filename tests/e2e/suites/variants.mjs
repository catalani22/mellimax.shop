import { choiceProduct, fixtureProducts, kitProduct, variantProduct } from "./fixtureProducts.mjs";

export const title = "Variações reais no produto";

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
const clean = (value) => String(value ?? "").replace(/\s/g, " ").trim();

const api = async (base, method, pathname, body, headers = {}) => {
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(method === "GET" ? {} : { Origin: base }), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, data: await response.json().catch(() => null) };
};

const shipping = () => ({
  fullName: "Carlos Lima",
  cpf: "529.982.247-25",
  birthDate: "1990-05-12",
  phone: "(11) 98888-7777",
  cep: "01310-000",
  street: "Avenida Paulista",
  number: "1000",
  complement: "",
  neighborhood: "Bela Vista",
  city: "São Paulo",
  state: "SP",
});

export default async function run({ base, newPage, check, adminToken, shots }) {
  const fixture = variantProduct();
  if (!fixture) {
    check("variações: o catálogo publica pelo menos um produto com variações reais", false, "nenhum produto com variações nos shards");
    return;
  }
  const { product, variants } = fixture;
  const attributes = Object.entries(variants.attributes).filter(([, values]) => values.length >= 2);
  check("variações: o produto de teste tem atributos com mais de uma opção", attributes.length >= 1, JSON.stringify(Object.keys(variants.attributes)));

  const page = await newPage({});
  await page.goto(`/produto/${product.slug}`);
  await page.waitFor("document.querySelectorAll('#variant-picker [role=radio]').length > 1", { label: "seletores de variação" });
  const radios = await page.evaluate("[...document.querySelectorAll('#variant-picker [role=radio]')].map((el) => ({ value: el.dataset.variantValue, disabled: el.disabled }))");
  check("variações: cada opção é um botão com estado, e combinações inexistentes aparecem desabilitadas", radios.length >= 2 && radios.some((radio) => !radio.disabled), JSON.stringify(radios.slice(0, 6)));

  await page.click("#add-to-cart");
  await page.waitFor("!!document.querySelector('#variant-error')", { label: "aviso para escolher a variação" });
  const blocked = await page.evaluate("(() => ({ error: document.querySelector('#variant-error')?.textContent.trim() ?? '', drawer: !!document.querySelector('#cart-drawer'), count: document.querySelector('#cart-count')?.textContent.trim() ?? '0' }))()");
  check("variações: sem escolher a opção o produto não entra no carrinho e o site explica o motivo", blocked.error.includes("Escolha as opções") && !blocked.drawer && blocked.count === "0", JSON.stringify(blocked));

  const groups = await page.evaluate("document.querySelectorAll('[data-variant-attribute]').length");
  for (let group = 0; group < groups; group++) {
    await page.evaluate(`(() => { const option = document.querySelectorAll('[data-variant-attribute]')[${group}].querySelector('[role=radio]:not([disabled])'); option?.click(); return !!option; })()`);
  }
  await page.waitFor("document.querySelectorAll('#variant-picker [aria-checked=true]').length > 0", { label: "opção marcada" });
  const chosen = await page.evaluate("(() => ({ names: [...document.querySelectorAll('[data-variant-attribute]')].map((el) => el.dataset.variantAttribute), values: [...document.querySelectorAll('#variant-picker [aria-checked=true]')].map((el) => el.dataset.variantValue) }))()");
  const label = chosen.names.map((name, index) => `${name}: ${chosen.values[index]}`).join("; ");
  check("variações: escolher marca a opção e o rótulo segue nome: valor", chosen.values.length === chosen.names.length && chosen.values.length >= 1, JSON.stringify(chosen));

  await page.click("#add-to-cart");
  await page.waitFor("!!document.querySelector('#cart-drawer [data-cart-variant-label]')", { label: "variação no carrinho" });
  const inCart = clean(await page.text("#cart-drawer [data-cart-variant-label]"));
  check("variações: o carrinho mostra a variação escolhida", inCart === label, `${inCart} x ${label}`);
  await shots(page, "8-variacao-carrinho-desktop");
  await page.click('[aria-label="Fechar carrinho"]');
  await page.waitFor("!document.querySelector('#cart-drawer')", { label: "carrinho fechado" });

  const kit = kitProduct();
  if (!kit) check("variações: o catálogo publica um kit multi-quantidade com preço próprio", false, "nenhum kit com preço nos shards");
  else {
    const brl = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value).replace(/\s/g, " ");
    const money = brl(kit.option.price);
    const base = brl(kit.product.price_brl);
    await page.goto(`/produto/${kit.product.slug}`);
    await page.waitFor(`!!document.querySelector('#variant-picker [data-variant-value="${kit.value}"]')`, { label: "kit com preço" });
    check("variações: kit multi-quantidade abre com o preço de 1 unidade", clean(await page.text("[data-price]")) === base, `${await page.text("[data-price]")} x ${base}`);
    await page.evaluate(`document.querySelector('#variant-picker [data-variant-value="${kit.value}"]').click(); true`);
    await page.waitFor(`document.querySelector('#variant-picker [data-variant-value="${kit.value}"]')?.getAttribute('aria-checked') === 'true'`, { label: "quantidade marcada" });
    check("variações: escolher 2 unidades muda o preço, o Pix de 5% e a parcela na hora", clean(await page.text("[data-price]")) === money && clean(await page.text("main span.text-2xl.text-selo-verde")) !== base, `${await page.text("[data-price]")} x ${money}`);
    await page.click("#add-to-cart");
    await page.waitFor("!!document.querySelector('#cart-drawer [data-cart-variant]')", { label: "kit no carrinho" });
    const kitLine = await page.evaluate("(() => { const line = [...document.querySelectorAll('#cart-drawer [data-cart-item]')].find((el) => el.dataset.cartVariant === 'Quantidade: ' + " + JSON.stringify(kit.value) + "); return line ? { total: line.querySelector('p.text-sm.font-bold.tabular-nums')?.textContent.trim() ?? '', label: line.dataset.cartVariant } : null; })()");
    check("variações: o carrinho leva o preço do kit e o rótulo Quantidade", kitLine && clean(kitLine.total) === money && kitLine.label === `Quantidade: ${kit.value}`, JSON.stringify(kitLine));
    await page.evaluate(`document.querySelector('#cart-drawer [data-cart-variant^="Quantidade:"] [data-action=remove]').click(); true`);
    await page.waitFor(`!document.querySelector('#cart-drawer [data-cart-variant^="Quantidade:"]')`, { label: "kit removido" });
    await page.click('[aria-label="Fechar carrinho"]');
    await page.waitFor("!document.querySelector('#cart-drawer')", { label: "carrinho fechado de novo" });
  }

  const simple = fixtureProducts()[0];
  await page.goto(`/produto/${simple.slug}`);
  await page.waitFor("!!document.querySelector('#product-note') && !document.querySelector('#variant-picker')", { label: "campo de observação" });
  await page.type("#product-note", "Prefiro na cor azul");
  await page.click("#add-to-cart");
  await page.waitFor("document.querySelectorAll('#cart-drawer [data-cart-item]').length === 2", { label: "segundo item no carrinho" });
  const note = clean(await page.evaluate("document.querySelector('#cart-drawer [data-cart-item]:last-child [data-cart-variant-label]')?.textContent"));
  check("sem variação mapeada: a observação opcional vai junto do item", note === "Obs.: Prefiro na cor azul", note);
  await page.evaluate("document.querySelector('#cart-drawer [data-cart-item]:last-child [data-action=remove]').click(); true");
  await page.waitFor("document.querySelectorAll('#cart-drawer [data-cart-item]').length === 1", { label: "observação removida" });

  const choice = choiceProduct();
  if (!choice) check("observação obrigatória: o catálogo publica produto sem seletor que exige cor ou modelo", false, "nenhum produto marcado");
  else {
    await page.goto(`/produto/${choice.slug}`);
    await page.waitFor("!!document.querySelector('#product-note') && !document.querySelector('#variant-picker')", { label: "observação obrigatória" });
    const asked = await page.evaluate("(() => ({ label: document.querySelector('label[for=product-note] span')?.textContent.trim() ?? '', hint: document.querySelector('#product-note-hint')?.textContent.trim() ?? '', required: document.querySelector('#product-note')?.required, quick: document.querySelector('#product-note-random')?.textContent.trim() ?? '' }))()");
    check("observação obrigatória: produto sem seletor com várias cores ou modelos pede a cor e/ou modelo e oferece o atalho", asked.label.includes("(obrigatório)") && asked.hint === "Escreva a cor e/ou modelo desejado" && asked.required === true && asked.quick === "Sem preferência / enviar aleatório", JSON.stringify(asked));
    const beforeCount = await page.text("#cart-count");
    await page.click("#add-to-cart");
    await page.waitFor("!!document.querySelector('#variant-error')", { label: "aviso da observação" });
    const blockedNote = await page.evaluate("(() => ({ error: document.querySelector('#variant-error')?.textContent.trim() ?? '', drawer: !!document.querySelector('#cart-drawer'), count: document.querySelector('#cart-count')?.textContent.trim() ?? '0', focused: document.activeElement?.id }))()");
    check("observação obrigatória: sem a cor não entra no carrinho e o campo recebe o foco", blockedNote.error === "Escreva a cor e/ou modelo desejado, ou toque em Sem preferência / enviar aleatório." && !blockedNote.drawer && blockedNote.count === beforeCount && blockedNote.focused === "product-note", JSON.stringify(blockedNote));
    await page.click("#product-note-random");
    await page.waitFor(`document.querySelector('#product-note')?.value === "Sem preferência / enviar aleatório" && !document.querySelector('#variant-error')`, { label: "atalho preenche" });
    check("observação obrigatória: 1 clique em Sem preferência preenche e limpa o aviso", true);
    await page.click("#add-to-cart");
    await page.waitFor("!!document.querySelector('#cart-drawer [data-cart-variant]')", { label: "observação no carrinho" });
    const randomLine = await page.evaluate("(() => { const line = [...document.querySelectorAll('#cart-drawer [data-cart-item]')].find((el) => el.dataset.cartVariant === 'Obs.: Sem preferência / enviar aleatório'); return !!line; })()");
    check("observação obrigatória: o atalho leva a escolha para o carrinho sem travar a compra", randomLine);
    await page.evaluate("document.querySelector('#cart-drawer [data-cart-variant^=\"Obs.: Sem preferência\"] [data-action=remove]')?.click(); true");
    await page.waitFor("!document.querySelector('#cart-drawer [data-cart-variant^=\"Obs.: Sem preferência\"]')", { label: "item do atalho removido" });
    await page.click('[aria-label="Fechar carrinho"]');
    await page.waitFor("!document.querySelector('#cart-drawer')", { label: "carrinho fechado após atalho" });
    const credentialsRandom = { name: "Carlos Lima", email: "aleatorio@example.com", cpf: cpfFrom(931), password: "senha-forte-123" };
    const registeredRandom = await api(base, "POST", "/api/auth/register", credentialsRandom);
    const loginRandom = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ email: credentialsRandom.email, password: credentialsRandom.password }),
    });
    const cookieRandom = loginRandom.headers.getSetCookie().find((item) => item.startsWith("mm_session="))?.split(";")[0] ?? "";
    const orderRandom = await api(base, "POST", "/api/orders", { items: [{ productId: choice.id, qty: 1, variantLabel: "Obs.: Sem preferência / enviar aleatório", variantSku: "" }], paymentMethod: "pix_cora", shipping: shipping() }, { Cookie: cookieRandom });
    const adminRandom = await api(base, "GET", "/api/admin/orders", undefined, { Authorization: `Bearer ${adminToken}` });
    const detailRandom = await api(base, "GET", `/api/orders/${orderRandom.data?.orderId}`, undefined, { Cookie: cookieRandom });
    check("observação obrigatória: a escolha fica gravada no pedido e chega ao painel", registeredRandom.status === 201 && orderRandom.status === 201 && detailRandom.data?.order?.items?.[0]?.variantLabel === "Obs.: Sem preferência / enviar aleatório" && JSON.stringify(adminRandom.data).includes("Obs.: Sem preferência / enviar aleatório"), `${orderRandom.status} ${JSON.stringify(orderRandom.data).slice(0, 100)}`);
  }

  const credentials = { name: "Carlos Lima", email: "variacoes@example.com", cpf: cpfFrom(930), password: "senha-forte-123" };
  const registered = await api(base, "POST", "/api/auth/register", credentials);
  check("variações: conta de teste criada", registered.status === 201, String(registered.status));
  const login = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ email: credentials.email, password: credentials.password }),
  });
  const cookie = login.headers.getSetCookie().find((item) => item.startsWith("mm_session="))?.split(";")[0] ?? "";
  const created = await api(
    base,
    "POST",
    "/api/orders",
    { items: [{ productId: product.id, qty: 1, variantLabel: label, variantSku: "OPT-E2E" }], paymentMethod: "pix_cora", shipping: shipping() },
    { Cookie: cookie },
  );
  check("variações: o pedido aceita a variação escolhida", created.status === 201 && created.data?.orderId > 0, `${created.status} ${JSON.stringify(created.data).slice(0, 120)}`);
  const orderId = created.data?.orderId;
  const detail = await api(base, "GET", `/api/orders/${orderId}`, undefined, { Cookie: cookie });
  check("variações: a API devolve a variação gravada no item", detail.data?.order?.items?.[0]?.variantLabel === label && detail.data.order.items[0].variantSku === "OPT-E2E", JSON.stringify(detail.data?.order?.items?.[0] ?? detail.data).slice(0, 160));
  const admin = await api(base, "GET", `/api/admin/orders?q=${orderId}`, undefined, { Authorization: `Bearer ${adminToken}` });
  check("variações: o painel recebe a variação para comprar a opção certa no fornecedor", admin.data?.orders?.[0]?.items?.[0]?.variantLabel === label, JSON.stringify(admin.data).slice(0, 160));

  await page.send("Network.setCookie", { name: "mm_session", value: cookie.split("=")[1], url: base, path: "/", httpOnly: true, sameSite: "Lax" });
  await page.send("Network.setCookie", { name: "mm_ui", value: "1", url: base, path: "/" });
  await page.goto(`/pedido/${orderId}`);
  await page.waitFor(`document.querySelector("h1")?.textContent.trim() === "Pedido #${orderId}" && !!document.querySelector('[data-order-variant]')`, { label: "pedido com variação" });
  const shown = clean(await page.text("[data-order-variant]"));
  check("variações: a página do pedido mostra a variação escolhida", shown === label, `${shown} x ${label}`);
  await shots(page, "8-variacao-pedido-desktop");

  const mobile = await newPage({ mobile: true });
  await mobile.goto(`/produto/${product.slug}`);
  await mobile.waitFor("document.querySelectorAll('#variant-picker [role=radio]').length > 1", { label: "seletores no celular" });
  const overflow = await mobile.evaluate("document.documentElement.scrollWidth - window.innerWidth");
  const pickerWidth = await mobile.evaluate("(() => { const el = document.querySelector('#variant-picker'); return el ? Math.round(el.getBoundingClientRect().width) : 0; })()");
  check("variações: no celular as opções aparecem sem rolagem horizontal", overflow <= 0 && pickerWidth > 200, JSON.stringify({ overflow, pickerWidth }));
  await shots(mobile, "8-variacao-produto-mobile");
}
