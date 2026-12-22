export const title = "Login e minha conta";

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

const alert = '[role="alert"]';
const hasAlert = (text) => `(${alert} && document.querySelector(${JSON.stringify(alert)}).textContent.includes(${JSON.stringify(text)})) || false`;
const post = (path, body, then = "(r) => r.status") =>
  `fetch(${JSON.stringify(path)}, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(${JSON.stringify(body)}) }).then(${then})`;

export default async function run({ newPage, check, shots }) {
  const page = await newPage({});
  await page.goto("/minha-conta");
  await page.waitFor("!!document.querySelector('form')", { label: "painel de login" });
  const intro = await page.evaluate(`(() => ({
    selected: document.querySelector('[role="tab"][aria-selected="true"]')?.textContent.trim(),
    google: !!document.querySelector('a[href="/api/auth/google"]'),
    googleDivider: document.body.textContent.includes("ou com e-mail e senha")
  }))()`);
  check("painel abre na aba Entrar", intro.selected === "Entrar", intro.selected);
  check("Google fica oculto quando não configurado", !intro.google && !intro.googleDivider);
  check("/api/auth/config responde google:false", (await page.evaluate("fetch('/api/auth/config').then((r) => r.json()).then((d) => d.google)")) === false);
  check("/api/auth/me anônimo devolve 401", (await page.evaluate("fetch('/api/auth/me').then((r) => r.status)")) === 401);

  await page.click("#tab-register");
  await page.waitFor("!!document.querySelector('input[name=\"cpf\"]')", { label: "formulário de cadastro" });
  await page.type('input[name="name"]', "Maria da Silva");
  await page.type('input[name="email"]', "maria@example.com");
  await page.type('input[name="cpf"]', "11144477735");
  await page.type('input[name="password"]', "senha-forte-123");
  await page.type('input[name="confirm"]', "senha-forte-12");
  check("máscara de CPF aplicada ao digitar", (await page.value('input[name="cpf"]')) === "111.444.777-35", await page.value('input[name="cpf"]'));
  await page.click('button[type="submit"]');
  await page.waitFor(hasAlert("As senhas não conferem"), { label: "aviso de senhas diferentes" });
  check("cadastro: senhas diferentes são barradas no navegador", true);

  await page.setValue('input[name="cpf"]', "111.111.111-11");
  await page.click('button[type="submit"]');
  await page.waitFor(hasAlert("Informe um CPF válido"), { label: "aviso de CPF inválido" });
  check("cadastro: CPF inválido é barrado no navegador", true);

  await page.setValue('input[name="cpf"]', "111.444.777-35");
  await page.type('input[name="confirm"]', "senha-forte-123");
  await page.click('button[type="submit"]');
  await page.waitFor("document.body.textContent.includes('Olá, Maria')", { label: "conta criada" });
  const created = await page.evaluate(`(() => ({
    heading: document.querySelector('h1')?.textContent.trim(),
    header: document.querySelector('a[href="/minha-conta"]').textContent.trim(),
    tabs: [...document.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim()).join(","),
    email: [...document.querySelectorAll("input")].find((input) => input.value.includes("example.com"))?.value ?? "",
    readOnly: [...document.querySelectorAll("input")].find((input) => input.value.includes("example.com"))?.readOnly ?? false
  }))()`);
  check("cadastro: entra direto na conta", created.heading === "Minha conta" && /Olá, Maria/.test(await page.text("main")), created.heading);
  check("header mostra o primeiro nome", created.header === "Maria", created.header);
  check("abas: dados, cupons Genius e pedidos", created.tabs === "Meus dados e endereço,Cupons Genius,Meus pedidos", created.tabs);
  check("e-mail aparece somente para leitura", created.email === "maria@example.com" && created.readOnly, JSON.stringify(created));
  const { cookies } = await page.send("Network.getCookies", { urls: [page.base] });
  const session = cookies.find((cookie) => cookie.name === "mm_session");
  const hint = cookies.find((cookie) => cookie.name === "mm_ui");
  check("cookie de sessão HttpOnly e SameSite=Lax", Boolean(session?.httpOnly && session.sameSite === "Lax" && session.value.length > 60), JSON.stringify(session && { httpOnly: session.httpOnly, sameSite: session.sameSite }));
  check("cookie de dica legível pelo JavaScript", hint?.value === "1" && !hint.httpOnly);
  await shots(page, "6-conta-dados-desktop");

  await page.type('input[name="phone"]', "11988887777");
  check("máscara de telefone", (await page.value('input[name="phone"]')) === "(11) 98888-7777", await page.value('input[name="phone"]'));
  await page.setValue('input[name="birth_date"]', "1990-05-12");
  await page.type('input[name="cep"]', "01310000");
  check("máscara de CEP", (await page.value('input[name="cep"]')) === "01310-000", await page.value('input[name="cep"]'));
  await page.evaluate(`(() => { document.querySelector('input[name="cep"]').blur(); return true; })()`);
  await page.waitFor("document.querySelector('input[name=\"street\"]').value !== ''", { label: "ViaCEP preencher o endereço", timeout: 20000 });
  const filled = await page.evaluate(`(() => ({ street: document.querySelector('input[name="street"]').value, neighborhood: document.querySelector('input[name="neighborhood"]').value, city: document.querySelector('input[name="city"]').value, state: document.querySelector('select[name="state"]').value }))()`);
  check("ViaCEP preenche rua, bairro, cidade e UF", /Paulista/i.test(filled.street) && /Bela Vista/i.test(filled.neighborhood) && filled.city === "São Paulo" && filled.state === "SP", JSON.stringify(filled));

  await page.click('button[type="submit"]');
  await page.waitFor(hasAlert("Complete o endereço"), { label: "aviso de endereço incompleto" });
  check("perfil: endereço sem número não salva", true);
  await page.type('input[name="number"]', "1000");
  await page.type('input[name="complement"]', "apto 12");
  await page.click('button[type="submit"]');
  await page.waitFor("document.body.textContent.includes('Dados salvos.')", { label: "toast de dados salvos" });
  check("perfil: salvar exibe confirmação", true);

  const meBefore = page.apiCalls().filter((call) => call === "GET /api/auth/me").length;
  await page.goto("/minha-conta");
  await page.waitFor("document.body.textContent.includes('Olá, Maria')", { label: "sessão mantida após recarregar" });
  const persisted = await page.evaluate(`(() => ({
    phone: document.querySelector('input[name="phone"]').value,
    birth: document.querySelector('input[name="birth_date"]').value,
    street: document.querySelector('input[name="street"]').value,
    number: document.querySelector('input[name="number"]').value,
    complement: document.querySelector('input[name="complement"]').value,
    state: document.querySelector('select[name="state"]').value
  }))()`);
  check("sessão: continua logado após recarregar a página", true);
  check(
    "perfil: dados e endereço persistidos",
    persisted.phone === "(11) 98888-7777" && persisted.birth === "1990-05-12" && /Paulista/i.test(persisted.street) && persisted.number === "1000" && persisted.complement === "apto 12" && persisted.state === "SP",
    JSON.stringify(persisted),
  );
  const meApi = page.apiCalls().filter((call) => call === "GET /api/auth/me").length - meBefore;
  check("sessão: exatamente uma leitura /api/auth/me por carregamento", meApi === 1, meApi);

  await page.click("#tab-genius");
  await page.waitFor("document.querySelector('#tab-genius').getAttribute('aria-selected') === 'true' && !!document.querySelector('#genius-referral-link')", { label: "aba Genius" });
  const geniusTab = await page.evaluate(`(() => ({
    text: document.querySelector('#account-panel').textContent,
    link: document.querySelector('#genius-referral-link').value
  }))()`);
  check("aba Cupons Genius mostra o painel do programa com o link de indicação", /Nível|cupom Genius/i.test(geniusTab.text) && /Seu link de indicação/.test(geniusTab.text) && !/Em breve/.test(geniusTab.text) && /ref=[a-hjkmnp-z2-9]{8}$/.test(geniusTab.link), geniusTab.link);
  await page.evaluate(`(() => { document.querySelector('#tab-genius').focus(); return true; })()`);
  await page.press("ArrowRight");
  await page.waitFor("document.querySelector('#tab-pedidos').getAttribute('aria-selected') === 'true'", { label: "aba pedidos pela seta" });
  check("abas: seta do teclado troca de aba", /Meus pedidos/.test(await page.text("#account-panel")));
  await shots(page, "6-conta-pedidos-desktop");

  await page.click("#tab-dados");
  await page.click("#account-logout");
  await page.waitFor("!!document.querySelector('form') && !!document.querySelector('#tab-login')", { label: "painel de login após sair" });
  check("sair: volta para o painel de login", (await page.text('a[href="/minha-conta"]')) === "Área do Cliente");
  await page.goto("/minha-conta");
  await page.waitFor("!!document.querySelector('#tab-login')", { label: "continua deslogado" });
  check("sair: continua deslogado após recarregar", (await page.evaluate("fetch('/api/auth/me').then((r) => r.status)")) === 401);

  await page.type('input[name="email"]', "maria@example.com");
  await page.type('input[name="password"]', "errou-errou");
  await page.click('button[type="submit"]');
  await page.waitFor(hasAlert("E-mail ou senha incorretos"), { label: "aviso de senha errada" });
  check("login: senha errada mostra aviso", true);
  await page.type('input[name="password"]', "senha-forte-123");
  await page.click('button[type="submit"]');
  await page.waitFor("document.body.textContent.includes('Olá, Maria')", { label: "login" });
  check("login: entra na conta com a senha certa", true);

  await page.waitFor("document.body.textContent.includes('Olá, Maria') && !!document.querySelector('#password-submit')", { label: "área de segurança" });
  const security = await page.evaluate(`(() => ({
    title: document.querySelector('#security-title')?.textContent.trim(),
    hasPassword: typeof document.querySelector('#current-password') === 'object',
    autoComplete: [...document.querySelectorAll('#current-password, #new-password, #confirm-password')].map((input) => input.getAttribute('autocomplete')).join(',')
  }))()`);
  check("segurança: área de senha na conta logada", security.title === "Segurança" && security.hasPassword && security.autoComplete === "current-password,new-password,new-password", JSON.stringify(security));
  await page.type("#current-password", "senha-errada-atual");
  await page.type("#new-password", "nova-senha-456");
  await page.type("#confirm-password", "nova-senha-456");
  await page.click("#password-submit");
  await page.waitFor(hasAlert("Senha atual incorreta"), { label: "aviso de senha atual errada" });
  check("trocar senha: senha atual errada é recusada", true);
  await page.setValue("#current-password", "senha-forte-123");
  await page.setValue("#confirm-password", "nova-senha-999");
  await page.click("#password-submit");
  await page.waitFor(hasAlert("As senhas não conferem"), { label: "aviso de confirmação diferente" });
  check("trocar senha: confirmação diferente é barrada", true);
  const beforeChange = (await page.send("Network.getCookies", { urls: [page.base] })).cookies.find((cookie) => cookie.name === "mm_session")?.value;
  await page.setValue("#confirm-password", "nova-senha-456");
  await page.click("#password-submit");
  await page.waitFor("document.body.textContent.includes('Senha alterada.')", { label: "toast de senha alterada" });
  const afterChange = (await page.send("Network.getCookies", { urls: [page.base] })).cookies.find((cookie) => cookie.name === "mm_session")?.value;
  check("trocar senha: salva, mantém o cliente logado com sessão nova e limpa o formulário", (await page.evaluate("fetch('/api/auth/me').then((r) => r.status)")) === 200 && Boolean(afterChange) && afterChange !== beforeChange && (await page.value("#current-password")) === "", "");
  check("trocar senha: conta continua com senha ativa", (await page.evaluate("fetch('/api/auth/me').then((r) => r.json()).then((d) => d.user.hasPassword)")) === true);
  await page.click("#account-logout");
  await page.waitFor("!!document.querySelector('#tab-login')", { label: "login após trocar a senha" });
  await page.type('input[name="email"]', "maria@example.com");
  await page.type('input[name="password"]', "senha-forte-123");
  await page.click('button[type="submit"]');
  await page.waitFor(hasAlert("E-mail ou senha incorretos"), { label: "senha antiga recusada" });
  check("trocar senha: a senha antiga deixa de funcionar", true);
  await page.setValue('input[name="password"]', "nova-senha-456");
  await page.click('button[type="submit"]');
  await page.waitFor("document.body.textContent.includes('Olá, Maria')", { label: "login com a senha nova" });
  check("trocar senha: login com a senha nova funciona", true);

  const other = await newPage({});
  await other.goto("/minha-conta");
  await other.waitFor("!!document.querySelector('form')", { label: "segundo contexto" });
  const second = await other.evaluate(
    post("/api/auth/register", { name: "Bia Souza", email: "bia@example.com", cpf: "52998224725", password: "senha-forte-123" }, "(r) => r.status"),
  );
  check("segunda conta criada pela API", second === 201, second);
  const { cookies: otherCookies } = await other.send("Network.getCookies", { urls: [other.base] });
  const otherSession = otherCookies.find((cookie) => cookie.name === "mm_session")?.value ?? "";
  await page.setValue('input[name="cpf"]', "529.982.247-25");
  await page.click('button[type="submit"]');
  await page.waitFor(hasAlert("já está em uso"), { label: "aviso de CPF em uso" });
  check("perfil: CPF de outra conta é recusado pelo servidor", true);

  const conflict = await other.evaluate(
    `fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Clone', email: 'bia@example.com', cpf: '52998224725', password: 'senha-forte-123' }) }).then(async (r) => r.status + ' ' + (await r.json()).error)`,
  );
  check("API: e-mail repetido devolve 409", /^409 /.test(conflict), conflict);
  const cross = await fetch(`${other.base}/api/auth/profile`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example", Cookie: `mm_session=${otherSession}` },
    body: JSON.stringify({ name: "Hacker" }),
  }).then((r) => r.status);
  check("API: origem cruzada é recusada (403) mesmo com sessão válida", cross === 403, cross);
  const preflight = await fetch(`${other.base}/api/auth/profile`, {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" },
  });
  check("API: preflight CORS de outro domínio não é aceito", preflight.status < 200 || preflight.status >= 300, `${preflight.status} ${preflight.headers.get("access-control-allow-origin")}`);

  let throttle = null;
  for (let attempt = 0; attempt < 12 && !throttle; attempt++) {
    throttle = await other.evaluate(
      post("/api/auth/login", { email: "bia@example.com", password: `tentativa-errada-${attempt}` }, "(r) => (r.status === 429 ? r.json().then((d) => d.error) : null)"),
    );
  }
  check("API: falhas repetidas disparam o limite (429)", /Muitas tentativas/.test(throttle ?? ""), throttle);

  let flood = null;
  for (let attempt = 0; attempt < 10 && !flood; attempt++) {
    flood = await other.evaluate(
      post("/api/auth/register", { name: `Lote ${attempt}`, email: `lote${attempt}@example.com`, cpf: cpfFrom(500 + attempt), password: "senha-forte-123" }, "(r) => (r.status === 429 ? r.json().then((d) => d.error) : null)"),
    );
  }
  check("API: cadastros em massa do mesmo IP são limitados (429)", /Muitas contas/.test(flood ?? ""), flood);

  const mobile = await newPage({ mobile: true });
  await mobile.goto("/minha-conta");
  await mobile.waitFor("!!document.querySelector('#tab-login')", { label: "login mobile" });
  const overflow = await mobile.evaluate(`document.documentElement.scrollWidth - window.innerWidth`);
  check("mobile: /minha-conta sem rolagem horizontal", overflow <= 0, overflow);
  await shots(mobile, "6-login-mobile");

  await page.click("#account-logout");
  await page.waitFor("!!document.querySelector('#tab-login')", { label: "painel de login" });

  await page.type('input[name="email"]', "maria@example.com");
  await page.click("#forgot-link");
  await page.waitFor("!!document.querySelector('#forgot-submit')", { label: "formulário esqueci minha senha" });
  const forgot = await page.evaluate(`(() => ({
    title: document.querySelector('#forgot-title')?.textContent.trim(),
    tabs: [...document.querySelectorAll('[role="tab"]')].length,
    email: document.querySelector('#forgot-email')?.value
  }))()`);
  check("esqueci minha senha: abre o formulário com o e-mail já digitado", forgot.title === "Redefinir senha" && forgot.tabs === 0 && forgot.email === "maria@example.com", JSON.stringify(forgot));
  await page.click("#forgot-submit");
  await page.waitFor("!!document.querySelector('#forgot-status')", { label: "confirmação do envio", timeout: 20000 });
  const forgotStatus = await page.text("#forgot-status");
  const forgotApi = await page.evaluate(
    post("/api/auth/forgot-password", { email: "naoexiste@example.com" }, "(r) => r.json().then((d) => d.message)"),
  );
  check("esqueci minha senha: mostra a confirmação sem revelar se a conta existe", /Se existir uma conta com este e-mail/.test(forgotStatus) && forgotStatus === forgotApi, forgotStatus);
  await page.click("#forgot-back");
  await page.waitFor("!!document.querySelector('#tab-login')", { label: "volta para o login" });
  check("esqueci minha senha: volta para o login", (await page.evaluate("document.querySelectorAll('form').length")) === 1);

  await page.goto("/redefinir-senha");
  await page.waitFor(hasAlert("Link inválido ou expirado"), { label: "link ausente" });
  const noToken = await page.evaluate(`(() => ({ form: !!document.querySelector('#reset-submit'), robots: document.querySelector('meta[name="robots"]')?.content, link: document.querySelector('main a[href="/minha-conta"]')?.textContent.trim() }))()`);
  check("redefinir senha: sem link mostra o aviso e o caminho para pedir outro", noToken.form === false && noToken.robots === "noindex" && noToken.link === "Pedir um novo link", JSON.stringify(noToken));
  await page.goto(`/redefinir-senha?token=${"A".repeat(43)}`);
  await page.waitFor("!!document.querySelector('#reset-submit')", { label: "formulário de nova senha" });
  await page.type("#reset-password", "curta");
  await page.type("#reset-confirm", "curta");
  await page.click("#reset-submit");
  await page.waitFor(hasAlert("pelo menos 8 caracteres"), { label: "aviso de senha curta" });
  check("redefinir senha: senha curta é barrada no navegador", true);
  await page.setValue("#reset-password", "nova-senha-456");
  await page.setValue("#reset-confirm", "outra-coisa-999");
  await page.click("#reset-submit");
  await page.waitFor(hasAlert("As senhas não conferem"), { label: "aviso de senhas diferentes" });
  check("redefinir senha: confirmação diferente é barrada", true);
  await page.setValue("#reset-confirm", "nova-senha-456");
  await page.click("#reset-submit");
  await page.waitFor(hasAlert("Link inválido ou expirado"), { label: "aviso de link inválido", timeout: 20000 });
  check("redefinir senha: link inválido é recusado pelo servidor e o cliente continua deslogado", (await page.evaluate("fetch('/api/auth/me').then((r) => r.status)")) === 401);
  await shots(page, "6-redefinir-senha-desktop");
}
