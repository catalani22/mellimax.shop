import fs from "node:fs";
import path from "node:path";
import { shardPath, shardOf } from "../../../src/lib/shards.js";
import { buildDepartments } from "../../../src/lib/departments.js";

export const title = "Páginas públicas";
const ROOT = path.resolve(new URL("../../..", import.meta.url).pathname);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const shardRequests = (page) => page.requests.map((request) => new URL(request.url).pathname).filter((pathname) => pathname.startsWith("/data/details/"));
const detailsOf = (product) => JSON.parse(fs.readFileSync(path.join(ROOT, "public", "data", "details", path.basename(shardPath(product.slug))), "utf8"))[product.slug];
const firstParagraph = "document.querySelector('#descricao')?.parentElement.querySelector('p')?.textContent.trim() ?? ''";
const visit = (page, slug) => page.evaluate(`(() => { history.pushState({}, '', ${JSON.stringify(`/produto/${slug}`)}); window.dispatchEvent(new PopStateEvent('popstate')); return true; })()`);

export default async function run({ newPage, check, shots }) {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/catalog.json"), "utf8"));
  const departments = buildDepartments(JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/categories.json"), "utf8")));
  const ADDED = ["Relógios & Smartwatches", "Games & Periféricos", "Casa Inteligente", "Cozinha Gourmet & Café", "Viagem & Organização", "Jardim & Camping"];
  const countOf = (id) => departments.find((dept) => dept.id === id)?.count;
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
  const expectedOrder = [...departments.slice(0, 12).map((dept) => dept.name), ...ADDED];
  check("home: 20+ produtos na vitrine", home.cards >= 20, home.cards);
  check("home: título da loja", /MeLLi Max Shop/.test(home.title), home.title);
  check(`barra: Todos (${catalog.length}) fixado`, new RegExp(`^Todos\\s*\\(${catalog.length}\\)$`).test(home.all ?? ""), home.all);
  check(`departamentos: Casa & Cozinha com ${countOf("casa-cozinha")}`, department("Casa & Cozinha")?.includes(`(${countOf("casa-cozinha")})`), department("Casa & Cozinha"));
  check(`departamentos: Ferramentas & Utilidades com ${countOf("ferramentas")}`, department("Ferramentas & Utilidades")?.includes(`(${countOf("ferramentas")})`), department("Ferramentas & Utilidades"));
  check(
    "barra: os 18 departamentos na ordem certa, com os 6 novos no fim",
    home.departments.slice(1).length === 18 && home.departments.slice(1).every((text, index) => text.startsWith(expectedOrder[index])) && home.departments.slice(13).every((text, index) => text.startsWith(ADDED[index])),
    home.departments.join(" | "),
  );
  const grid = await page.evaluate(`(() => {
    const section = document.querySelector('section[aria-labelledby="departamentos"]');
    const cards = [...section.querySelectorAll('a[data-department-card]')];
    const top = (card) => Math.round(card.getBoundingClientRect().top);
    const rows = [...new Set(cards.map(top))];
    return { count: cards.length, columns: getComputedStyle(cards[0].parentElement).gridTemplateColumns.split(" ").length, rows: rows.length, perRow: rows.map((y) => cards.filter((card) => top(card) === y).length), order: cards.map((card) => card.dataset.departmentCard), height: Math.round(section.getBoundingClientRect().height) };
  })()`);
  check(
    "home desktop: grade simétrica 6×3 com os 6 novos departamentos na terceira linha",
    grid.count === 18 && grid.columns === 6 && grid.rows === 3 && grid.perRow.every((total) => total === 6) && JSON.stringify(grid.order) === JSON.stringify(departments.map((dept) => dept.id)) && grid.order.slice(12).join() === "relogios,games,casa-inteligente,cozinha-gourmet,viagem,jardim-camping",
    JSON.stringify(grid),
  );
  check("home anônima: zero chamadas /api", page.apiCalls().length === 0, page.apiCalls().join(", "));
  check("home: zero .mp4 no load", page.hits(/\\.mp4/) === 0);
  const company = await page.evaluate(`(() => {
    const lines = [...document.querySelectorAll('footer [data-company-line]')].map((el) => el.textContent.replace(/\\s+/g, ' ').trim());
    const nodes = [...document.querySelectorAll('script[type="application/ld+json"]')].map((el) => JSON.parse(el.textContent));
    const footerNode = document.querySelector('footer');
    return {
      lines,
      footer: footerNode?.textContent.replace(/\\s+/g, ' ').trim() ?? '',
      social: [...footerNode.querySelectorAll('[data-social]')].filter((anchor) => anchor.dataset.social !== 'whatsapp').map((anchor) => anchor.dataset.social + ' ' + anchor.getAttribute('href') + ' ' + anchor.textContent.replace(/\\s+/g, ' ').trim()),
      whatsapp: footerNode.querySelector('[data-contact="whatsapp"]')?.getAttribute('href') ?? '',
      organization: nodes.find((node) => node['@type'] === 'Organization') ?? null
    };
  })()`);
  const COMPANY_LINES = [
    "Razão social: NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA",
    "CNPJ: 70.543.694/0001-99",
    "Inscrição estadual (RJ): 16911569",
    "Endereço fiscal: Rua Doutor Lacerda Sobrinho, 255, Bloco 01 Apt 1201, Centro, Campos dos Goytacazes/RJ, CEP 28.010-076",
  ];
  check(
    "rodapé: razão social, CNPJ, inscrição estadual e endereço fiscal da SLU, sem placeholder",
    JSON.stringify(company.lines) === JSON.stringify(COMPANY_LINES) && /suporte@mellimax\.shop/.test(company.footer) && !/em cadastro|A definir/.test(company.footer),
    JSON.stringify(company.lines),
  );
  check(
    "rodapé: WhatsApp (21) 98627-1011 e as três redes /mellimax.shop",
    /WhatsApp \+55 21 98627-1011/.test(company.footer) &&
      company.whatsapp === "https://wa.me/5521986271011" &&
      JSON.stringify(company.social) ===
        JSON.stringify([
          "instagram https://instagram.com/mellimax.shop Instagram @mellimax.shop",
          "facebook https://facebook.com/mellimax.shop Facebook /mellimax.shop",
          "tiktok https://tiktok.com/@mellimax.shop TikTok @mellimax.shop",
        ]),
    JSON.stringify({ whatsapp: company.whatsapp, social: company.social }),
  );
  check(
    "JSON-LD: Organization publica as redes sociais (sameAs) e o telefone do WhatsApp",
    JSON.stringify(company.organization?.sameAs) === JSON.stringify(["https://instagram.com/mellimax.shop", "https://facebook.com/mellimax.shop", "https://tiktok.com/@mellimax.shop"]) &&
      company.organization?.contactPoint?.telephone === "+5521986271011",
    JSON.stringify({ sameAs: company.organization?.sameAs, telephone: company.organization?.contactPoint?.telephone }),
  );
  check(
    "home: JSON-LD de Organization com taxID e endereço estruturado, sem avaliações",
    company.organization?.legalName === "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA" &&
      company.organization?.name === "MeLLi Max Shop" &&
      company.organization.taxID === "70.543.694/0001-99" &&
      JSON.stringify(company.organization.address) === JSON.stringify({ "@type": "PostalAddress", streetAddress: "Rua Doutor Lacerda Sobrinho, 255, Bloco 01 Apt 1201, Centro", addressLocality: "Campos dos Goytacazes", addressRegion: "RJ", postalCode: "28010-076", addressCountry: "BR" }) &&
      !/review|aggregateRating/i.test(JSON.stringify(company.organization)),
    JSON.stringify(company.organization),
  );

  await page.click('button[aria-controls="menu-categorias"]');
  await page.waitFor("!!document.querySelector('#menu-categorias')", { label: "drawer aberto" });
  const drawer = await page.evaluate(`document.querySelector('#menu-categorias').textContent`);
  check("drawer: abre com os 18 departamentos", expectedOrder.every((name) => drawer.includes(name)), expectedOrder.filter((name) => !drawer.includes(name)).join(", "));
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
  await page.click('a[data-department-card="relogios"]');
  await page.waitFor("location.search.includes('departamento=relogios') && (document.querySelector('ul[aria-label=\"Filtros ativos\"]')?.textContent ?? '').includes('Relógios & Smartwatches')", { label: "departamento novo filtrado" });
  const watches = await page.evaluate(`({ cards: document.querySelectorAll('a[href^="/produto/"]').length, china: [...document.querySelectorAll('a[href^="/produto/"]:not([data-slide] a)')].some((card) => card.querySelector('span')?.textContent.includes('Importação')), stripsOk: [...document.querySelectorAll('a[href^="/produto/"]:not([data-slide] a)')].every((card) => /Importação|Entrega em todo Brasil/.test(card.querySelector('span')?.textContent ?? '')), chip: document.querySelector('ul[aria-label="Filtros ativos"]')?.textContent ?? '' })`);
  check("departamento novo: Relógios & Smartwatches abre com produtos da China e do Brasil, cada um com a sua tarja, e o chip do filtro", watches.cards >= 1 && watches.china && watches.stripsOk && /Relógios & Smartwatches/.test(watches.chip), JSON.stringify(watches));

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
    "institucional: /trocas mostra razão social, CNPJ, inscrição estadual, endereço fiscal e e-mail, sem placeholder",
    /Dados da empresa/.test(institutional.text) &&
      COMPANY_LINES.every((line) => institutional.text.includes(line)) &&
      institutional.text.includes("E-mail: suporte@mellimax.shop") &&
      institutional.text.includes("WhatsApp: +55 21 98627-1011") &&
      !/em cadastro|A definir/.test(institutional.text) &&
      JSON.stringify(institutional.links) === JSON.stringify(["mailto:suporte@mellimax.shop", "https://wa.me/5521986271011"]),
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
  check("mobile: rodapé com razão social, CNPJ, inscrição estadual e endereço fiscal", JSON.stringify(footerMobile.lines) === JSON.stringify(COMPANY_LINES), JSON.stringify(footerMobile));
  await mobile.evaluate("window.scrollTo(0, document.querySelector('section[aria-labelledby=\"departamentos\"]').getBoundingClientRect().top + window.scrollY - 60); true");
  await shots(mobile, "6-departamentos-mobile");
  const strip = await mobile.evaluate(`(() => {
    const section = document.querySelector('section[aria-labelledby="departamentos"]');
    const cards = [...section.querySelectorAll('a[data-department-card]')];
    const scroller = cards[0].parentElement;
    const style = getComputedStyle(scroller);
    return { cards: cards.length, display: style.display, overflowX: style.overflowX, scrollable: scroller.scrollWidth > scroller.clientWidth, height: Math.round(section.getBoundingClientRect().height), productsTop: Math.round(document.querySelector('#vitrine').getBoundingClientRect().top + window.scrollY), overflow: document.documentElement.scrollWidth - window.innerWidth };
  })()`);
  check(
    "mobile: os 18 departamentos numa faixa horizontal rolável, sem rolar a página e sem empilhar",
    strip.cards === 18 && strip.display === "flex" && strip.overflowX === "auto" && strip.scrollable && strip.overflow <= 0 && strip.height < 260 && strip.productsTop < 800,
    JSON.stringify(strip),
  );
  const lastBadge = await mobile.evaluate(`(() => { const cards = [...document.querySelectorAll('a[data-department-card]')]; const scroller = cards[0].parentElement; scroller.scrollLeft = scroller.scrollWidth; const rect = cards.at(-1).getBoundingClientRect(); return { name: cards.at(-1).textContent.replace(/\\s+/g, ' ').trim(), left: Math.round(rect.left), right: Math.round(rect.right), width: window.innerWidth, overflow: document.documentElement.scrollWidth - window.innerWidth }; })()`);
  check("mobile: rolando a faixa, o último departamento (Jardim & Camping) fica visível", /Jardim & Camping/.test(lastBadge.name) && lastBadge.left >= 0 && lastBadge.right <= lastBadge.width && lastBadge.overflow <= 0, JSON.stringify(lastBadge));
  await shots(mobile, "6-departamentos-mobile-fim");
  await mobile.goto("/trocas");
  await mobile.waitFor("!!document.querySelector('[data-company-card]')", { label: "dados da empresa em /trocas no mobile" });
  const cardMobile = await mobile.evaluate(`(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, lines: document.querySelectorAll('[data-company-card] [data-company-line]').length, text: document.querySelector('[data-company-card]').textContent.includes('NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA') }))()`);
  check("mobile: dados da empresa em /trocas com as 4 linhas e sem rolagem horizontal", cardMobile.overflow <= 0 && cardMobile.lines === 4 && cardMobile.text, JSON.stringify(cardMobile));
  await mobile.goto("/minha-conta");
  await mobile.waitFor("!!document.querySelector('[role=\"tab\"]')", { label: "conta mobile" });
  const accountOverflow = await mobile.evaluate(`document.documentElement.scrollWidth - window.innerWidth`);
  check("mobile: /minha-conta sem rolagem horizontal", accountOverflow <= 0, accountOverflow);
  await shots(mobile, "6-login-mobile");
}
