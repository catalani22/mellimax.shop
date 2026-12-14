import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { dispatchAttributes, dispatchData, DISPATCH_EVENT, DISPATCH_RESULT_EVENT, EXTENSION_FLAG, EXTENSION_READY_EVENT, hasDispatchExtension, sendDispatchToExtension, sendOrderToExtension } from "../../src/lib/dispatch.js";

const EXT = new URL("../../extensions/mellimax-dispatch/", import.meta.url);
const NS = await (async () => {
  for (const file of ["lib/config.js", "lib/normalize.js", "lib/match.js"]) await import(new URL(file, EXT).href);
  return globalThis.MelliMaxDispatch;
})();
const read = (file) => fs.readFileSync(new URL(file, EXT), "utf8");
const files = (dir) =>
  fs.readdirSync(new URL(dir, EXT), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(`${dir}${entry.name}/`) : [`${dir}${entry.name}`]));
const manifest = JSON.parse(read("manifest.json"));
const order = {
  id: 9101,
  customer: { fullName: "Ana Souza", cpf: "529.982.247-25", phone: "(11) 98888-7777", cep: "01310-000", street: "Avenida Paulista", number: "1000", complement: "apto 12, bloco B", neighborhood: "Bela Vista", city: "São Paulo", state: "SP" },
  items: [
    { sku: "AE-1", qty: 1, title: "Cortador de Unha", supplierUrl: "https://www.aliexpress.com/item/9001001.html" },
    { sku: "AE-2", qty: 2, title: "Lixadeira de Unha", supplierUrl: "https://pt.aliexpress.com/item/9001002.html" },
  ],
};

test("extensão: manifest.json é Manifest V3, carrega sem build e pede só as permissões mínimas", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, "MeLLi Max Dispatch");
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual([...manifest.permissions].sort(), ["activeTab", "clipboardWrite", "storage"]);
  assert.deepEqual(manifest.host_permissions, [...NS.HOSTS.store, ...NS.HOSTS.supplier]);
  assert.equal(manifest.host_permissions.length, 3);
  assert.equal(manifest.host_permissions.some((pattern) => pattern.includes("<all_urls>") || pattern.startsWith("*:")), false);
  assert.ok(manifest.host_permissions.every((pattern) => pattern.startsWith("https://")));
  for (const forbidden of ["background", "web_accessible_resources", "declarative_net_request", "content_security_policy", "chrome_settings_overrides", "devtools_page", "optional_permissions", "oauth2"]) {
    assert.equal(forbidden in manifest, false, forbidden);
  }
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.equal(manifest.content_scripts.length, 2);
  const [panel, supplier] = manifest.content_scripts;
  assert.deepEqual(panel.matches, ["https://mellimax.shop/painel-mx*", "https://*.mellimax-shop.pages.dev/painel-mx*"]);
  assert.equal(panel.js.at(-1), "content-panel.js");
  assert.deepEqual(supplier.matches, [...NS.HOSTS.supplier]);
  assert.ok(supplier.js.includes("lib/match.js") && supplier.js.at(-1) === "content-aliexpress.js");
  for (const script of manifest.content_scripts.flatMap((entry) => entry.js)) assert.equal(fs.existsSync(new URL(script, EXT)), true, script);
  for (const file of ["popup.html", "popup.js", "popup.css", ...[...read("popup.html").matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1])]) assert.equal(fs.existsSync(new URL(file, EXT)), true, file);
  for (const file of files("")) assert.equal(file.endsWith(".map") || file.includes("node_modules"), false, file);
});

test("extensão: nenhum arquivo lê cookie, token do painel ou armazenamento do site", () => {
  for (const file of files("")) {
    const source = read(file);
    for (const forbidden of ["ADMIN_SECRET_TOKEN", "cookie", "localStorage", "sessionStorage", "Authorization", "Bearer", "indexedDB", ".submit(", "eval(", "new Function(", "fetch("]) {
      assert.equal(source.includes(forbidden), false, `${file} contém ${forbidden}`);
    }
  }
  const panel = read("content-panel.js");
  assert.match(panel, /#dispatch-card\[data-dispatch-order\]/);
  assert.match(panel, /dataset\.mellimaxDispatch = "1"/);
  assert.match(panel, /sender\.id !== chrome\.runtime\.id/);
  const supplier = read("content-aliexpress.js");
  assert.match(supplier, /sender\.id !== chrome\.runtime\.id/);
  assert.match(supplier, /message\?\.channel !== NS\.CHANNEL/);
  assert.equal(supplier.includes('type: "store"'), false);
});

test("extensão: normaliza CPF, telefone, CEP e UF", () => {
  assert.equal(NS.normalizeCpf("529.982.247-25"), "52998224725");
  assert.equal(NS.normalizeCpf("123"), "");
  assert.equal(NS.formatCpf("52998224725"), "529.982.247-25");
  assert.equal(NS.isValidCpf("52998224725"), true);
  assert.equal(NS.isValidCpf("11111111111"), false);
  assert.equal(NS.normalizePhone("+55 11 98888-7777"), "11988887777");
  assert.equal(NS.normalizePhone("5511988887777"), "11988887777");
  assert.equal(NS.normalizePhone("21988776655"), "21988776655");
  assert.equal(NS.normalizePhone("sem numero"), "");
  assert.equal(NS.formatPhone("11988887777"), "(11) 98888-7777");
  assert.equal(NS.formatPhone("21988776655"), "(21) 98877-6655");
  assert.equal(NS.formatPhone("2134567890"), "(21) 3456-7890");
  assert.equal(NS.normalizePhone("+55 21 3456-7890"), "2134567890");
  assert.equal(NS.normalizeCep("01310-000"), "01310000");
  assert.equal(NS.normalizeCep("01310"), "");
  assert.equal(NS.formatCep("01310000"), "01310-000");
  for (const [input, expected] of [["SP", "SP"], ["sp", "SP"], ["São Paulo", "SP"], ["SAO PAULO", "SP"], ["Rio de Janeiro", "RJ"], ["XX", ""], ["", ""]]) assert.equal(NS.normalizeState(input), expected, input);
  assert.equal(NS.stateName("SP"), "São Paulo");
  assert.equal(NS.stateName(""), "");
});

test("extensão: reconhece só as origens permitidas", () => {
  assert.equal(NS.isSupplierUrl("https://www.aliexpress.com/item/1.html"), true);
  assert.equal(NS.isSupplierUrl("https://pt.aliexpress.com/item/1.html"), true);
  assert.equal(NS.isSupplierUrl("https://aliexpress.com/"), true);
  for (const url of ["http://www.aliexpress.com/item/1.html", "https://aliexpress.com.evil.example/", "https://evil.example/?u=aliexpress.com", "javascript:alert(1)", "https://shopee.com.br/", ""]) {
    assert.equal(NS.isSupplierUrl(url), false, url);
  }
  assert.equal(NS.isStorePage("https://mellimax.shop/painel-mx"), true);
  assert.equal(NS.isStorePage("https://abc123.mellimax-shop.pages.dev/painel-mx?x=1"), true);
  for (const url of ["https://mellimax.shop/", "https://mellimax.shop/produto/x", "https://evil.example/painel-mx", "https://mellimax-shop.pages.dev.evil.example/painel-mx", "http://mellimax.shop/painel-mx"]) {
    assert.equal(NS.isStorePage(url), false, url);
  }
});

test("extensão: monta o pedido a partir dos dados do painel e recusa o que veio incompleto", () => {
  const clean = NS.sanitizeOrder(dispatchData(order));
  assert.deepEqual(clean, {
    orderId: 9101,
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
    items: [
      { sku: "AE-1", qty: 1, title: "Cortador de Unha", supplierUrl: "https://www.aliexpress.com/item/9001001.html" },
      { sku: "AE-2", qty: 2, title: "Lixadeira de Unha", supplierUrl: "https://pt.aliexpress.com/item/9001002.html" },
    ],
    capturedAt: clean.capturedAt,
    streetAndNumber: "Avenida Paulista, 1000",
    fullAddress: "Avenida Paulista, 1000, apto 12, bloco B, Bela Vista, São Paulo — SP",
  });
  const noComplement = NS.sanitizeOrder({ ...dispatchData(order), customer: undefined, complement: "Sem complemento" });
  assert.equal(noComplement.complement, "");
  assert.equal(NS.fieldsOf(noComplement).some((field) => field.key === "complement"), false);
  const unsafe = NS.sanitizeOrder({ ...dispatchData(order), items: [{ sku: "X", qty: 1, title: "Item", supplierUrl: "javascript:alert(1)" }, { sku: "", qty: 0, title: "", supplierUrl: "" }] });
  assert.deepEqual(unsafe.items, [{ sku: "X", qty: 1, title: "Item", supplierUrl: "" }]);
  assert.equal(NS.sanitizeOrder(null), null);
  assert.equal(NS.sanitizeOrder({ ...dispatchData(order), orderId: 0 }), null);
  assert.equal(NS.sanitizeOrder({ ...dispatchData(order), name: "   " }), null);
  assert.equal(NS.sanitizeOrder({ ...dispatchData(order), cep: "123", street: "", city: "" }), null);
  assert.equal(NS.sanitizeOrder({ ...dispatchData(order), cep: "", street: "Rua A", city: "São Paulo", state: "sp" }).state, "SP");
  assert.equal(NS.sanitizeOrder({ ...dispatchData(order), cpf: "123", phone: "abc" }).cpf, "");
  assert.deepEqual(NS.fieldsOf(clean).map((field) => `${field.label}=${field.value}`), [
    "Pedido=#9101",
    "Nome completo=Ana Souza",
    "CPF=529.982.247-25",
    "Telefone=+55 (11) 98888-7777",
    "CEP=01310-000",
    "Endereço=Avenida Paulista, 1000",
    "Complemento=apto 12, bloco B",
    "Bairro=Bela Vista",
    "Cidade=São Paulo",
    "Estado=SP — São Paulo",
    "Endereço completo=Avenida Paulista, 1000, apto 12, bloco B, Bela Vista, São Paulo — SP",
  ]);
  assert.equal(NS.describeFill({ filled: ["cep", "street", "name"], manual: [] }), "3 campos preenchidos. Nada ficou para conferir.");
  assert.equal(NS.describeFill({ filled: ["cep"], manual: ["state", "number"] }), "1 campo preenchido. Conferir manualmente: estado, número.");
});

test("extensão: identifica cada campo do formulário pelo rótulo, placeholder e atributos", () => {
  const cases = [
    [{ label: "Deliver to" }, "name"],
    [{ label: "Contact Name", attrs: "contactName" }, "name"],
    [{ label: "Nome completo" }, "name"],
    [{ attrs: "name", autocomplete: "name" }, "name"],
    [{ label: "Phone number", attrs: "phone" }, "phone"],
    [{ label: "Número de telefone" }, "phone"],
    [{ label: "Mobile" }, "phone"],
    [{ label: "CPF/CNPJ" }, "cpf"],
    [{ label: "Tax ID", attrs: "taxId" }, "cpf"],
    [{ label: "Zip code", placeholder: "CEP" }, "cep"],
    [{ attrs: "zipCode", autocomplete: "postal-code" }, "cep"],
    [{ label: "Address", attrs: "addressLine1", autocomplete: "address-line1" }, "street"],
    [{ label: "Street address" }, "street"],
    [{ label: "Endereço" }, "street"],
    [{ label: "Address 2 (Optional)", autocomplete: "address-line2" }, "complement"],
    [{ label: "Complemento" }, "complement"],
    [{ label: "House number" }, "number"],
    [{ label: "Número" }, "number"],
    [{ label: "Neighborhood", attrs: "neighborhood" }, "neighborhood"],
    [{ label: "Bairro" }, "neighborhood"],
    [{ label: "City", autocomplete: "address-level2" }, "city"],
    [{ label: "Cidade" }, "city"],
    [{ label: "State/Province/Region", attrs: "state", autocomplete: "address-level1" }, "state"],
    [{ label: "Estado", group: "Estado" }, "state"],
  ];
  for (const [descriptor, key] of cases) assert.equal(NS.fieldFor(descriptor), key, JSON.stringify(descriptor));
  for (const descriptor of [{ label: "First name" }, { label: "Last name" }, { label: "E-mail" }, { label: "Card number" }, { label: "Country" }, { label: "Country code" }, { attrs: "" }, {}]) {
    assert.equal(NS.fieldFor(descriptor), "", JSON.stringify(descriptor));
  }
  assert.deepEqual([...NS.FIELD_KEYS], ["name", "phone", "cpf", "cep", "number", "complement", "neighborhood", "street", "city", "state"]);
});

test("extensão: nunca clica em pagar, confirmar ou finalizar compra", () => {
  for (const text of ["Pagar", "Pagar agora", "Pay now", "Payment", "Place order", "Confirmar pedido", "Confirm order", "Confirmar endereço", "Finalizar compra", "Checkout", "Buy now", "Submit", "Comprar agora", "Credit card", "Senha"]) {
    assert.equal(NS.isForbiddenText(text), true, text);
  }
  for (const text of ["São Paulo", "Estado", "Please select a state", "Avenida Paulista", "Address", "Select province"]) {
    assert.equal(NS.isForbiddenText(text), false, text);
  }
  const supplier = read("content-aliexpress.js");
  assert.equal((supplier.match(/\.click\(\)/g) ?? []).length, 2);
  assert.ok(supplier.indexOf("NS.isForbiddenText(identity)") < supplier.indexOf("trigger.click()"));
  assert.ok(supplier.indexOf("NS.isForbiddenText(text(option))") < supplier.indexOf("option.click()"));
  assert.equal(/type:\s*"(pay|confirm|order|submit|click)"/.test(supplier), false);
});

test("painel: exporta o pedido em atributos data-dispatch-* e fala com a extensão sem quebrar sem ela", async () => {
  assert.deepEqual(dispatchAttributes(order), {
    "data-dispatch-order": "9101",
    "data-dispatch-name": "Ana Souza",
    "data-dispatch-cpf": "52998224725",
    "data-dispatch-phone": "11988887777",
    "data-dispatch-cep": "01310000",
    "data-dispatch-street": "Avenida Paulista",
    "data-dispatch-number": "1000",
    "data-dispatch-complement": "apto 12, bloco B",
    "data-dispatch-neighborhood": "Bela Vista",
    "data-dispatch-city": "São Paulo",
    "data-dispatch-state": "SP",
  });
  assert.equal(dispatchAttributes({ ...order, customer: { ...order.customer, complement: "Sem complemento" } })["data-dispatch-complement"], "");
  assert.equal("token" in dispatchData(order), false);
  assert.equal("total" in dispatchData(order), false);
  assert.equal(hasDispatchExtension(), false);
  assert.equal(sendOrderToExtension(dispatchData(order)), false);
  assert.equal(await sendDispatchToExtension(dispatchData(order)), null);
  assert.equal(EXTENSION_FLAG, "mellimaxDispatch");
  assert.equal(DISPATCH_EVENT, "mellimax:dispatch");
  assert.equal(DISPATCH_RESULT_EVENT, "mellimax:dispatch-saved");
  assert.equal(EXTENSION_READY_EVENT, "mellimax:extension-ready");
  const panel = read("content-panel.js");
  for (const name of [DISPATCH_EVENT, DISPATCH_RESULT_EVENT, EXTENSION_READY_EVENT, `dataset.${EXTENSION_FLAG}`]) assert.ok(panel.includes(name), name);
  const admin = fs.readFileSync(new URL("../../src/pages/Admin.jsx", import.meta.url), "utf8");
  assert.match(admin, /id="dispatch-card"[^>]*\{\.\.\.dispatchAttributes\(order\)\}/);
  assert.match(admin, /\{extension && \(/);
  assert.match(admin, /id="dispatch-send-extension"/);
  assert.match(admin, /data-dispatch-supplier-url=\{item\.supplierUrl \?\? ""\}/);
});
