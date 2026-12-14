import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { launchChromeWithExtension } from "../cdp.mjs";

export const title = "Extensão de despacho";
const ROOT = path.resolve(new URL("../../..", import.meta.url).pathname);
const SOURCE = path.join(ROOT, "extensions", "mellimax-dispatch");
const COPY = path.join(ROOT, ".wrangler", "e2e-ext", "mellimax-dispatch");
const FIXTURE = path.join(ROOT, "tests", "e2e", "fixtures", "checkout.html");
const FIXTURE_PORT = Number(process.env.E2E_FIXTURE_PORT ?? 8799);
const FIXTURE_BASE = `http://127.0.0.1:${FIXTURE_PORT}`;
const EXT_PORT = Number(process.env.E2E_EXT_CHROME_PORT ?? 9336);
const LEGAL_ORDER = {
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
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const walk = (dir, prefix = "") =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`]));

function buildCopy(base) {
  fs.rmSync(COPY, { recursive: true, force: true });
  fs.cpSync(SOURCE, COPY, { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(SOURCE, "manifest.json"), "utf8"));
  manifest.host_permissions.push(`${base}/*`, `${FIXTURE_BASE}/*`);
  manifest.content_scripts[0].matches.push(`${base}/painel-mx*`);
  manifest.content_scripts[1].matches.push(`${FIXTURE_BASE}/*`);
  fs.writeFileSync(path.join(COPY, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const config = fs.readFileSync(path.join(SOURCE, "lib", "config.js"), "utf8");
  const patched = config
    .replace('"https://*.mellimax-shop.pages.dev/*"]),', `"https://*.mellimax-shop.pages.dev/*", "${base}/*"]),`)
    .replace('"https://*.aliexpress.com/*"]),', `"https://*.aliexpress.com/*", "${FIXTURE_BASE}/*"]),`);
  if (!patched.includes(`"${base}/*"`) || !patched.includes(`"${FIXTURE_BASE}/*"`) || (patched.match(/https?:\/\//g) ?? []).length !== (config.match(/https?:\/\//g) ?? []).length + 2) throw new Error("lib/config.js do teste não foi ajustado.");
  fs.writeFileSync(path.join(COPY, "lib", "config.js"), patched);
}

function sameCode() {
  const files = walk(SOURCE);
  if (JSON.stringify(files) !== JSON.stringify(walk(COPY))) return `lista de arquivos diferente: ${files.length}`;
  return files.filter((file) => !["manifest.json", "lib/config.js"].includes(file) && fs.readFileSync(path.join(SOURCE, file), "utf8") !== fs.readFileSync(path.join(COPY, file), "utf8"));
}

const startFixture = () =>
  new Promise((resolve) => {
    const server = http.createServer((request, response) => {
      if (request.url.startsWith("/checkout")) {
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        response.end(fs.readFileSync(FIXTURE));
        return;
      }
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("nao encontrado");
    });
    server.listen(FIXTURE_PORT, "127.0.0.1", () => resolve(server));
  });

const CARD_ATTRIBUTES = `(() => {
  const card = document.querySelector('#dispatch-card');
  const get = (name) => card.getAttribute('data-dispatch-' + name) ?? null;
  return {
    ...Object.fromEntries(['order', 'name', 'cpf', 'phone', 'cep', 'street', 'number', 'complement', 'neighborhood', 'city', 'state', 'token', 'birth-date'].map((name) => [name, get(name)])),
    items: [...card.querySelectorAll('[data-dispatch-item]')].map((li) => ({ sku: li.getAttribute('data-dispatch-sku'), qty: li.getAttribute('data-dispatch-qty'), title: li.getAttribute('data-dispatch-title'), url: li.getAttribute('data-dispatch-supplier-url') }))
  };
})()`;
const POPUP_VIEW = `(() => ({
  number: document.querySelector('#pedido-numero')?.textContent ?? '',
  empty: !document.querySelector('#estado-vazio').hidden,
  fields: [...document.querySelectorAll('#campos li')].map((li) => [li.dataset.campo, li.querySelector('.valor').textContent]),
  items: [...document.querySelectorAll('#itens li')].map((li) => ({ sku: li.dataset.item, text: li.querySelector('p').textContent, meta: li.querySelector('.item-meta').textContent, disabled: li.querySelector('[data-fornecedor]').disabled, url: li.querySelector('[data-fornecedor]').title })),
  button: document.querySelector('#preencher').textContent,
  disabled: document.querySelector('#preencher').disabled,
  overflow: document.documentElement.scrollWidth - window.innerWidth
}))()`;
const TOAST = "document.querySelector('#mellimax-dispatch-toast')?.shadowRoot?.querySelector('.text')?.textContent.replace(/\\s+/g, ' ').trim() ?? ''";

export default async function run({ base, newPage, check, shots, adminToken }) {
  const server = await startFixture();
  buildCopy(base);
  const chrome = await launchChromeWithExtension({ port: EXT_PORT, extensionPath: COPY, extraArgs: [`--host-resolver-rules=MAP *.aliexpress.com 127.0.0.1:${FIXTURE_PORT}`] });
  const targets = async () => (await (await fetch(`http://127.0.0.1:${EXT_PORT}/json`)).json()).filter((target) => target.type === "page");
  const popupPage = () => newPage({ browser: chrome.browser, base: `chrome-extension://${chrome.extensionId}`, isolated: false });
  const shopPage = (url) =>
    newPage({ browser: chrome.browser, base: FIXTURE_BASE, isolated: false }).then(async (page) => {
      await page.goto(url);
      return page;
    });
  const result = async (page) => JSON.parse(await page.evaluate("JSON.stringify(window.__result())"));
  const fillStatus = async (popup, label) => {
    await popup.click("#preencher");
    await popup.waitFor("document.querySelector('#status').textContent.includes('campos preenchidos') || document.querySelector('#status').textContent.includes('Esta aba não tem')", { label, timeout: 20000 });
    return popup.text("#status");
  };
  try {
    const different = sameCode();
    check("extensão: o Chrome aceita o manifest e carrega a extensão sem passo de build", /^[a-p]{32}$/.test(chrome.extensionId), chrome.extensionId);
    check("extensão: a cópia de teste roda os mesmos arquivos da extensão, trocando só o manifest e as origens de teste", different.length === 0, different.join(", "));

    const panel = await newPage({ browser: chrome.browser, base, isolated: false });
    await panel.goto("/painel-mx");
    await panel.waitFor("document.documentElement.dataset.mellimaxDispatch === '1'", { label: "script do painel injetado pelo Chrome" });
    check("extensão: o Chrome injeta o script do painel em /painel-mx e ele se anuncia para a página", true);
    check("painel: na tela de login não aparece Enviar para Extensão", !(await panel.exists("#dispatch-send-extension")));
    await panel.waitFor("!!document.querySelector('#admin-token')", { label: "login do painel" });
    await panel.setValue("#admin-token", adminToken);
    await panel.click("#admin-login");
    await panel.waitFor("document.querySelector('#dispatch-title')?.textContent.trim() === 'Despacho do pedido #9101'", { label: "card do pedido 9101" });
    const attributes = await panel.evaluate(CARD_ATTRIBUTES);
    check(
      "painel: atributos data-dispatch-* levam o pedido do card, sem token nem data de nascimento",
      JSON.stringify(attributes) ===
        JSON.stringify({
          ...LEGAL_ORDER,
          token: null,
          "birth-date": null,
          items: [
            { sku: "AE-0002-1005010125051191", qty: "1", title: "Cortador de Unha", url: "https://www.aliexpress.com/item/AE-0002-1005010125051191.html" },
            { sku: "AE-0003-1005012399920067", qty: "2", title: "Lixadeira de Unha", url: "https://www.aliexpress.com/item/AE-0003-1005012399920067.html" },
          ],
        }),
      JSON.stringify(attributes),
    );
    check("painel: com a extensão instalada o card mostra Enviar para Extensão", await panel.exists("#dispatch-send-extension"));
    await panel.evaluate(`(() => { window.__dispatch = []; document.addEventListener('mellimax:dispatch', (event) => window.__dispatch.push(JSON.parse(event.detail))); return true; })()`);
    await panel.click("#dispatch-send-extension");
    await panel.waitFor("document.body.textContent.includes('Pedido #9101 pronto na extensão.')", { label: "confirmação de envio para a extensão" });
    const sent = await panel.evaluate("window.__dispatch");
    check(
      "extensão: Enviar para Extensão entrega quem recebe e os itens do pedido, sem token nem valores",
      sent.length === 1 &&
        Object.keys(sent[0]).sort().join(",") === "cep,city,complement,cpf,items,name,neighborhood,number,orderId,phone,state,street" &&
        sent[0].orderId === 9101 &&
        sent[0].name === "Ana Souza" &&
        sent[0].items.length === 2 &&
        sent[0].items[1].qty === 2,
      JSON.stringify(sent[0]).slice(0, 300),
    );
    await shots(panel, "30-painel-extensao-desktop");
    await panel.close();

    const shop = await shopPage("/checkout");
    await shop.waitFor("!!document.querySelector('#state-options')", { label: "formulário de endereço de teste" });
    check("fornecedor: antes do comando nenhum campo do formulário é tocado", Object.values((await result(shop)).state).every((value) => value === ""));

    const popup = await popupPage();
    await popup.goto("/popup.html");
    await popup.waitFor("!document.querySelector('#estado-pedido').hidden", { label: "popup com o pedido" });
    const view = await popup.evaluate(POPUP_VIEW);
    check(
      "popup: mostra pedido, cliente, CPF, telefone, endereço completo e CEP",
      view.number === "#9101" &&
        JSON.stringify(view.fields) ===
          JSON.stringify([
            ["order", "#9101"],
            ["name", "Ana Souza"],
            ["cpf", "529.982.247-25"],
            ["phone", "+55 (11) 98888-7777"],
            ["cep", "01310-000"],
            ["streetAndNumber", "Avenida Paulista, 1000"],
            ["complement", "apto 12, bloco B"],
            ["neighborhood", "Bela Vista"],
            ["city", "São Paulo"],
            ["state", "SP — São Paulo"],
            ["fullAddress", "Avenida Paulista, 1000, apto 12, bloco B, Bela Vista, São Paulo — SP"],
          ]),
      JSON.stringify(view).slice(0, 420),
    );
    check(
      "popup: lista SKU, quantidade e link do fornecedor de cada item",
      view.items.length === 2 &&
        view.items[0].sku === "AE-0002-1005010125051191" &&
        view.items[0].text === "Cortador de Unha" &&
        view.items[0].meta === "SKU AE-0002-1005010125051191 · Quantidade 1" &&
        view.items[1].text === "2× Lixadeira de Unha" &&
        view.items[1].meta === "SKU AE-0003-1005012399920067 · Quantidade 2" &&
        view.items.every((item) => !item.disabled && item.url.startsWith("https://www.aliexpress.com/item/")),
      JSON.stringify(view.items),
    );
    check("popup: botão de preencher aponta para a aba do fornecedor e não ultrapassa a largura", !view.disabled && /Preencher na aba/.test(view.button) && view.overflow <= 0, JSON.stringify(view));
    await popup.click('[data-copiar="cpf"]');
    await popup.waitFor("document.querySelector('[data-copiar=\"cpf\"]').textContent === 'Copiado'", { label: "feedback de cópia" });
    check("popup: Copiar confirma o campo copiado", true);
    await shots(popup, "31-popup-extensao");

    const status = await fillStatus(popup, "resultado do preenchimento");
    check("popup: preenche o endereço na aba do fornecedor e relata o resultado", status === "9 campos preenchidos. Nada ficou para conferir. Confira os campos na página antes de pagar.", status);
    const filled = await result(shop);
    check(
      "fornecedor: nome, telefone, CEP, endereço com número, complemento, bairro, cidade, estado e CPF ficam preenchidos",
      JSON.stringify(filled.state) ===
        JSON.stringify({
          "contact-name": "Ana Souza",
          "phone-number": "11988887777",
          zip: "01310000",
          address1: "Avenida Paulista, 1000",
          address2: "apto 12, bloco B",
          neighborhood: "Bela Vista",
          city: "São Paulo",
          state: "São Paulo",
          "tax-id": "52998224725",
          card: "",
        }),
      JSON.stringify(filled.state),
    );
    check(
      "fornecedor: cada campo de texto recebe input e change como um formulário React controlado exige",
      ["contact-name", "phone-number", "zip", "address1", "address2", "neighborhood", "city", "tax-id"].every((id) => filled.events.includes(`${id}:input`) && filled.events.includes(`${id}:change`)) &&
        filled.events.includes("state:select"),
      filled.events.join(","),
    );
    check("fornecedor: a extensão nunca clica em Place order, não abre o seletor no fim e não toca no cartão", filled.clicks.pay === 0 && filled.state.card === "" && filled.expanded === "false" && filled.optionsVisible === false, JSON.stringify(filled));
    const toast = await shop.evaluate(TOAST);
    check("fornecedor: aviso discreto diz quantos campos preencheu e que pagar é manual", /9 campos preenchidos/.test(toast) && /nunca finaliza a compra/.test(toast), toast.slice(0, 200));
    await shots(shop, "32-fornecedor-preenchido");
    await shop.evaluate("document.querySelector('#mellimax-dispatch-toast')?.remove(); true");

    const before = (await targets()).map((target) => target.id);
    await popup.click('[data-fornecedor="AE-0002-1005010125051191"]');
    await pause(1500);
    const opened = (await targets()).filter((target) => !before.includes(target.id));
    check("popup: Abrir fornecedor abre o link do item em outra aba", opened.length === 1 && opened[0].url === "https://www.aliexpress.com/item/AE-0002-1005010125051191.html", opened.map((target) => target.url).join(", "));
    for (const target of opened) await chrome.browser.send("Target.closeTarget", { targetId: target.id });

    await shop.goto("/checkout?missing=state,cpf");
    await shop.waitFor("!!document.querySelector('#address1') && !document.querySelector('#state') && !document.querySelector('#tax-id')", { label: "formulário sem estado e CPF" });
    await popup.goto("/popup.html");
    await popup.waitFor("!document.querySelector('#estado-pedido').hidden", { label: "popup reaberto" });
    const partialStatus = await fillStatus(popup, "resultado no formulário incompleto");
    check(
      "popup: campo que não existe no formulário fica marcado para conferir manualmente",
      partialStatus === "7 campos preenchidos. Conferir manualmente: estado, CPF. Confira os campos na página antes de pagar.",
      partialStatus,
    );
    const partialToast = await shop.evaluate(TOAST);
    check("fornecedor: aviso lista o que ficou para conferir", /7 campos preenchidos/.test(partialToast) && /Conferir manualmente: estado, CPF/.test(partialToast), partialToast.slice(0, 200));
    await shots(shop, "32-fornecedor-parcial");

    await shop.goto("/checkout?missing=name,phone,cep,street,complement,neighborhood,city,state,cpf,card");
    await shop.waitFor("document.querySelectorAll('#address-form input').length === 0", { label: "página sem formulário" });
    await popup.goto("/popup.html");
    await popup.waitFor("!document.querySelector('#estado-pedido').hidden", { label: "popup reaberto sem formulário" });
    const blankStatus = await fillStatus(popup, "resultado sem formulário");
    check("popup: aba sem o formulário de endereço recebe orientação em vez de preencher algo", blankStatus === "Esta aba não tem o formulário de endereço do fornecedor. Abra o endereço de entrega e tente de novo.", blankStatus);
    const blankResult = await result(shop);
    check("fornecedor: sem formulário nada é preenchido e nenhum clique acontece", blankResult.clicks.pay === 0 && blankResult.events.length === 0, JSON.stringify(blankResult).slice(0, 160));

    await popup.click("#limpar");
    await popup.waitFor("!document.querySelector('#estado-vazio').hidden", { label: "pedido removido" });
    const storage = await popup.evaluate("chrome.storage.local.get(null).then((data) => JSON.stringify(data))");
    check("popup: Limpar pedido apaga os dados do cliente do navegador", storage === "{}", storage);
    await shots(popup, "31-popup-extensao-limpo");
    await popup.evaluate(`chrome.storage.local.set({ "mellimax.dispatch.order": { order: ${JSON.stringify(sent[0])}, savedAt: Date.now() - 13 * 60 * 60 * 1000 } })`);
    await popup.goto("/popup.html");
    await popup.waitFor("!document.querySelector('#estado-vazio').hidden", { label: "popup descarta pedido antigo" });
    const expired = await popup.evaluate(POPUP_VIEW);
    check("popup: pedido com mais de 12 horas é descartado sozinho", expired.empty && expired.fields.length === 0, JSON.stringify(expired).slice(0, 160));
    await shop.close();
    await popup.close();
  } finally {
    chrome.close();
    server.close();
  }
}
