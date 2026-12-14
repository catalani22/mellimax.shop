import fs from "node:fs";
import path from "node:path";
import { shardPath, shardOf } from "../../../src/lib/shards.js";

export const title = "Páginas públicas";
const ROOT = path.resolve(new URL("../../..", import.meta.url).pathname);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shardRequests = (page) => page.requests.map((request) => new URL(request.url).pathname).filter((pathname) => pathname.startsWith("/data/details/"));
const detailsOf = (product) => JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "details", path.basename(shardPath(product.slug))), "utf8"))[product.slug];
const firstParagraph = "document.querySelector('#descricao')?.parentElement.querySelector('p')?.textContent.trim() ?? ''";
const visit = (page, slug) => page.evaluate(`(() => { history.pushState({}, '', ${JSON.stringify(`/produto/${slug}`)}); window.dispatchEvent(new PopStateEvent('popstate')); return true; })()`);

export default async function run({ newPage, check, shots }) {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  const page = await newPage({});
  await page.goto("/");
  await page.waitFor("document.querySelectorAll('a[href^=\"/produto/\"]').length >= 20", { label: "vitrine carregada" });
  await pause(1200);

  const home = await page.evaluate(`(() => ({
    title: document.title,
    cards: document.querySelectorAll('a[href^="/produto/"]').length,
    all: document.querySelector('nav[aria-label="Departamentos"] a')?.textContent.trim(),
    departments: [...document.querySelectorAll('nav[aria-label="Departamentos"] a')].map((a) => a.textContent.trim()),
    overflow: document.documentElement.scrollWidth - window.innerWidth
  }))()`);
  const department = (name) => home.departments.find((text) => text.startsWith(name));
  check("home: 20+ produtos na vitrine", home.cards >= 20, home.cards);
  check("home: título da loja", /MeLLi Max Shop/.test(home.title), home.title);
  check("barra: Todos (3112) fixado", /^Todos\s*\(3112\)$/.test(home.all ?? ""), home.all);
  check("departamentos: Casa & Cozinha com 1.104", department("Casa & Cozinha")?.includes("(1104)"), department("Casa & Cozinha"));
  check("departamentos: Ferramentas & Utilidades com 257", department("Ferramentas & Utilidades")?.includes("(257)"), department("Ferramentas & Utilidades"));
  check("home anônima: zero chamadas /api", page.apiCalls().length === 0, page.apiCalls().join(", "));
  check("home: zero .mp4 no load", page.hits(/\\.mp4/) === 0);
  const company = await page.evaluate(`(() => {
    const lines = [...document.querySelectorAll('footer [data-company-line]')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim());
    const nodes = [...document.querySelectorAll('script[type="application/ld+json"]')].map((el) => JSON.parse(el.textContent));
    return { lines, footer: document.querySelector('footer')?.textContent.replace(/\\s+/g, ' ').trim() ?? '', organization: nodes.find((node) => node['@type'] === 'Organization') ?? null };
  })()`);
  check(
    "rodapé: mostra a razão social e não mostra CNPJ nem endereço fiscal enquanto não emitidos",
    JSON.stringify(company.lines) === JSON.stringify(["Razão social: NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA"]) && /suporte@mellimax\.shop/.test(company.footer) && !/CNPJ|Endereço fiscal|WhatsApp|em cadastro|A definir/.test(company.footer),
    JSON.stringify(company.lines),
  );
  check(
    "home: JSON-LD de Organization com a razão social da SLU, sem CNPJ inventado e sem avaliações",
    company.organization?.legalName === "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA" && company.organization?.name === "MeLLi Max Shop" && !("taxID" in company.organization) && !("address" in company.organization) && !/review|aggregateRating/i.test(JSON.stringify(company.organization)),
    JSON.stringify(company.organization),
  );

  await page.click('button[aria-controls="menu-categorias"]');
  await page.waitFor("!!document.querySelector('#menu-categorias')", { label: "drawer aberto" });
  const drawer = await page.evaluate(`document.querySelector('#menu-categorias').textContent`);
  const names = ["Ferramentas & Utilidades", "Tecnologia & Áudio", "Casa & Cozinha", "Beleza & Cuidados", "Moda & Acessórios", "Esporte & Lazer", "Importados", "Pets", "Automotivo", "Bebês & Brinquedos", "Papelaria & Arte", "Iluminação"];
  check("drawer: abre com os 12 departamentos", names.every((name) => drawer.includes(name)), names.filter((name) => !drawer.includes(name)).join(", "));
  check("drawer: botão Ver todos os produtos", /Ver todos os produtos/i.test(drawer));
  await page.press("Escape");
  await page.waitFor("!document.querySelector('#menu-categorias')", { label: "drawer fechado" });
  check("drawer: Escape fecha", true);

  await page.type('input[role="combobox"]', "fone");
  await page.waitFor("document.querySelectorAll('#search-suggestions [role=\"option\"]').length >= 1", { label: "sugestões de busca" });
  const options = await page.count('#search-suggestions [role="option"]');
  check("busca: sugestões aparecem ao digitar", options >= 1, options);
  await page.press("Enter");
  await page.waitFor("location.search.includes('q=fone') && document.querySelectorAll('a[href^=\"/produto/\"]').length >= 1", { label: "resultado da busca" });
  check("busca: Enter leva à vitrine filtrada", (await page.count('a[href^="/produto/"]')) >= 1 && (await page.url()).includes("q=fone"), await page.url());

  await page.setValue('select:has(option[value="ate-100"])', "ate-100");
  await page.waitFor("location.search.includes('preco=ate-100') && (document.querySelector('ul[aria-label=\"Filtros ativos\"]')?.textContent ?? '').includes('Até R$ 100')", { label: "filtro de preço aplicado" });
  const chips = await page.evaluate(`document.querySelector('ul[aria-label="Filtros ativos"]')?.textContent ?? ""`);
  check("filtros: faixa de preço vira chip removível", /Até R\$ 100/.test(chips), chips);
  const mark = await page.evaluate(`(() => {
    const button = [...document.querySelectorAll('#vitrine button')].find((item) => /Limpar tudo/.test(item.textContent));
    if (button) button.setAttribute('data-e2e', 'clear');
    return !!button;
  })()`);
  check("filtros: botão Limpar tudo / Ver todos presente", mark);
  await page.click('[data-e2e="clear"]');
  await page.waitFor("!location.search && document.querySelectorAll('a[href^=\"/produto/\"]').length >= 20", { label: "filtros limpos" });
  check("filtros: Limpar tudo volta à vitrine cheia", true);

  await page.click('nav[aria-label="Departamentos"] a[href="/?departamento=casa-cozinha"]');
  await page.waitFor("location.search.includes('departamento=casa-cozinha') && (document.querySelector('ul[aria-label=\"Filtros ativos\"]')?.textContent ?? '').includes('Casa & Cozinha')", {
    label: "departamento filtrado",
  });
  const selected = await page.evaluate(`document.querySelector('nav[aria-label="Departamentos"] a[aria-current="page"]')?.textContent.trim() ?? ""`);
  check("departamento: clique filtra a vitrine e marca a barra", /Casa & Cozinha/.test(selected), selected);

  const product = catalog.find((item) => item.image_count >= 3);
  await page.goto(`/produto/${product.slug}`);
  await page.waitFor("!!document.querySelector('button[aria-label=\"Próxima\"]')", { label: "galeria do produto" });
  const counter = 'span[aria-live="polite"]';
  const first = await page.text(counter);
  await page.click('button[aria-label="Próxima"]');
  await page.waitFor(`document.querySelector('${counter}')?.textContent.trim() !== ${JSON.stringify(first)}`, { label: "foto seguinte" });
  const second = await page.text(counter);
  await page.press("ArrowRight");
  await page.waitFor(`document.querySelector('${counter}')?.textContent.trim() !== ${JSON.stringify(second)}`, { label: "foto pela seta do teclado" });
  check("PDP: setas e teclado trocam a foto", /^1\s*\//.test(first) && /^2\s*\//.test(second), `${first} → ${second}`);
  check("PDP: zero .mp4 antes de ativar o vídeo", page.hits(/\\.mp4/) === 0);
  const seller = await page.evaluate(`[...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)).find((d) => d['@type'] === 'Product')?.offers?.seller ?? null`);
  check("PDP: JSON-LD do produto cita a empresa pela razão social", seller?.["@type"] === "Organization" && seller.legalName === "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA" && seller.name === "MeLLi Max Shop", JSON.stringify(seller));

  const shardProduct = catalog.find((item) => item.slug !== product.slug && shardOf(item.slug) === shardOf(product.slug) && detailsOf(item).intro[0] !== detailsOf(product).intro[0]);
  const otherProduct = catalog.find((item) => shardOf(item.slug) !== shardOf(product.slug));
  const open = (item) => page.waitFor(`document.querySelector('h1')?.textContent.trim() === ${JSON.stringify(item.title)} && (${firstParagraph}) === ${JSON.stringify(detailsOf(item).intro[0])}`, { label: `descrição de ${item.slug.slice(0, 30)}` });
  await open(product);
  const shardState = await page.evaluate(`({ text: ${firstParagraph}, paragraphs: document.querySelector('#descricao')?.parentElement.querySelectorAll('p').length })`);
  check(
    "PDP: descrição chega pelo shard do produto, sem chamada de API e sem JSON individual",
    shardRequests(page).length === 1 && shardRequests(page)[0] === shardPath(product.slug) && page.hits(/\/data\/produtos\//) === 0 && page.apiCalls().length === 0 && shardState.paragraphs > 0 && shardState.text === detailsOf(product).intro[0],
    `${shardRequests(page).join(",")} | ${shardState.text.slice(0, 60)}`,
  );
  await visit(page, shardProduct.slug);
  await open(shardProduct);
  const shared = shardRequests(page).length;
  await visit(page, otherProduct.slug);
  await open(otherProduct);
  const other = shardRequests(page).length;
  await visit(page, shardProduct.slug);
  await open(shardProduct);
  check(
    "PDP: shard fica em memória e a descrição nunca atrasa ao trocar de produto",
    shared === 1 && other === 2 && shardRequests(page).length === 2 && shardRequests(page)[1] === shardPath(otherProduct.slug) && page.apiCalls().length === 0,
    `${shared} → ${other} → ${shardRequests(page).length} | ${shardRequests(page).join(",")}`,
  );

  await page.click('a[href="/minha-conta"]');
  await page.waitFor("location.pathname === '/minha-conta' && !!document.querySelector('[role=\"tab\"]')", { label: "página da conta" });
  const account = await page.evaluate(`(() => ({
    robots: document.querySelector('meta[name="robots"]')?.content ?? "",
    tabs: [...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim()).join(","),
    heading: document.querySelector('h1')?.textContent.trim()
  }))()`);
  check("área do cliente: link do header abre /minha-conta", account.heading === "Minha conta" && account.tabs === "Entrar,Criar conta", `${account.heading} | ${account.tabs}`);
  check("área do cliente: noindex", account.robots === "noindex", account.robots);
  const api = page.apiCalls();
  check("área do cliente anônima: só GET /api/auth/config", api.length === 1 && api[0] === "GET /api/auth/config", api.join(", "));
  await shots(page, "6-login-desktop");

  await page.goto("/trocas");
  await page.waitFor("!!document.querySelector('[data-company-card]')", { label: "dados da empresa em /trocas" });
  const institutional = await page.evaluate(`(() => { const card = document.querySelector('[data-company-card]'); return { text: card.textContent.replace(/\\s+/g, ' ').trim(), links: [...card.querySelectorAll('a')].map((a) => a.getAttribute('href')) }; })()`);
  check(
    "institucional: /trocas mostra os dados da empresa com razão social e e-mail, sem placeholder",
    /Dados da empresa/.test(institutional.text) &&
      institutional.text.includes("Razão social: NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA") &&
      institutional.text.includes("E-mail: suporte@mellimax.shop") &&
      !/CNPJ|Endereço fiscal|WhatsApp|em cadastro|A definir/.test(institutional.text) &&
      JSON.stringify(institutional.links) === JSON.stringify(["mailto:suporte@mellimax.shop"]),
    institutional.text,
  );
  await shots(page, "6-dados-empresa-desktop");

  const mobile = await newPage({ mobile: true });
  await mobile.goto("/");
  await mobile.waitFor("document.querySelectorAll('a[href^=\"/produto/\"]').length >= 10", { label: "vitrine mobile" });
  const homeMobile = await mobile.evaluate(`(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    width: document.querySelector('a[href="/minha-conta"]').getBoundingClientRect().width,
    label: getComputedStyle(document.querySelector('a[href="/minha-conta"] span')).display
  }))()`);
  check("mobile: home sem rolagem horizontal", homeMobile.overflow <= 0, homeMobile.overflow);
  check("mobile: ícone da conta visível no header", homeMobile.width >= 24 && homeMobile.label === "none", JSON.stringify(homeMobile));
  const footerMobile = await mobile.evaluate(`(() => ({ lines: [...document.querySelectorAll('footer [data-company-line]')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim()) }))()`);
  check("mobile: rodapé com a razão social e sem CNPJ ou endereço fiscal", footerMobile.lines.length === 1 && footerMobile.lines[0] === "Razão social: NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA", JSON.stringify(footerMobile));
  await mobile.goto("/trocas");
  await mobile.waitFor("!!document.querySelector('[data-company-card]')", { label: "dados da empresa em /trocas no mobile" });
  const cardMobile = await mobile.evaluate(`(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, lines: document.querySelectorAll('[data-company-card] [data-company-line]').length, text: document.querySelector('[data-company-card]').textContent.includes('NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA') }))()`);
  check("mobile: dados da empresa em /trocas sem rolagem horizontal e sem CNPJ", cardMobile.overflow <= 0 && cardMobile.lines === 1 && cardMobile.text, JSON.stringify(cardMobile));
  await mobile.goto("/minha-conta");
  await mobile.waitFor("!!document.querySelector('[role=\"tab\"]')", { label: "conta mobile" });
  const accountOverflow = await mobile.evaluate(`document.documentElement.scrollWidth - window.innerWidth`);
  check("mobile: /minha-conta sem rolagem horizontal", accountOverflow <= 0, accountOverflow);
  await shots(mobile, "6-login-mobile");
}
