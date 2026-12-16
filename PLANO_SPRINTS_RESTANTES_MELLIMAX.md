# Plano Completo de Execução — Sprints Restantes (`mellimax.shop`)

- **Repositório:** `https://github.com/catalani22/mellimax.shop` (branch `main`)
- **Base atual publicada:** o último commit da `main` entra em produção sozinho (Cloudflare Pages conectado ao GitHub). Sprint 1 + Fatias 5B a 16 no ar (checkout real desde 16/12), com o banco D1 remoto ativo desde 05/12; 4.759 produtos ativos (1.483 do estoque Brasil e 3.276 da China), 4.743 no `merchant-feed.xml` (todos com `google_product_category`), 4.769 URLs no `sitemap.xml`; 202 testes no Node e 448 checagens headless verdes
- **Stack:** Vite `6.4.6` + React `19.3.1` + Tailwind `4.3.5` + `react-router-dom` `7.18.7` + Cloudflare Pages + Pages Functions + D1 (`DB`) + R2 (`MEDIA`)
- **Executor:** OpenCode (`GLM 5.4 Coding Plan`) em micro-sessões curtas (2.000 tokens de saída por sessão, sempre rodando `/compact` antes de cada nova fatia)

---

## Regras Invioláveis de Arquitetura e Operação

1. **Zero consumo de D1 na navegação pública:** `Home`, `Product`, `Blog`, `Header`, `CategoriesDrawer` e buscas leem exclusivamente os arquivos estáticos em `/data/*` com cache em memória (`0` leituras D1, `0` polling, `0` `setInterval`). O D1 só é acionado em rotas autenticadas/transacionais (`/api/auth/*`, `/api/genius/*`, `/api/orders/*`, `/api/webhooks/*`, `/api/admin/*`).
2. **Mídia leve:** Vídeos sempre com `preload="none"` ou montagem sob ativação do slide (`0` `.mp4` baixado no load inicial). Nunca armazenar binários no D1.
3. **Limites Cloudflare Free:** Manter bundle e arquivos estáticos bem abaixo de 20.000 arquivos e 25 MiB por arquivo; quando entrarem os ~3.000 itens da China, aplicar *sharding* nos JSONs de detalhes.
4. **Segurança e Git:** Nunca gravar tokens, chaves de API ou senhas em arquivos versionados; usar token GitHub apenas na URL do `git push` (nunca em logs ou commits); autor Git `catalani22 <peritocatalani@gmail.com>`; sem emojis no código.
5. **Validação obrigatória por fatia:** `npm run build` verde + testes automatizados no Chrome headless + commit + push + verificação `git ls-remote == git rev-parse HEAD`.

---

## Pendências Pontuais da Fatia 5B (Absorvidas na Fatia 6)

- [x] Isentar `"Mini Câmera Digital Infantil com Capa de Silicone"` da regra `FEED_EXCLUDE` em `scripts/import_catalog.mjs` (brinquedo infantil, não câmera espiã). — Feito na Fatia 6.
- [x] Revisar agrupamento de departamentos em `src/lib/departments.js`: mover `"Utilidades Domésticas/ e Acessórios"` de `Ferramentas & Utilidades` para `Casa & Cozinha`; revisar `Antiguidades e Coleções` e `Agro / Indústria e Comércio`. — Feito na Fatia 6.
- [x] Encadear `npm run seo:generate` ao final de `npm run catalog:import` e adicionar `<g:google_product_category>` no `scripts/generate_seo.mjs`. — Encadeamento feito na Fatia 6; `google_product_category` entrou na Fatia 14, em todos os itens do feed.
- [ ] Confirmar texto jurídico de `/trocas` (7 dias arrependimento pelo Art. 49 do CDC com frete de devolução custeado pela loja, 30 dias de garantia e estorno Pix/cripto em até 5 dias úteis). — Depende do dono.

---

## SPRINT 2 — Banco D1, Autenticação, Programa Genius, Carrinho e Gateways (Fatias 6 a 10)

### Fatia 6 — Ativação D1 + Ajustes 5B + Autenticação de Clientes + `/minha-conta`

- **Pré-requisito manual (1 min no painel Cloudflare):** Criar o banco D1 `mellimax-shop-db` (Workers & Pages -> D1 -> Create), copiar o `database_id` e colar no `wrangler.toml` (descomentando `[[d1_databases]]`).
- **Escopo técnico:**
  - Aplicar os 3 ajustes pendentes da Fatia 5B (`Mini Câmera Infantil` no feed, `Utilidades Domésticas` em `Casa & Cozinha`, encadear `seo:generate` no `catalog:import`).
  - Executar `db/schema.sql` no D1 local e remoto (`wrangler d1 execute mellimax-shop-db --remote --file=db/schema.sql`).
  - Criar `functions/api/_lib/auth.js` (JWT HMAC-SHA256 via Web Crypto API, hash de senha PBKDF2, cookie `HttpOnly; Secure; SameSite=Lax`, validação de CPF).
  - Criar endpoints em `functions/api/auth/`:
    - `POST /api/auth/register` (nome, e-mail, CPF, senha, `referral_code` único gerado automaticamente).
    - `POST /api/auth/login` (e-mail + senha).
    - `GET /api/auth/google` e `GET /api/auth/google/callback` (Google OAuth2).
    - `GET /api/auth/me` e `POST /api/auth/logout`.
  - Criar página `/minha-conta` (`src/pages/Account.jsx`) com abas: **Meus Dados & Endereço**, **Cupons Genius** (placeholder para Fatia 7) e **Meus Pedidos** (placeholder para Fatia 10); conectar o botão **Área do Cliente** do `Header.jsx`.
- **Prompt pronto para o OpenCode (após `/compact`):**

```text
FATIA 6 — AJUSTES 5B + CLOUDFLARE D1 + AUTH CLIENTES + /MINHA-CONTA (em /home/netuno/mellimax.shop):
1. Ajustes 5B: em scripts/import_catalog.mjs isente "Mini Camera Digital Infantil" do FEED_EXCLUDE e encadeie generate_seo.mjs ao final; em src/lib/departments.js mova "Utilidades Domesticas" para Casa & Cozinha; rode npm run catalog:import.
2. Configure functions/api/_lib/auth.js (Web Crypto JWT + PBKDF2 + validacao CPF) e endpoints functions/api/auth/{register,login,google,callback,me,logout}.js usando env.DB (tabelas users e coupons_genius de db/schema.sql).
3. Crie src/pages/Account.jsx (/minha-conta) com login/cadastro, botao Google OAuth e edicao de perfil/endereco/CPF; conecte o link no Header.jsx. Zero chamadas D1 nas paginas publicas.
4. Rode npm run build, valide no Chrome headless (harness CDP em tests/e2e/cdp.mjs), commit "feat: d1 auth clientes, minha conta e ajustes 5b (fatia 6)" e push para main.
```

### Fatia 7 — Programa de Fidelidade e Indicação Cupons Genius

- **Escopo técnico:**
  - Captura persistente de `?ref=CODIGO` na URL (salvo em localStorage por 30 dias) e incremento de cliques via `POST /api/genius/track-click` (com debounce/dedupe por sessão para evitar abuso).
  - Regras progressivas nas tabelas `coupons_genius` e `shares`:
    - Nível 1 (Cadastro / 1ª compra ou 3 compartilhamentos validados): Cupom pessoal de 10% OFF vinculado ao CPF.
    - Nível 2 (2 compras concluídas ou 1 indicação convertida): Cupom pessoal de 15% OFF vinculado ao CPF.
    - Nível 3 (5+ compras ou 3+ indicações convertidas): Cupom VIP 20% OFF vinculado ao CPF.
  - Endpoints em `functions/api/genius/`:
    - `GET /api/genius/summary` (nível atual, link `?ref=`, total de cliques, conversões e lista de cupons ativos/usados).
    - `POST /api/genius/validate-coupon` (valida código + CPF no checkout, retornando percentual de desconto sem queimar o cupom antes do pagamento).
  - Atualizar o botão "Compartilhar e ganhe desconto Genius" na `Product.jsx` para usar o `referral_code` do usuário logado (ou abrir modal rápido de cadastro/login) e preencher a aba Cupons Genius em `/minha-conta`.
- **Prompt pronto para o OpenCode (após `/compact`):**

```text
FATIA 7 — PROGRAMA DE INDICACAO E CUPONS GENIUS (em /home/netuno/mellimax.shop):
1. Implemente captura global de ?ref= (30 dias em localStorage) e endpoints functions/api/genius/{track-click,summary,validate-coupon}.js integrados as tabelas users, coupons_genius e shares no D1.
2. Regras: cupons progressivos vinculados ao CPF (10% Nivel 1, 15% Nivel 2, 20% Nivel 3), validacao anti-reuso e calculo cumulativo limpo com Pix/Cripto.
3. Conecte o botao Compartilhar Genius em src/pages/Product.jsx (usando referral_code do cliente logado) e complete a aba Cupons Genius em src/pages/Account.jsx.
4. Rode npm run build, teste no Chrome headless, commit "feat: programa genius, rastreio ref e cupons por cpf (fatia 7)" e push para main.
```

### Fatia 8 — Carrinho Persistente + Checkout Determinístico (Endereço, CPF, CEP e Resumo)

- **Escopo técnico:**
  - Criar `src/lib/cart.jsx` (Context + localStorage, zero D1 enquanto navega): adicionar, remover, alterar quantidade, badge dinâmico no `Header.jsx` e botões "Comprar agora" / "Adicionar ao carrinho" funcionais em `Product.jsx` e `ProductCard.jsx`.
  - Criar `/carrinho` (`src/pages/Cart.jsx`) e `/checkout` (`src/pages/Checkout.jsx`):
    - Dados obrigatórios do recebedor (trava determinística para dropshipping nacional/internacional): Nome completo, CPF válido (dígitos verificadores), Data de Nascimento (exigida pelas transportadoras/AliExpress Brasil), Telefone/WhatsApp com DDD, CEP com preenchimento automático via ViaCEP, Logradouro, Número, Complemento obrigatório/explícito (apto/bloco/casa ou "Sem complemento"), Bairro, Cidade e UF.
    - Campo para aplicar Cupom Genius (`/api/genius/validate-coupon`).
    - Seletor de forma de pagamento exibindo cálculo transparente:
      - Pix (5% OFF automático)
      - Cripto USDT/BTC (5% OFF automático)
      - Cartão de Crédito (até 12x)
    - Exibir prazo consolidado do carrinho (4–8 dias úteis se 100% Selo Verde BR; 12–22 dias úteis se houver Selo Vermelho CN).
  - Endpoint `POST /api/orders/create`: valida preços reais no servidor contra o catálogo/D1 (nunca confia no preço enviado pelo front-end), grava `orders` + `order_items` com `status = 'pending'` e devolve `order_id` + resumo para pagamento.
- **Prompt pronto para o OpenCode (após `/compact`):**

```text
FATIA 8 — CARRINHO PERSISTENTE + CHECKOUT DETERMINISTICO (em /home/netuno/mellimax.shop):
1. Crie src/lib/cart.jsx (localStorage, 0 D1) e conecte contador no Header.jsx e botoes em Product.jsx.
2. Crie /carrinho e /checkout com formulario completo para despacho sem erro: Nome, CPF validado, Data de Nascimento, Telefone, CEP (ViaCEP), Endereco, Numero, Complemento explicito, Bairro, Cidade/UF, campo Cupom Genius e seletor Pix (5% OFF), Cripto (5% OFF) ou Cartao (12x).
3. Crie functions/api/orders/create.js recalculando precos no servidor e gravando orders + order_items no D1 com status pending.
4. Rode npm run build, teste fluxo completo no Chrome headless, commit "feat: carrinho persistente e checkout deterministico (fatia 8)" e push para main.
```

### Fatia 9 — Checkout Real: Pix Direto Cora PJ (BR Code EMV) + InfinitePay (Cartão e Pix)

- **Concluída em 16/12/2026.** Substitui o plano original de gateway (descartado pelo dono): a loja não tem rota, botão, texto nem variável de Mercado Pago ou Mercado Livre, e `tests/unit/payments-ui.test.mjs` falha se algum aparecer em `src/`, `functions/` ou `extensions/`.

- **Escopo entregue:**
  - Checkout com três formas na ordem de prioridade, cada uma com selo curto e total recalculado na hora: 1. Pix Direto (Cora PJ), padrão, "5% OFF · Instantâneo"; 2. Cartão ou Pix (InfinitePay), "Até 12x · Aprovação rápida", pelo valor cheio (no checkout da InfinitePay o cliente parcela em até 12x ou paga por Pix automático com 5% OFF); 3. Criptomoedas (NOWPayments), "5% OFF · BTC / USDC". As formas vêm de `GET /api/payments`.
  - Pix Direto: `functions/api/_lib/pix.js` gera o BR Code EMV do Banco Central (`00`, `26` com a GUI `br.gov.bcb.pix` e a chave `CORA_PIX_KEY`, `52`, `53`, `54`, `58`, `59` `MELLI MAX SHOP`, `60` `CAMPOS`, `62` com o txid `MMLX` + número do pedido e `63` com o CRC16-CCITT `0x1021`/`0xFFFF`). A página do pedido desenha o QR Code em SVG no navegador (codificador próprio, `src/lib/qrcode.js`), com Pix Copia e Cola, botão "Copiar código Pix", valor exato, número do pedido e botão "Enviar comprovante no WhatsApp".
  - Painel `/painel-mx`: fila "Aguardando Pix (Cora)" com número, txid, cliente e valor com desconto, e o botão "Confirmar Pagamento" de 1 clique (`POST /api/admin/orders/:id/pay`), que marca `paid` e grava `paid_at`.
  - InfinitePay Checkout Integrado: `POST /links` com `X-Api-Key`, `handle`, `order_nsu`, `items` em centavos, `redirect_url` (`/pedido/confirmacao?order=<id>`), `webhook_url`, `customer` e `options` (pagamento único, sem endereço, cartão e Pix, 5% de desconto no Pix, validade de 7 dias). `POST /api/webhooks/infinitepay` e `POST /api/orders/verify-infinitepay` chamam `POST /payment_check` e só marcam o pedido como pago com `paid: true`; aviso forjado ou ainda não confirmado responde 400, e o replay não duplica estado.
- **Segurança:** os cinco segredos ficam só no Cloudflare Pages (`CORA_PIX_KEY`, `INFINITEPAY_HANDLE`, `INFINITEPAY_API_KEY`, `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET`); nenhum valor é impresso, logado ou commitado. Redirecionamento só para `https` de domínio do provedor; o endpoint do webhook não confia no corpo sem verificar no provedor; custo, imposto, margem e multiplicador nunca saem do banco.
- **Testes:** `tests/unit/pix-emv.test.mjs` (TLV, txid, valor e CRC com o valor de referência `0x29B1`), `tests/unit/qrcode.test.mjs` (SVG renderizado decodificado pelo leitor independente `jsqr`), `tests/api/payments.test.mjs` (verificação obrigatória pelo `payment_check`, webhook forjado recusado, idempotência) e as suítes e2e `cart.mjs`, `payments.mjs` e `admin.mjs`.

### Fatia 10 — Checkout Real: Criptomoedas (NOWPayments Invoice + IPN HMAC-SHA512)

- **Concluída em 16/12/2026**, na mesma entrega da Fatia 9. A aba Meus pedidos já existia (Fatia 8) e a resposta a chamados pelo painel já existia (Fatia 11); a abertura de chamado pelo cliente continua fora do escopo entregue.

- **Escopo entregue:**
  - `functions/api/_lib/nowpayments.js`: `POST https://api.nowpayments.io/v1/invoice` com `x-api-key`, `price_amount` (total em BRL com 5% OFF), `price_currency: "brl"`, `order_id`, `order_description` ("Pedido <id> - MeLLi Max Shop"), `ipn_callback_url`, `success_url` (`/pedido/confirmacao?order=<id>&provider=nowpayments`) e `cancel_url` (`/checkout?canceled=<id>`); o cliente vai para o `invoice_url`.
  - `POST /api/webhooks/nowpayments`: HMAC-SHA512 por Web Crypto do JSON com as chaves em ordem alfabética (formato clássico), comparação em tempo constante com `x-nowpayments-sig` e 401 imediato sem tocar no banco quando o cabeçalho falta ou não bate. `finished` e `confirmed` marcam `paid` com `paid_at` e `payment_provider_id`; `partially_paid` vira `payment_status = 'partially_paid'` com os detalhes em `payment_payload`; `failed`, `expired` e `refunded` atualizam `payment_status` guardando o histórico, sem regredir pedido já pago.
  - Migration idempotente `0008_checkout_real.sql` + `scripts/migrate.mjs`: colunas `payment_status`, `payment_provider_id`, `payment_txid`, `payment_url`, `payment_payload` e `discount_brl` em `orders`, e o status `pending` convertido em `awaiting_payment`.
- **Testes:** `tests/unit/nowpayments-signature.test.mjs` (assinatura válida, inválida, corpo fora de ordem e serializações com acento escapado, geradas com o `crypto` do Node), `tests/unit/migration.test.mjs` (aplicar duas vezes não altera esquema nem dados) e o IPN em `tests/api/payments.test.mjs` e na suíte e2e `payments.mjs`.


---

## SPRINT 3 — Painel Admin Determinístico, R2 Mídia, Catálogo China (CN) e Automação (Fatias 11 a 15)

### Fatia 11 — Painel Administrativo Protegido (`/admin`) + Despacho Determinístico

- **Concluída em 07/12/2026, antes das Fatias 9 e 10, com mudanças do dono:** rota `/painel-mx` em vez de `/admin`; login por `ADMIN_SECRET_TOKEN` com cookie HttpOnly ou cabeçalho `Authorization`; bloqueio com 503 enquanto a variável não existe; e, além dos endpoints previstos, `orders/:id/pay` e `orders/:id/cancel`. Detalhes no registro abaixo.

- **Escopo técnico:**
  - Rota `/admin` totalmente desacoplada dos menus públicos (acesso direto por URL + autenticação via `ADMIN_TOKEN` / usuário `role admin` com cookie HttpOnly).
  - Endpoints em `functions/api/admin/`:
    - `GET /api/admin/orders` (filtros por status: `paid` aguardando envio, `shipped`, `pending`, `cancelled`).
    - `POST /api/admin/orders/:id/ship` (grava `tracking_code`, transportadora e muda status para `shipped`).
    - `GET /api/admin/tickets` e `POST /api/admin/tickets/:id/reply` (responder e encerrar chamados).
    - `GET /api/admin/kpis` (faturamento do dia/mês, lucro líquido estimado, ticket médio, pedidos pagos vs pendentes).
  - Card de Despacho Determinístico (à prova de erro humano):
    - Exibe foto, SKU, quantidade exata e botão "Abrir Fornecedor no AliExpress" (`supplier_url` direto).
    - Blocos individuais com botão "Copiar" 1-clique para: Nome Completo, CPF, Data de Nascimento, Telefone, CEP, Endereço + Número, Complemento, Bairro, Cidade/UF.
    - Checklist visual obrigatório (4 caixas: 1. Carrinho AliExpress vazio, 2. Origem BR/CN conferida, 3. Endereço/Complemento/CPF batendo 100%, 4. Pix pago) + campo para colar o código de rastreio e salvar envio.
- **Prompt pronto para o OpenCode (após `/compact`):**

```text
FATIA 11 — PAINEL ADMIN PROTEGIDO E DESPACHO DETERMINISTICO (em /home/netuno/mellimax.shop):
1. Crie middleware admin em functions/api/admin/_middleware.js (validando ADMIN_SECRET_TOKEN) e endpoints orders, ship, tickets e kpis no D1.
2. Crie src/pages/Admin.jsx (/admin, sem links no Header/Footer publicos) com KPIs, fila de pedidos pagos, botao abrir supplier_url, botoes de copia rapida campo a campo (Nome, CPF, Nascimento, Endereco, Complemento, CEP, Telefone), checklist visual de conferencia dupla e registro de rastreio + resposta de tickets.
3. Rode npm run build, teste /admin no Chrome headless, commit "feat: painel admin protegido e despacho deterministico (fatia 11)" e push para main.
```

### Fatia 12 — Cloudflare R2 (MEDIA) + Vídeos Cinematográficos Próprios no Mega Banner

- **Concluída em 07/12/2026, junto com a ativação do painel, a quarentena do leitor de Blu-ray e o SEO do Search Console:** o dono habilitou o R2 na conta (sem isso a API devolve o erro 10042); bucket `mellimax-shop-media` criado; binding `MEDIA` no `wrangler.toml` e no projeto Pages (produção e preview); nove clipes em `hero/w0-1.mp4` a `hero/w2-3.mp4` (1,31 a 2,46 MB, 720p, H.264, áudio AAC, `+faststart`); Mega Banner servindo `/media/hero/w<semana>-<posicao>.mp4?v=<versao>`. O banner sazonal (`SEASONAL`) continua em `public/brand`.
- **Escopo técnico:**
  - Criar `functions/media/[[path]].js` servindo objetos do bucket R2 `MEDIA` com `Cache-Control: public, max-age=31536000, immutable` e suporte a Range requests para streaming leve de MP4.
  - Criar script local `scripts/prepare_hero_videos.mjs` (usando ffmpeg instalado na máquina) que pega os 9 produtos virais selecionados para os 3 grupos semanais, corta trechos de 20s, aplica filtro cinematográfico leve (720p, H.264, `-movflags +faststart`, ~1,5–2,5 MB por vídeo) e faz upload direto para o R2 (`hero/w0-1.mp4` ... `hero/w2-3.mp4`).
  - Atualizar `src/lib/heroCampaign.js` para apontar os 9 vídeos semanais e os banners sazonais para `/media/hero/...` (eliminando dependência de hotlink externo no banner principal).
- **Prompt pronto para o OpenCode (após `/compact`):**

```text
FATIA 12 — CLOUDFLARE R2 MEDIA E VIDEOS DO MEGA BANNER NO R2 (em /home/netuno/mellimax.shop):
1. Ative binding MEDIA no wrangler.toml e crie functions/media/[[path]].js com cache imutavel e suporte a Range para MP4/WebP.
2. Crie scripts/prepare_hero_videos.mjs (ffmpeg local 720p faststart 20s) + upload via wrangler r2 object put para os 9 videos semanais do Mega Banner.
3. Atualize src/lib/heroCampaign.js para usar as URLs proprias /media/hero/* e banner sazonal no R2.
4. Rode npm run build, valide no Chrome headless, commit "feat: cloudflare r2 media e videos proprios no mega banner (fatia 12)" e push para main.
```

### Fatia 13 — Expansão Catálogo Importação Direta China (CN — Selo Vermelho ~3.000 itens) + Sharding Estático

- **Escopo técnico:**
  - Atualizar `scripts/import_catalog.mjs` para ingerir a base de produtos internacionais (`origin_badge = 'CN'`, prazo "12 a 22 dias úteis • Tributos inclusos", Selo Vermelho #DC2626), mantendo o mesmo filtro rigoroso de quarentena (ANVISA, Anatel, Marcas Famosas/BPP) e `FEED_EXCLUDE`.
  - Sharding estático anti-estouro (crucial ao dobrar para ~6.000+ produtos):
    - Em vez de 6.000 arquivos individuais em `public/data/produtos/*.json` (que aproximariam do teto de arquivos do Cloudflare Pages), agrupar detalhes/descrições em shards por prefixo/bucket (ex.: `public/data/details/shard-00.json` a `shard-31.json`, ~200 produtos por arquivo, < 150 KB cada) e atualizar `useProductDetails.js` para ler o shard correspondente por hash determinístico do slug.
    - Manter `catalog.json` compacto (< 3 MB / ~600 KB Brotli) para a vitrine abrir instantânea no 4G.
  - Reexecutar `npm run catalog:import` e `npm run seo:generate` (atualizando `merchant-feed.xml` e `sitemap.xml`).
- **Prompt pronto para o OpenCode (após `/compact`):**

```text
FATIA 13 — EXPANSAO CATALOGO CHINA SELO VERMELHO + SHARDING ESTATICO (em /home/netuno/mellimax.shop):
1. Atualize scripts/import_catalog.mjs para importar o catalogo CN (origin_badge='CN', prazo 12-22 dias uteis, Selo Vermelho) aplicando a mesma quarentena ANVISA/Anatel/BPP.
2. Substitua os milhares de JSONs individuais de produto por 32 shards deterministicos (public/data/details/shard-00..31.json) e atualize src/lib/useProductDetails.js para ler o shard pelo hash do slug (mantendo total de arquivos < 500).
3. Execute npm run catalog:import && npm run seo:generate, valide build e Chrome headless, commit "feat: catalogo china selo vermelho e sharding estatico (fatia 13)" e push para main.
```

### Fatia 14 — Motor Automático de Blog SEO Diário (2 Posts/Dia) + Feed Google Merchant Completo

- **Escopo técnico:**
  - Criar `scripts/generate_daily_posts.mjs` (Node ESM puro usando as 10 chaves gratuitas do Groq em rotação):
    - Escolhe 2 produtos de alta margem/vídeo ainda não publicados no blog, gera 2 artigos-notícia/guias de compra em português natural (título SEO, subtítulo, 3–4 parágrafos objetivos, destaques reais do produto sem promessas médicas/proibidas, tags e `product_slugs`), anexa em `public/data/posts.json` e roda `npm run seo:generate`.
  - Melhorar `scripts/generate_seo.mjs`:
    - Adicionar `<g:google_product_category>` mapeado por departamento/categoria no `merchant-feed.xml`.
    - Suporte automático a `sitemap-index.xml` caso passe de 50.000 URLs no futuro.
  - Comando único `npm run blog:daily` (`generate_daily_posts.mjs` + `seo:generate`). O commit e o push dos posts ficam manuais, como pedido pelo dono em 08/12, porque nenhum token pode entrar no `package.json`.
- **Prompt pronto para o OpenCode (após `/compact`):**

```text
FATIA 14 — GERADOR AUTOMATICO DE BLOG SEO DIARIO + GOOGLE PRODUCT CATEGORY (em /home/netuno/mellimax.shop):
1. Crie scripts/generate_daily_posts.mjs usando o pool Groq para gerar 2 artigos-noticia SEO por execucao vinculados a produtos reais de catalog.json (priorizando itens com video), salvando em public/data/posts.json sem duplicar slugs.
2. Atualize scripts/generate_seo.mjs incluindo <g:google_product_category> mapeado por departamento no merchant-feed.xml e adicione script npm run publish:daily no package.json.
3. Teste geracao de 2 posts, rode npm run seo:generate && npm run build, valide no Chrome headless, commit "feat: gerador automatico blog seo diario e categorias google merchant (fatia 14)" e push para main.
```

### Fatia 15 — Micro-Extensão Chrome de Despacho Determinístico + Checklist Go-Live PJ (CNPJ)

- **Escopo redefinido pelo dono em 09/12 e executado em 14/12:** (1) auditoria automática do catálogo antes do Google Merchant Center, em modo somente leitura; (2) extensão Chrome de despacho 1-clique ligada ao `/painel-mx`, que só preenche o endereço e nunca paga nem confirma pedido; (3) preparo fiscal da SLU, com a razão social publicada desde já e CNPJ e endereço fiscal vazios até a JUCERJA emitir. As travas do escopo original abaixo (checagem do carrinho do AliExpress e leitura reversa com banner verde) não foram pedidas nessa versão e continuam em aberto.
- **Escopo técnico original:**
  - Criar pasta local fora do deploy público (`tools/chrome-dispatch-helper/`, ignorada no build do Vite):
    - Extensão Chrome Manifest V3 100% local (sem credenciais salvas, comunicação apenas entre a aba `https://mellimax.shop/admin` e a aba de checkout do AliExpress).
  - Travas de segurança da extensão:
    - Alerta vermelho e bloqueia preenchimento se o carrinho do AliExpress tiver mais de 1 item ou item diferente do `aliexpress_item_id` do pedido.
    - Preenche automaticamente o formulário de endereço do AliExpress com os dados exatos do cliente (Nome, CPF, Data de Nascimento, Telefone, CEP, Rua, Número, Complemento, Bairro, Cidade/UF).
    - Executa leitura reversa (DOM check) comparando cada campo preenchido na tela do AliExpress contra o pedido do Admin; exibe banner VERDE 100% CONFERIDO somente quando todos os campos batem antes de você apontar o celular para pagar o Pix.
  - Checklist final de Go-Live PJ (assim que o CNPJ sair):
    - Atualizar Razão Social, CNPJ e endereço comercial em `src/lib/store.js` (reflete automaticamente no `Footer.jsx`, `/faq`, `/envios` e `/trocas`).
    - Inserir chaves de produção PJ (`MP_ACCESS_TOKEN`, `MP_PUBLIC_KEY`, `MP_WEBHOOK_SECRET`, `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_SECRET_TOKEN`) nas variáveis de ambiente do Cloudflare Pages.
    - Cadastrar `https://mellimax.shop/merchant-feed.xml` no Google Merchant Center (ativando Melhorias automáticas de imagem e listagens gratuitas).
- **Prompt do OpenCode:** recebido em 09/12/2026 e executado em 14/12/2026; resultado no registro dessa data.

### Fatia 16 — Dados Fiscais Oficiais da SLU, Catálogo Limpo (Estoque Brasil + Lote da China) e 18 Departamentos

- **Escopo definido pelo dono em 14/12 e executado em 15/12 (partindo da `main` em `28d8c40`, sem alterar imagens, sem remover menções a "frete grátis" e sem desconstruir o que já estava pronto):**
  - `src/lib/company.js` com os dados oficiais depois da JUCERJA: razão social, CNPJ 70.543.694/0001-99, inscrição estadual RJ 16911569 (no rodapé e em `/faq`, `/envios` e `/trocas`) e endereço fiscal; `structuredData.js` publica `taxID` e `address` no Organization.
  - `returnPolicyCategory` `MerchantReturnFiniteReturnWindow` em `hasMerchantReturnPolicy`, para o aviso do Search Console.
  - Catálogo: sair só os 1.629 SKUs de `/home/netuno/mellimax_reprovados.json`, mantendo os 1.483 produtos limpos do estoque Brasil; importar `/home/netuno/mellimax_china_3284.csv` deduplicando por `aliexpress_item_id`, com SKU `CN-<item id>`, `origin_badge` `CN`, prazo internacional, galeria de `imagem_1` a `imagem_6`, `price_brl`, `pix_price_brl` (5% OFF), `google_product_category`, ficha técnica e variações, sem publicar custo nem margem; rodar `catalog:import` + `generate_seo.mjs` e sincronizar o D1 remoto.
  - 18 departamentos: os 12 atuais preservados e 6 novos (Relógios & Smartwatches, Games & Periféricos, Casa Inteligente, Cozinha Gourmet & Café, Viagem & Organização, Jardim & Camping) nos dados, menus e filtros; home com grade 6×3 no desktop e faixa horizontal compacta no celular, sem rolagem horizontal da página; produtos da China mapeados e validados no e2e em desktop e celular.
- **Fluxo:** branch `fatia-16`, `npm test`, `npm run build` e `npm run test:e2e`, secret scan, commit único `feat: dados fiscais SLU, catalogo 4.7k e 18 departamentos (fatia 16)`, preview, validação live, `--ff-only` na `main`, produção, D1 remoto, limpeza, branch apagada e relatório em PT-BR.
- **Prompt do OpenCode:** recebido em 14/12/2026 (terceira versão, com a faixa compacta no celular) e executado em 15/12/2026; resultado no registro dessa data.

---

## Estado de Execução

Maintained by the executor. Atualizar ao fechar cada fatia.

| Fatia | Status | Commit | Observações |
| --- | --- | --- | --- |
| 1 a 5 | Concluída | `6c07abe` | Sprint 1; deploy Cloudflare/Dynadot pendente |
| 5B | Concluída | `5e48545` | Pendências pontuais absorvidas na Fatia 6 |
| 6 | Concluída; login e conta ativos com o D1 remoto | `a878f21` | Banco criado em 05/12 |
| 7 | Concluída; em produção com o banco ativo | dois commits de 04/12, listados no registro | Manutenção e tempo de 12 segundos aprovados pelo dono em 05/12 |
| 8 | Concluída; o pedido fica em `awaiting_payment` até a confirmação da forma de pagamento | commit "feat: d1 remoto ativo, carrinho, checkout completo e meus pedidos (fatia 8)" | Desde 16/12 as formas são as das Fatias 9 e 10 |
| 9 | Concluída; Pix Direto Cora PJ com BR Code EMV e InfinitePay (cartão e Pix) no ar | commit "feat: checkout real cora, infinitepay e nowpayments, precos da china 3x (fatias 9 e 10)" | O gateway do plano original foi descartado pelo dono; confirmação do Pix é manual no painel |
| 10 | Concluída; criptomoedas pela NOWPayments (invoice + IPN HMAC-SHA512) no ar | mesmo commit da Fatia 9 | Falta a abertura de chamado pelo cliente |
| 11 | Concluída; `/painel-mx` ativo, com `ADMIN_SECRET_TOKEN` cadastrada em 07/12 | commit "feat: painel admin protegido, despacho deterministico e ajustes vitrine (fatia 11)" | Antecipada antes das Fatias 9 e 10 |
| 12 | Concluída; mídia no R2 no ar e Mega Banner sem hotlink do AliExpress | commit "feat: r2 media, videos proprios mega banner, seo e quarentena bluray (fatia 12)" | Entraram no mesmo commit a quarentena do leitor de Blu-ray e o JSON-LD do Search Console |
| 13 | Concluída no motor; a base China ainda não foi importada porque o arquivo não existe | commit "feat: sharding 64 shards, catalogo 2.0 cn e polimentos banner/admin (fatia 13)" | Sharding de 64 shards, Catálogo 2.0 com portões para a base CN, "Sair" do painel revogando a sessão no D1, slot w1-1 trocado e setas do Mega Banner no celular. Entram com a Fatia 14 os ~3.000 itens CN |
| 14 | Concluída; `npm run blog:daily` gera 2 posts por execução e o feed leva categoria do Google em todos os itens | commit "feat: gerador automatico blog seo diario, google_product_category e catalogo leve 10k (fatia 14)" | `catalog.json` só com a capa (1,43 MB, teto de 8 MB para uns 16 mil produtos) e galeria completa nos shards; mapeamento `google_product_category` com 358 categorias da taxonomia oficial; sitemapindex automático acima de 50.000 URLs; gerador de blog com as 10 chaves do Groq em rotação e validação estrita. A execução diária ainda não está agendada |
| 15 | Concluída; `npm run catalog:audit`, extensão de despacho em `extensions/mellimax-dispatch/` e razão social da SLU no rodapé, nas páginas institucionais e no JSON-LD | commit "feat: auditoria pre-merchant, extensao chrome de despacho e preparo fiscal SLU (fatia 15)" | Auditoria de 14/12: 3.112 produtos, 100 com alerta ALTO e 451 com MÉDIO, feed com 3.087 itens e todos com categoria. CNPJ e endereço fiscal seguem vazios até a JUCERJA deferir o protocolo `2026/01314636-7`. O preenchimento do AliExpress foi validado em réplica do formulário, não no site real |
| 16 | Concluída; dados fiscais oficiais no ar, catálogo com 4.759 ativos (1.483 BR + 3.276 China) e 18 departamentos | commit "feat: dados fiscais SLU, catalogo 4.7k e 18 departamentos (fatia 16)" | 1.629 SKUs reprovados fora, lote da China pelo CSV com SKU `CN-<item id>` e prazo por produto, `returnPolicyCategory` nova, grade 6×3 e faixa rolável no celular. Os 9 produtos do Mega Banner estavam reprovados e foram trocados. |

### Itens que dependem do dono

- [x] Domínios na Cloudflare: `mellimax.shop` e `www.mellimax.shop` no projeto Pages, e `melimax.shop` redirecionando 301 para o principal. Conferido em 04/12.
- [x] Deploy automático a cada commit (projeto Pages conectado ao GitHub, branch `main`). Conferido em 04/12.
- [x] `AUTH_SECRET` gravado nas variáveis do Cloudflare Pages em 04/12, com cópia guardada em arquivo local fora do repositório. Não trocar: invalida sessões e senhas.
- [x] Limite de CPU do hash de senha: medido na borda em 04/12, PBKDF2 com 100.000 iterações usa cerca de 18 a 21 ms de CPU e passa; um teste com 1 bilhão de iterações de laço também passou, então a conta não está no limite de 10 ms do plano Free. O runtime recusa mais de 100.000 iterações.
- [x] D1 remoto: o token ganhou a permissão "D1: Edit" e o banco `mellimax-shop-db` foi criado em 05/12 pela API, com o schema e os 3.363 produtos carregados. O binding `DB` está no projeto Pages (produção e preview) e o `database_id` está no `wrangler.toml`.
- [x] Confirmar os requisitos de manutenção de cada nível e o tempo de 12 segundos do fluxo de compartilhamento: aprovados pelo dono em 05/12, sem mudanças.
- [x] Pedidos feitos até as Fatias 9 e 10 ficam em "Aguardando pagamento", sem pagamento online; a página do pedido manda o cliente falar com o suporte. Decidido em 07/12: a loja segue recebendo pedidos e o dono confirma o Pix recebido no painel antes de despachar.
- [x] Preço no Pix: em parte dos produtos a página do produto mostrava 1 centavo a mais que o checkout. Decidido em 07/12: padronizado pelo `priceBreakdown` em toda a loja (`pixPrice()`); 1.021 produtos ativos baixaram 1 centavo na vitrine.
- [ ] Os endereços de preview usam o banco de produção. Se quiser um banco separado para testes, criar um segundo D1 e apontar o binding do preview para ele.
- [ ] Decidir o destino de "Mini Câmera Digital Infantil com Capa de Silicone": na fonte ela está em quarentena (`motivo_risco_politica_ml`: "Política ML / ANVISA / Fotos"), portanto continua inativa e fora do feed mesmo isenta da regra `FEED_EXCLUDE`.
- [ ] Escolher o provedor de e-mail transacional: sem ele não há recuperação de senha nem confirmação de e-mail no cadastro.
- [ ] Confirmar o texto jurídico de `/trocas`.
- [x] Cadastrar `ADMIN_SECRET_TOKEN` (32 caracteres ou mais, tipo Secret) nas variáveis do projeto Pages, em produção e preview, para liberar o `/painel-mx`. Feito em 07/12, com autorização do dono: chave de 64 caracteres gravada com `wrangler pages secret put`, sem tocar em `AUTH_SECRET` nem no binding `DB`, com cópia em `/home/netuno/.config/mellimax-shop/prod.env`.
- [x] Vídeo da mini caixa de som (semana 2, slide 2): decidido em 08/12 trocar o produto. O slot `w1-1` agora é o Suporte de Mesa Ajustável para Celular e Tablet (R$ 79,90), com vídeo do fornecedor em paisagem e sem logo; o clipe novo está no R2.
- [x] Sobreposição do título de duas linhas com as setas do Mega Banner no celular: corrigida em 08/12 com folga lateral para os textos.
- [x] "Sair" do painel passa a revogar a sessão no servidor (tabela `admin_sessions`), desde 08/12.
- [ ] Entrar de novo no painel depois do deploy de 08/12: as sessões abertas antes da revogação no servidor deixam de valer.
- [x] Arquivo da base China (Fatia 13): entregue pelo dono em 14/12 no formato CSV (`/home/netuno/melimax_china_3284.csv`, 3.284 produtos) e importado na Fatia 16, em 15/12, com 3.276 itens no ar. O JSON opcional `aliexpress_cn_catalog.json` continua lido se existir, mas não existe.
- [x] `catalog.json` preparado para 10 mil produtos: em 08/12 (Fatia 14) só a foto de capa ficou no catálogo e as fotos 2 a 4 foram para o shard de cada produto. O arquivo caiu de 2,07 MB para 1,43 MB (uns 470 bytes por produto) e o teto do import passou para 8 MB, o que comporta uns 16 mil produtos.
- [ ] Agendar a execução diária de `npm run blog:daily` (hoje roda só na mão) e decidir onde: precisa das chaves do Groq no ambiente da máquina que rodar.
- [ ] Enviar o feed novo ao Google Merchant Center e conferir se as categorias são aceitas sem aviso.
- [ ] Revisar os 2 posts de teste gerados em 08/12 (furadeira a bateria e estabilizador de bastão de selfie; os dois produtos saíram na limpeza de 15/12) e, se quiser, apagar ou editar em `public/data/posts.json` seguido de `npm run seo:generate`.
- [ ] Conferir no Google Search Console, depois da nova indexação, se sumiram os avisos de `brand`, `mpn`, `shippingDetails.deliveryTime.handlingTime` e `hasMerchantReturnPolicy`. Os avisos de `review` e `aggregateRating` continuam, porque a loja não tem avaliações próprias.
- [x] Credenciais das Fatias 9 e 10: cadastradas pelo dono no Cloudflare Pages (`CORA_PIX_KEY`, `INFINITEPAY_HANDLE`, `INFINITEPAY_API_KEY`, `NOWPAYMENTS_API_KEY` e `NOWPAYMENTS_IPN_SECRET`) e usadas desde 16/12.
- [ ] Conta do Google Merchant Center para enviar o feed.
- [ ] Fazer uma compra real de valor baixo em cada forma (Pix Direto, InfinitePay e cripto) e conferir o pedido no painel: os provedores hospedados não têm ambiente de teste e a validação de ponta a ponta foi feita com uma chamada real no preview e com provedor simulado no e2e.
- [ ] No app InfinitePay, conferir "Habilitar checkout integrado" e a faixa de parcelas sem repasse de taxa ("Parcelamento e taxas"): a loja promete só "até 12x", e o desconto de 5% no Pix é aplicado pelo checkout da InfinitePay.
- [ ] Confirmar a primeira confirmação manual de um Pix Direto no `/painel-mx` contra o extrato da conta Cora.
- [x] Localização da base de produtos China (Fatia 13): entregue em 14/12 (CSV de 3.284 linhas). As chaves do Groq já foram localizadas (10 chaves no arquivo de chaves do servidor, lidas pelo gerador sem passar pelo git).
- [x] Prompt da Fatia 15: recebido em 09/12 e executado em 14/12 com o escopo novo (auditoria pré-Merchant, extensão de despacho e preparo fiscal da SLU).
- [x] Tratar os 100 alertas ALTO da auditoria de 14/12: 75 saíram com a limpeza dos SKUs reprovados em 15/12 e 25 produtos do estoque Brasil seguem com alerta; o lote da China trouxe outros (ver item abaixo).
- [ ] Tratar os alertas ALTO da auditoria de 15/12 antes de ativar o Google Merchant Center (180 produtos): 110 com a mesma capa de outro produto e 52 títulos que oferecem várias quantidades pelo mesmo preço (por exemplo "168/120/72/…/12 pcs"), quase todos do lote da China, mais 9 com termo promocional no título. A auditoria é só leitura e nada foi removido por heurística, conforme pedido.
- [ ] Decidir sobre os 67 pares de produtos da China com o mesmo título (38 também com a mesma capa): o lote foi deduplicado só por `aliexpress_item_id`, como pedido. 81 anúncios com a mesma capa de outro produto (41 capas repetidas; em vários pares o preço de um é 3 vezes o do outro), 7 kits com quantidade diferente da variação do fornecedor, 7 títulos com mais de uma quantidade, 3 itens de cor aleatória e 3 com termo promocional no título. Os 451 com alerta MÉDIO são pauta de revisão, sobretudo os 398 kits sem a quantidade confirmada na descrição.
- [x] Decidir sobre a linha "Frete grátis com envio direto de armazém no Brasil" nas descrições do feed (em 4.740 dos 4.743 itens depois da Fatia 16): o frete já vai em `g:shipping` e texto promocional na descrição costuma gerar reprovação no Merchant Center.
- [x] Quando a JUCERJA deferir o protocolo `2026/01314636-7`: deferida; CNPJ, inscrição estadual e endereço fiscal oficiais preenchidos em `src/lib/company.js` na Fatia 16, em 15/12. A SLU foi protocolada em 09/12/2026.
- [ ] Revisar os 9 vídeos novos do Mega Banner na home: os 9 produtos do banner estavam na lista de reprovados e foram trocados por produtos do estoque Brasil com vídeo do fornecedor (clipes regerados em 15/12 e conferidos quadro a quadro, sem legenda em chinês, sem caixa e sem logo de terceiros). Para trocar algum, `npm run hero:videos -- --only=<slot>`, como no README.
- [ ] Revisar os 5 posts do blog que citavam 13 produtos reprovados: em 15/12 as referências foram trocadas por produtos do catálogo limpo (os 3 posts que ficariam vazios ganharam produtos parecidos), mas o texto dos artigos ainda fala dos produtos antigos.
- [ ] Instalar a extensão em `chrome://extensions` ("Carregar sem compactação" na pasta `extensions/mellimax-dispatch`) e fazer a primeira compra real conferindo campo a campo o que ela preencheu.

### Decisões do dono em 04/12 (implementadas na revisão da Fatia 7)

1. Compartilhamento validado é a conclusão do nosso próprio fluxo, sem integrar com a rede social: o clique final é nosso, um tempo mínimo depois dele separa quem concluiu de quem fingiu, e não vemos a publicação nem o alcance na rede.
2. Cupons não acumulam entre si. São individuais e intransferíveis.
3. Nível não é perpétuo: cada nível vale 12 meses a partir do dia em que foi alcançado, com o desconto em tudo nesse período. Para manter, há uma manutenção mais fácil que o caminho para alcançar.
4. Anti-fraude: nenhum benefício além do definido (20% é 20%); nada circula ou vira permanente; os fluxos completos de compartilhamento ficam registrados.
5. Para 05/12: novo token com permissão "D1: Edit" (o atual será revogado), criar o banco remoto e iniciar a Fatia 8.

### Decisões do dono em 05/12

1. Tabela de manutenção do Genius (Nível 1: 1 compra ou 1 compartilhamento; Nível 2: 1 compra com 1 compartilhamento ou 1 indicado; VIP: 2 compras com 1 compartilhamento ou 2 indicados) e tempo de 12 segundos do fluxo: aprovados como estavam.
2. Token da Cloudflare com permissão de D1 incluída; banco remoto criado e ativado na Fatia 8.
3. Carrinho em gaveta lateral, sem página de carrinho; endpoint `POST /api/orders`; tela do pedido em `/pedido/:id`, pronta para receber os gateways das Fatias 9 e 10.

### Decisões do dono em 07/12

1. As Fatias 9 e 10 (Mercado Pago e NOWPayments) ficam para depois que o CNPJ PJ sair; a Fatia 11 (painel) foi antecipada. (Superado em 16/12: o gateway do plano original foi descartado e as Fatias 9 e 10 saíram com Cora PJ, InfinitePay e NOWPayments.)
2. A loja continua recebendo pedidos enquanto o pagamento online não existe. O dono confere o Pix recebido fora da loja e confirma no painel antes de despachar.
3. Preço no Pix padronizado pelo `priceBreakdown` em toda a loja; a vitrine foi alinhada para baixo.
4. Painel em rota oculta `/painel-mx`, login por `ADMIN_SECRET_TOKEN`, checklist obrigatório de 4 itens.
5. Autorizado gerar a `ADMIN_SECRET_TOKEN` (40 caracteres ou mais) e gravá-la como Secret em produção e preview, sem sobrescrever `AUTH_SECRET` nem o binding `DB`, guardando cópia local fora do git.
6. Quarentena imediata do SKU `AE-0657-1005012056195540` (leitor de Blu-ray externo) e de qualquer duplicado: fora do catálogo, da vitrine, do feed e do sitemap, e inativo no D1 remoto, sem apagar pedidos.
7. JSON-LD com `handlingTime` de 0 a 1 dia, devolução de 7 dias (art. 49 do CDC, FreeReturn, Brasil), `brand` "MeLLi Max Shop" e `mpn`; nenhum `review` ou `aggregateRating` inventado. `robots.txt` bloqueando `/minha-conta`, `/checkout`, `/pedido/` e `/painel-mx`.
8. R2 habilitado na conta pelo dono depois do erro 10042; bucket, binding `MEDIA` e vídeos do Mega Banner próprios, sem hotlink do AliExpress.

### Decisões do dono em 08/12 (implementadas na Fatia 13)

1. Trocar o produto do slot `w1-1` (mini caixa de som com caixas do AliExpress no vídeo) por outro ativo com vídeo limpo e reenviar esse slot ao R2.
2. Corrigir a sobreposição do título de duas linhas com as setas do Mega Banner no celular.
3. Revogar a sessão do painel no D1 ao clicar em "Sair".
4. Preparar a loja para até 10.000 produtos, incluindo a futura base China (Selo Vermelho, prazo de 12 a 22 dias úteis, "Tributos inclusos"): 64 shards estáticos no lugar dos JSONs individuais, com o build bem abaixo de 200 arquivos, e o Catálogo 2.0 no import, com custo decomposto e portões para itens CN (pedidos >= 500, nota >= 4,7, custo landed até R$ 350, preço de 3× com piso de R$ 79,90, quarentena e deduplicação), mantendo intactos os 3.112 produtos atuais.
5. Escolhas do executor dentro dessas decisões: shards repartidos pelo hash do slug (estável mesmo se a ordem da base mudar); item CN recusado por um portão não entra no catálogo, só é contado no log do import; abaixo de 360 px de largura o banner passa a 4:3 para o texto caber; no celular o preço e o preço antigo ficam na primeira linha e "no Pix ou Cripto (5% OFF)" na segunda.

### Decisões do dono em 08/12 (implementadas na Fatia 14)

1. Manter o Suporte de Mesa Ajustável para Celular e Tablet no slot `w1-1` (vídeo limpo em paisagem, aprovado).
2. Deixar o `catalog.json` preparado para 10.000 produtos ou mais: só a foto de capa no catálogo e as fotos extras da galeria nos 64 shards de detalhes, sem quebrar as miniaturas da página do produto e sem pulo de layout.
3. Gerador de blog diário (2 posts por execução) com as 10 chaves gratuitas do Groq em rotação, lidas do ambiente ou do arquivo de chaves do servidor e nunca gravadas no git, com o modelo `openai/gpt-oss-120b` (`max_tokens` 1600, `reasoning_effort` "low"), limpeza de caracteres, JSON estrito, sem slug duplicado, `--dry-run` e `--count=2` por padrão.
4. `<g:google_product_category>` no `merchant-feed.xml` pela taxonomia oficial do Google Shopping e `sitemap-index.xml` automático acima de 50.000 URLs.
5. Escolhas do executor dentro dessas decisões: um campo numérico `image_count` (quantas fotos o produto tem) para a página reservar o lugar das miniaturas antes de o shard chegar, porque sem isso o botão de comprar pulava no celular; destaques em 2 a 5 frases, e só entram os que têm base no título e nos fatos do produto; cada tag precisa devolver produto na busca da loja; um produto por departamento por execução; ordem dos produtos por vídeo, estoque no Brasil, quantidade de fatos e preço (o custo não é publicado, então a margem vem do preço); arquivos `sitemap-1.xml`, `sitemap-2.xml` e assim por diante, com o `sitemap.xml` como índice; o comando se chama `blog:daily` e não faz commit nem push.

### Decisões do dono em 09/12 (implementadas na Fatia 15)

1. Auditar o catálogo antes de ativar o Google Merchant Center, em modo somente leitura, com alertas ALTO e MÉDIO para suspeita de divergência de capa, variação ou quantidade, conformidade com o Merchant Center e saúde do feed; nada é removido nem posto em quarentena automaticamente.
2. Extensão Chrome de despacho 1-clique (Manifest V3, sem build) ligada ao `/painel-mx`, com permissões mínimas (`storage`, `activeTab`, `clipboardWrite`) e só três hosts. Regra crítica: ela nunca clica em "Pagar", "Confirmar pedido" nem finaliza a compra, e nunca expõe a `ADMIN_SECRET_TOKEN`.
3. Dados da SLU centralizados em `src/lib/company.js`: razão social "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA" publicada desde já; CNPJ e endereço fiscal vazios até a emissão oficial pela JUCERJA (nunca inventar), com as linhas aparecendo sozinhas quando forem preenchidos.
4. Escolhas do executor dentro dessas decisões: a gravidade segue a certeza do problema (contradição e risco de reprovação em ALTO; falta de confirmação e polimento em MÉDIO); a capa repetida sobe na lista conforme a diferença de preço; o JSON opcional do `--out` só pode ser gravado fora do repositório; o painel expõe o pedido em `data-dispatch-*` e mostra o botão "Enviar para Extensão" só quando a extensão se anuncia; a data de nascimento não vai para a extensão, porque o AliExpress não pede; os dados guardados na extensão expiram em 12 horas e saem com "Limpar pedido"; a suíte e2e carrega a extensão de verdade no Chrome; `STORE` passou a ler marca e e-mail de `company.js`; `supportWhatsapp` ficou vazio porque a loja não tem WhatsApp de atendimento cadastrado.

### Decisões do dono em 14/12 (implementadas na Fatia 16)

1. Manter as menções a "frete grátis" nas descrições da loja e do feed; o frete continua também em `g:shipping`.
2. A limpeza do estoque Brasil segue só a lista de 1.629 SKUs reprovados (loja com aprovação abaixo de 94%, nota abaixo de 4,8, sem lastro ou política); nada sai por heurística da auditoria e nenhuma imagem é alterada.
3. O lote da China entra pelo CSV de 3.284 produtos (nota 4,8 ou mais), deduplicado por `aliexpress_item_id` e com SKU `CN-<item id>`; custo e margem nunca vão para o frontend.
4. 18 departamentos: os 12 atuais preservados e 6 novos na terceira linha; no celular, faixa horizontal compacta em vez de 9 linhas empilhadas.
5. Dados fiscais oficiais da SLU publicados depois do deferimento da JUCERJA.
6. `hasMerchantReturnPolicy` passa a usar `MerchantReturnFiniteReturnWindow`, o valor que o Search Console aceita.

### Decisões do dono em 16/12 (implementadas nas Fatias 9 e 10)

1. Zero Mercado Pago e zero Mercado Livre em toda a loja; marca pública sempre "MeLLi Max Shop" e razão social só nos blocos legais.
2. Preço da China recalculado a 3× sobre o custo fechado, com piso de R$ 79,90 e final `,90`; os 1.483 produtos do estoque Brasil ficam intocados.
3. Checkout real com Cora PJ (Pix Direto por BR Code EMV, confirmação em 1 clique no painel), InfinitePay (cartão em até 12x e Pix com 5% OFF) e NOWPayments (invoice e IPN com HMAC-SHA512).
4. "Frete grátis" continua nas descrições e no feed, e nenhum produto sai por heurística de auditoria; `/painel-mx` continua stealth.
5. WhatsApp (21) 98627-1011 e redes sociais `/mellimax.shop` no Instagram, Facebook e TikTok.

### Registro de execução

- **04/12/2026 — Plano gravado:** commit "docs: plano completo dos sprints restantes (fatias 6 a 15)".
- **04/12/2026 — Fatia 6** (commit "feat: d1 auth clientes, minha conta e ajustes 5b (fatia 6)"):
  - Ajustes 5B: `seo:generate` encadeado no `catalog:import`; "Utilidades Domésticas" e "Utilidades e Acessórios" (718 itens) e "Antiguidades e Coleções" (6) foram para Casa & Cozinha, que agora tem 1.104 itens; Ferramentas & Utilidades ficou com 257 (Ferramentas, Construção, Indústria e Comércio e Agro revisados e mantidos). O catálogo reimportado ficou idêntico ao publicado: 3.114 ativos, 3.089 no feed, 3.122 URLs.
  - Banco: `users` ganhou `phone`, `birth_date`, `address_json` e `token_version`; nova tabela `auth_attempts` (limite de tentativas). Seed validado no D1 local: 3.363 inserts, 3.114 ativos.
  - API em `functions/api/auth/`: `register`, `login`, `me`, `logout`, `profile` (PUT/PATCH), `config`, `google/` e `google/callback`. Sessão em cookie HttpOnly (`mm_session`, 30 dias) com JWT HMAC-SHA256; senha com PBKDF2-SHA256 + segredo; CPF validado; limite de 10 falhas de login por IP em 15 minutos e 10 cadastros por IP por hora; rotas que alteram dados rejeitam origem diferente. Anônimo não consulta o banco (`/api/auth/me` sem cookie responde 401 sem tocar no D1; páginas públicas fazem zero chamadas `/api`).
  - Frontend: `/minha-conta` em bloco próprio carregado sob demanda (15 KB), com Entrar / Criar conta, botão do Google só quando configurado, abas "Meus dados e endereço", "Cupons Genius" (em breve, Fatia 7) e "Meus pedidos" (em breve, Fatia 10); CEP preenchido pelo ViaCEP; header com link "Área do Cliente" / primeiro nome, inclusive no celular; página com `noindex`.
  - Testes: 21 testes de API no Node (`npm test`, com D1 simulado) e 69 checagens no Chrome headless (`npm run test:e2e`), todos verdes. O harness antigo em `/tmp/opencode` foi perdido com a limpeza do `/tmp`; o novo mora em `tests/e2e/` e cobre só uma parte das 84 checagens da Fatia 5B (não refeitos: tempo dos slides do banner, botão de som, swipe da galeria e laço sazonal).
  - Não testado de verdade: login Google (só com respostas simuladas do Google) e os limites de CPU do Cloudflare.
- **04/12/2026 — Fatia 7** (commits "feat: programa genius, rastreio ref e cupons por cpf (fatia 7)" e "feat: genius com validade de 12 meses, manutencao de nivel e fluxo temporizado (fatia 7)"):
  - Indicação: `?ref=CÓDIGO` fica guardado no navegador por 30 dias (o link mais recente vale) e sai da barra de endereço. A chegada pelo link dispara um único `POST /api/genius/track-click` por sessão de aba. O cadastro (e-mail ou Google) registra quem indicou.
  - Regras: Nível 1 (10% OFF) com 1 compra aprovada ou 3 compartilhamentos validados; Nível 2 (15% OFF) com 2 compras aprovadas e 3 compartilhamentos, ou 1 indicação convertida; VIP (20% OFF) com 5 compras aprovadas e 3 compartilhamentos, ou 3 indicações convertidas. Cada nível vale 12 meses a partir do dia em que foi alcançado, com desconto em todas as compras do período. Para manter por mais 12 meses só conta o que foi feito depois de alcançar o nível: Nível 1, 1 compra ou 1 compartilhamento; Nível 2, 1 compra com 1 compartilhamento, ou 1 indicação convertida; VIP, 2 compras com 1 compartilhamento, ou 2 indicações convertidas. Sem manutenção, nível e cupom expiram juntos.
  - Compartilhamento validado: o clique final (que abre a rede) inicia o fluxo, e a conclusão só é aceita 12 segundos depois e até 24 horas depois. Se o cliente fechar o diálogo, a validação acontece em segundo plano quando ele volta ao site. Cada rede conta uma vez por produto, um novo fluxo só começa depois da espera do anterior e há teto de 30 fluxos por conta a cada 24 horas.
  - Cupom: um ativo por conta, vinculado à conta e ao CPF, com o percentual e a validade do nível. Não acumula com outro cupom e soma com os 5% do Pix/Cripto (`priceBreakdown`, em centavos). `validate-coupon` não gasta; cada pedido pago registra um uso (`burnCoupon`).
  - Banco: `users` ganhou `referred_by_user_id`, `referral_clicks`, `genius_since` e `genius_granted_at`; `orders` ganhou `coupon_code` e `paid_at`; `coupons_genius` ganhou `used_at` e um índice que garante um só cupom ativo por conta; `shares` guarda as redes e a quantidade validada por produto; novas tabelas `referral_clicks`, `share_flows` (cada início e conclusão de compartilhamento) e `coupon_events` (emissão, renovação, substituição, validação, uso e expiração). Bancos criados na Fatia 6 recebem `db/migrations/0002_genius.sql` e `0003_genius_cycles.sql`.
  - Site: o botão "Compartilhar e ganhe desconto Genius" abre um login rápido para quem não tem conta e, depois de entrar, um diálogo com WhatsApp, Facebook, X, Telegram, copiar link e o menu do aparelho, com contagem durante a espera. A aba "Cupons Genius" da `/minha-conta` mostra nível, validade, cupom, metas de manutenção e de progresso, link de indicação, cliques, cadastros, indicações convertidas e os produtos compartilhados. FAQ atualizado. `_routes.json` faz só `/api/*` passar pelas Functions.
  - Testes: 37 testes de API e regras no Node e 118 checagens no Chrome headless, todos verdes. Corrigido um erro da Fatia 6: o gerador de código de indicação podia incluir a letra "l", que o validador recusava.
  - A confirmar pelo dono: os requisitos de manutenção de cada nível e o tempo de 12 segundos do fluxo (dentro da faixa de 10 a 15 segundos sugerida por ele). Aprovados em 05/12, sem mudanças.
- **05/12/2026 — D1 remoto e Fatia 8** (commit "feat: d1 remoto ativo, carrinho, checkout completo e meus pedidos (fatia 8)"):
  - Banco: `mellimax-shop-db` criado pela API na região ENAM (leste da América do Norte, a mais próxima do Brasil entre as disponíveis), com o schema e os 3.363 produtos (3.114 ativos), conferidos item a item contra o `catalog.json`. Binding `DB` no projeto Pages, em produção e preview, e `database_id` no `wrangler.toml`. O seed deixou de ser gerado com `BEGIN TRANSACTION`, que o D1 remoto recusa.
  - Incidente corrigido: ao gravar o binding pela API, a lista de variáveis foi reenviada sem o valor do `AUTH_SECRET` e o segredo foi zerado no projeto. Foi restaurado do backup local antes de qualquer envio para a `main`; a produção não chegou a subir sem o segredo. Um preview chegou a responder 500 no login por alguns minutos.
  - Validação: em um preview com o banco remoto, cadastro respondeu 201, `/api/auth/me` e `/api/genius/summary` 200, e o usuário de teste foi apagado. A conferência em `https://mellimax.shop` foi feita depois do deploy.
  - Carrinho: `src/lib/useCart.jsx` (estado global) e `src/lib/cart.js` (regras). Fica no `localStorage` (`mm_cart`) com um retrato de cada produto, até 20 produtos e 10 unidades por produto, e não faz chamada `/api` para visitante anônimo. O contador do ícone do `Header` é real e abre a gaveta lateral `CartDrawer` (carregada sob demanda). Na página do produto, "Comprar agora" adiciona e vai para `/checkout`; "Adicionar ao carrinho" adiciona e abre a gaveta.
  - Checkout `/checkout`: anônimo vê o resumo e o login; logado, preenche quem recebe (nome, CPF validado, data de nascimento obrigatória, telefone), endereço (CEP com ViaCEP, rua, número, complemento, bairro, cidade, UF), cupom Genius e pagamento (Pix com 5% OFF como padrão, Cripto com 5% OFF, Cartão em até 12x sem juros). Campos pré-preenchidos com os dados da conta; totais recalculados por `priceBreakdown()` a cada troca; prazo consolidado de 4 a 8 dias úteis (12 a 22 se houver produto da China).
  - Cupom no checkout: se a conta tem cupom ativo, ele é aplicado sozinho; um cupom digitado é conferido em `validate-coupon` com o CPF do formulário.
  - API em `functions/api/orders/`: `POST /api/orders` recalcula tudo a partir da tabela `products`, recusa produto indisponível (409 com a lista) e preço diferente do que o cliente viu (`expectedSubtotal`, 409 com os valores atuais), valida entrega e cupom sem queimar, grava `orders` com `status = 'pending'` e `order_items` (sku, título, quantidade, preço unitário, link do fornecedor) e devolve `{ orderId, subtotal, couponDiscount, paymentDiscount, total, paymentMethod }`. `GET /api/orders` e `GET /api/orders/:id` mostram só os pedidos do dono. Cupom exige o CPF da conta no pedido; complemento em branco vira "Sem complemento"; limite de 20 pedidos por conta a cada hora.
  - Site: `/pedido/:id` mostra o resumo do pedido (status, produtos, entrega, totais, forma de pagamento) e avisa que o pagamento online ainda não está disponível; é onde os gateways das Fatias 9 e 10 entram. A aba "Meus pedidos" da `/minha-conta` lista os pedidos com miniaturas, status, forma e total.
  - Diferenças do escopo original desta fatia: gaveta lateral em vez de página `/carrinho`, `POST /api/orders` em vez de `/api/orders/create`, tela do pedido em `/pedido/:id`, e sem botões de compra nos cards da vitrine.
  - Testes: 56 testes no Node (48 de API e regras, 8 do carrinho) e 181 checagens no Chrome headless (28 públicas, 41 de conta, 49 de Genius, 63 de carrinho e checkout, com celular), todos verdes. `E2E_ONLY=cart.mjs` roda uma suíte só.
  - Não testado de verdade: o pagamento, que só existe nas Fatias 9 e 10.
- **07/12/2026 — Fatia 11 e ajustes de vitrine** (commit "feat: painel admin protegido, despacho deterministico e ajustes vitrine (fatia 11)"):
  - Ordem trocada pelo dono: as Fatias 9 e 10 (Mercado Pago e NOWPayments) ficam para depois que o CNPJ PJ sair, e a Fatia 11 foi antecipada.
  - Vitrine: a tarja verde passou de "Envio Brasil • 4–8 dias úteis" para "Entrega em todo Brasil de 4 a 8 dias úteis" nos cards, na página do produto, no checkout e em `/envios`; a tarja vermelha ficou "Importação • Entrega em 12 a 22 dias úteis". No celular a tarja tem sempre duas linhas e a mesma altura em todos os cards.
  - Pix: o preço passou a sair de uma função só, `pixPrice()` em `src/lib/geniusRules.js`, igual ao total do `priceBreakdown` no Pix sem cupom. Ela é usada nos cards, na página do produto, nas sugestões de busca, no banner, na gaveta do carrinho (que ganhou a linha do total no Pix) e no checkout, e passou a gerar o `pix_price_brl` do catálogo. 1.021 dos 3.114 produtos ativos estavam 1 centavo acima na vitrine e baixaram; o checkout não mudou.
  - Banco: `orders` ganhou `carrier` e `shipped_at` (`db/migrations/0004_despacho.sql`); `db/migrations/0005_pix_arredondamento.sql` regravou o `pix_price_brl` de 1.127 produtos no D1 remoto. Depois das duas, o schema remoto ficou igual ao `db/schema.sql` nas 12 tabelas.
  - Painel em `/painel-mx` (`src/pages/Admin.jsx`, 25 KB carregados só nessa rota), fora do Header e do Footer da loja, sem link em página pública ou no sitemap, com `meta robots noindex, nofollow`, cabeçalho `X-Robots-Tag` pela Function `functions/painel-mx.js` e `Disallow: /painel-mx` no `robots.txt`. O caminho aparece no repositório público e no `robots.txt`: a proteção vem da chave, não do nome da rota.
  - Acesso: login com `ADMIN_SECRET_TOKEN` (32 caracteres ou mais) devolve o cookie `mx_admin` (HttpOnly, Secure, SameSite=Strict, caminho `/api/admin`, 8 horas), assinado pelo `AUTH_SECRET` com chave própria; a sessão de cliente não abre o painel e a do painel não abre as rotas de cliente. Scripts usam `Authorization: Bearer`. `functions/api/admin/_middleware.js` cobre todas as rotas, menos login e logout; login aceita 5 falhas por IP em 15 minutos e Bearer errado, 30. Sem `ADMIN_SECRET_TOKEN` configurada, tudo responde 503 "Painel indisponível no momento." e a página mostra um aviso; é assim que está em produção até o dono cadastrar a variável.
  - Endpoints em `functions/api/admin/`: `login`, `logout`, `kpis` (faturamento do dia e do mês no horário de Brasília, ticket médio do mês, pedidos por status, chamados abertos), `orders` (filtro por status e busca por número, nome, CPF ou e-mail; "Para enviar" vai do pedido pago mais antigo ao mais novo), `orders/:id/ship` (grava rastreio em maiúsculas, transportadora e `shipped_at`; só aceita pedido pago), `tickets` e `tickets/:id/reply`.
  - Acréscimos além do pedido, por necessidade: enquanto os gateways não existem, nenhum pedido viraria `paid` e o despacho nunca seria liberado. Entraram `orders/:id/pay` ("Confirmar pagamento recebido", para o Pix combinado fora da loja) e `orders/:id/cancel` (só para pedido aguardando pagamento). O `pay` usa `confirmOrderPaid()` em `functions/api/_lib/orders.js`, que muda o status uma única vez, grava `paid_at`, registra o uso do cupom e promove o Genius do cliente e de quem indicou; é a mesma função que os webhooks das Fatias 9 e 10 devem chamar.
  - Card de despacho: foto, SKU, quantidade exata, origem e "Abrir Fornecedor no AliExpress"; nove blocos "Copiar" (Nome Completo, CPF, Data de Nascimento, Telefone, CEP, Endereço + Número, Complemento, Bairro, Cidade/UF), com CPF, telefone e CEP só em números e nascimento em dd/mm/aaaa; checklist obrigatório (1. Carrinho AliExpress vazio, 2. Origem BR/CN conferida, 3. Endereço/Complemento/CPF batendo 100%, 4. Pix pago) e campos de rastreio e transportadora. "Salvar envio" só libera com as quatro marcas e os dois campos. Confirmar pagamento e cancelar pedem dois cliques. Depois do envio, o cliente vê transportadora e rastreio em "Meus pedidos" e em `/pedido/:id`.
  - Chamados: o painel lista os abertos primeiro, responde mantendo aberto ou encerra (com ou sem resposta). A abertura de chamado pelo cliente continua na Fatia 10, por isso a fila começa vazia.
  - Corrigido junto: um cookie de sessão com caractere inválido dava 500 em vez de 401; a leitura da sessão passou a ignorar tokens malformados.
  - Testes: 71 testes no Node (10 do painel, 5 de Pix e do card de despacho, 56 anteriores) e 277 checagens no Chrome headless (28 públicas, 41 de conta, 49 de Genius, 63 de carrinho e checkout, 34 de tarja e Pix, 54 do painel, 8 do painel sem chave), em desktop e celular, todos verdes.
  - Limitações: não há edição de rastreio depois de salvo, nem cancelamento nem reembolso de pedido já pago pelo painel, e o cliente não é avisado por e-mail do envio (continua sem provedor de e-mail).
- **07/12/2026 — Painel ativo, quarentena do leitor de Blu-ray, SEO e Fatia 12** (commit "feat: r2 media, videos proprios mega banner, seo e quarentena bluray (fatia 12)"):
  - Cloudflare: `ADMIN_SECRET_TOKEN` (64 caracteres) gravada com `wrangler pages secret put` em produção e preview; bucket R2 `mellimax-shop-media` criado por script depois que o dono habilitou o R2; binding `MEDIA` no `wrangler.toml` e gravado no projeto Pages. A leitura da API depois de cada alteração mostrou `AUTH_SECRET`, `ADMIN_SECRET_TOKEN`, `DB` e `MEDIA` presentes nos dois ambientes, e a sessão de controle aberta antes da mudança continuou válida depois do deploy.
  - Quarentena: `import_catalog.mjs` ganhou a regra por SKU, item e título (leitor, gravador, reprodutor, unidade, drive, writer, burner ou player com "Blu-ray"). O catálogo passou de 3.114 para 3.112 ativos, o feed para 3.087 itens e o sitemap para 3.120 URLs; no D1 remoto os ids 653 e 3222 ficaram com `active = 0` e `merchant_eligible = 0`.
  - Mídia: `functions/media/[[path]].js` com `206 Partial Content`, cache imutável e cache de borda; `scripts/prepare_hero_videos.mjs` (`npm run hero:videos`) baixa, corta até 20 s, codifica em 720p e envia ao R2; `heroCampaign.js` aponta para `/media/hero/...` com a versão de `src/lib/heroVideos.js`.
  - SEO: JSON-LD em `src/lib/structuredData.js` com `brand`, `mpn`, `handlingTime` e `hasMerchantReturnPolicy`; o `robots.txt` passou a sair do `generate_seo.mjs` com as cinco regras (antes o gerador escrevia `Disallow: /admin` e sobrescrevia o arquivo a cada `catalog:import`).
  - Testes: 89 no Node (18 novos: 10 de mídia, 8 de catálogo, JSON-LD e Mega Banner) e 321 checagens no Chrome headless (44 novas na suíte `midia`, em desktop e celular).
- **08/12/2026 — Polimentos da Fatia 12, sharding de 64 shards e Catálogo 2.0 (Fatia 13)** (commit "feat: sharding 64 shards, catalogo 2.0 cn e polimentos banner/admin (fatia 13)"):
  - Sharding: os 3.112 JSONs de `public/data/produtos/` viraram 64 shards em `public/data/details/`, repartidos pelo hash do slug (`src/lib/shards.js`, FNV-1a com mistura final). O build passou de 3.142 para 94 arquivos estáticos. `src/lib/detailsStore.js` guarda os shards em memória: um download por shard, reaproveitado entre produtos do mesmo shard e na navegação sem recarregar a página. Conferido item a item: `catalog.json`, `categories.json`, `sitemap.xml`, `merchant-feed.xml` e as 3.112 descrições ficaram idênticos aos de antes.
  - Catálogo 2.0: `import_catalog.mjs` lê o arquivo opcional `aliexpress_cn_catalog.json` (`CATALOG_CN_FILES` para outro nome), com custo decomposto e portões em `CN_RULES`: `orders_count >= 500`, `product_rating >= 4,7`, custo landed de até R$ 350,00, preço de 3× com piso de R$ 79,90, quarentena e deduplicação por `item_id` e título normalizado. Item recusado não entra e é contado no log. A base atual não mudou: `import_tax_brl = 0` e `total_landed_cost_brl = cost_brl` nos 3.363 itens. Custo, nota e pedidos nunca vão para `catalog.json` nem para os shards.
  - Banco: `db/migrations/0006_catalogo_2.sql` (nove colunas em `products` e preenchimento com `cost_brl`) e `db/migrations/0007_admin_sessions.sql`, aplicadas no D1 local e no remoto antes do deploy, com um export de segurança guardado fora do repositório. Schema e dados remotos conferidos depois: 3.363 produtos no padrão da base atual e a tabela `admin_sessions` vazia.
  - Painel: cada login grava uma linha em `admin_sessions` e o cookie leva o identificador `jti`; o middleware só aceita cookie com linha ativa e não revogada; `POST /logout` grava `revoked_at`. Sessões abertas antes do deploy deixam de valer, então é preciso entrar no painel de novo. `Authorization: Bearer` não é sessão e não muda.
  - Mega Banner: os textos têm folga lateral de 60 px (64 px a partir de 640 px) das setas, que passaram a ter 40×40 px; no celular o preço e o preço antigo ficam na primeira linha e "no Pix ou Cripto (5% OFF)" na segunda; abaixo de 360 px o banner passa a 4:3. Medido de 320 a 1366 px sem sobreposição entre texto, setas, botão de som e indicadores.
  - Slot `w1-1`: a mini caixa de som (caixas com o logo do AliExpress no vídeo) saiu do banner; entrou o Suporte de Mesa Ajustável para Celular e Tablet (R$ 79,90), com vídeo do fornecedor em paisagem e sem logo, escolhido depois de revisar 46 vídeos de 234 candidatos. Clipe de 20 s, 720p, 2,00 MB, no R2 e conferido por hash; a versão dos vídeos passou a `5482975f`.
  - Testes: 107 no Node (18 novos: 6 de shards, 6 do Catálogo 2.0, 5 da revogação de sessão e 1 do slot do banner) e 329 checagens no Chrome headless (8 novas: descrição por shard na página do produto, geometria do banner em desktop e celular, sair revogando o cookie em desktop e celular), em uma rodada só, todos verdes.
  - Limitações: nenhum item CN entrou, porque o arquivo da base ainda não foi entregue; `catalog.json` segue em 2,07 MB e o import recusa a partir de 4 MB (uns 6.200 produtos); `npm run hero:videos --only=<slot>` sem o `--` repassa a opção para o npm e o script reenvia os nove clipes (aconteceu nesta sessão, sem alterar os outros oito).
- **08/12/2026 — Blog SEO diário, `google_product_category` e catálogo leve para 10 mil produtos (Fatia 14)** (commit "feat: gerador automatico blog seo diario, google_product_category e catalogo leve 10k (fatia 14)"):
  - Catálogo leve: `catalog.json` passou a carregar só a foto de capa em `images`, mais um número `image_count` com o total de fotos; a galeria completa (até 4 fotos) foi para o shard de cada produto, em `images`. O arquivo caiu de 2,12 MB para 1,43 MB (de 682 para 470 bytes por produto) e o teto do import passou de 4 MB para 8 MB (uns 16 mil produtos). Conferido item a item: os outros campos do catálogo e as 3.112 galerias ficaram iguais aos de antes; o banco continua com todas as fotos.
  - Página do produto: a capa aparece logo e as fotos extras entram com o shard; o lugar das miniaturas já é reservado pelo `image_count`, então o botão "Comprar agora" não pula. As miniaturas passaram a ter 48 px no celular (80 px a partir de 640 px), para as cinco caberem em um celular de 320 px. Trocar de produto reinicia a galeria na capa. O JSON-LD lista as fotos do shard quando ele chega.
  - Google Merchant: todos os 3.087 itens do feed levam `<g:google_product_category>` com o número da taxonomia oficial em português (versão 2021-09-21). O mapeamento em `src/lib/googleCategory.js` olha primeiro o título do produto (500 regras), depois a categoria da loja e depois a raiz; usa 358 categorias do Google e nenhum item ficou sem categoria. `tests/fixtures/google-product-category.json` guarda o nome de cada id usado, para o teste quebrar se algum id não existir.
  - Sitemap: até 50.000 URLs continua um `urlset` único; acima disso o gerador cria `sitemap-1.xml`, `sitemap-2.xml` e assim por diante e transforma o `sitemap.xml` em `sitemapindex`. Cobrado por teste com 100.013 URLs.
  - Blog diário: `scripts/generate_daily_posts.mjs` (Node puro) escolhe produtos ativos ainda não citados no blog, chama o modelo `openai/gpt-oss-120b` do Groq (`max_tokens` 1600, `reasoning_effort` "low") rodando pelas 10 chaves, com troca de chave em 429, 5xx e erro de rede, e só grava o artigo se passar na validação (JSON estrito, tamanhos, 3 ou 4 parágrafos, destaques com base no título e nos fatos, números conferidos, sem promessa proibida, sem preço nem prazo, tags que retornam produto na busca, slugs reais). O post leva `highlights` e `tags`, que a página do post passa a mostrar. Execução real de 08/12: 2 posts em 5 requisições (uns 9.700 tokens), depois de 1 produto pulado por tags que não retornavam produto na busca; as rodadas de ensaio custaram de 2 a 5 requisições por par de posts.
  - Testes: 129 no Node (22 novos: 8 de SEO, feed e sitemap, 11 do gerador de blog e 3 do catálogo leve) e 361 checagens no Chrome headless (32 novas na suíte `blog`: feed com categoria, sitemap, os posts novos no blog e na página do post, galeria completa pelo shard e sem pulo de layout com 700 ms de latência simulada, em desktop e celular), em uma rodada só, todos verdes.
  - Limitações: a execução diária ainda não está agendada; a maioria das descrições do catálogo é genérica, então os artigos partem do título do produto e de conhecimento geral sobre o tipo de produto; os 2 posts desta sessão são de teste e ficam publicados até o dono revisar.
- **14/12/2026 — Auditoria pré-Merchant, extensão de despacho e preparo fiscal da SLU (Fatia 15)** (commit "feat: auditoria pre-merchant, extensao chrome de despacho e preparo fiscal SLU (fatia 15)"):
  - Auditoria: `scripts/audit_catalog.mjs` e `npm run catalog:audit` (Node puro, só leitura). Lê `catalog.json`, os 64 shards e o `merchant-feed.xml`, cruza o título de cada kit com a quantidade e com a variação do fornecedor anotada na descrição ("Variação/Modelo"), agrupa capas repetidas e confere o feed. Resultado de 14/12: 3.112 produtos analisados; 100 com alerta ALTO (101 alertas) e 451 com MÉDIO (461 alertas). ALTO: 79 capas repetidas em produtos diferentes (41 capas; em pares como câmera de ré de R$ 113,12 e R$ 413,45 com a mesma foto), 7 kits com quantidade diferente da variação do fornecedor, 7 títulos com mais de uma quantidade, 3 de cor aleatória, 2 kits com a mesma capa e quantidade diferente e 3 termos promocionais no título. MÉDIO: 398 kits sem a quantidade confirmada na descrição, 25 produtos ativos fora do feed pela blindagem do import, 18 faixas de medida, 10 títulos com mais de 150 caracteres e 10 outros. Feed: 3.087 itens, todos com `google_product_category`, nenhum elegível de fora e nenhum preço errado; 3.068 descrições trazem "frete grátis". `--out` grava o relatório completo só fora do repositório.
  - Extensão: `extensions/mellimax-dispatch/` (Manifest V3: `storage`, `activeTab`, `clipboardWrite`; hosts `mellimax.shop`, `*.mellimax-shop.pages.dev` e `*.aliexpress.com`). `content-panel.js` lê os `data-dispatch-*` do `#dispatch-card`, `content-aliexpress.js` preenche o formulário de endereço com eventos de `input` e `change` e mostra um aviso com o que preencheu e o que falta conferir, e o popup mostra o pedido, copia cada campo, abre o fornecedor, preenche a aba e limpa os dados (que expiram em 12 horas). Ela só clica no seletor de estado e nas opções dele, e nunca quando o texto do controle é de pagamento, confirmação ou finalização (`isForbiddenText`); não há código de pagamento, nem leitura de cookie, nem chave do painel. Painel: `dispatchAttributes` e `dispatchData` em `src/lib/dispatch.js` e botão "Enviar para Extensão", que só aparece com a extensão instalada.
  - Preparo fiscal: `src/lib/company.js` concentra `brandName`, `legalName`, `cnpj` e `fiscalAddress` (vazios), `supportEmail` e `supportWhatsapp` (vazio). O rodapé e o bloco "Dados da empresa" de `/faq`, `/envios` e `/trocas` mostram a razão social e o e-mail, sem rótulo nem placeholder para CNPJ e endereço. `organizationJsonLd` entrou na home e `organizationNode` passou a ser o `seller` do produto e o autor e a editora do artigo, sempre com `legalName`; `taxID` e `address` entram sozinhos quando os campos forem preenchidos.
  - Testes: 157 no Node (28 novos: 14 da auditoria, 8 da extensão e 6 da empresa e do JSON-LD, com renderização real dos componentes por `react-dom/server`) e 404 checagens no Chrome headless (43 novas: 30 da suíte `extensao`, que carrega a extensão de verdade por `Extensions.loadUnpacked` e preenche uma réplica do formulário de endereço com campos controlados como no React; 6 de rodapé, JSON-LD e páginas institucionais em desktop e celular; 6 do painel com e sem a extensão; 1 do blog), em uma rodada só, todos verdes.
  - Harness: o cache do R2 local dos testes passou a guardar o grupo da semana (o cache da semana anterior fazia a suíte `midia` dar 404 depois da virada da semana), os comandos CDP falham em 60 segundos sem resposta em vez de travar, e os cliques trazem a aba para a frente antes de clicar.
  - Limitações: a auditoria é heurística e serve como pauta de conferência; os 100 alertas ALTO e a linha "frete grátis" das descrições seguem sem tratamento; o preenchimento do AliExpress foi validado em réplica, porque o checkout real exige login e carrinho, então a primeira compra real precisa ser conferida campo a campo; CNPJ e endereço fiscal continuam vazios até a JUCERJA; não há WhatsApp de atendimento cadastrado.
- **15/12/2026 — Dados fiscais da SLU, catálogo limpo com o lote da China e 18 departamentos (Fatia 16)** (commit "feat: dados fiscais SLU, catalogo 4.7k e 18 departamentos (fatia 16)"):
  - Dados fiscais: `src/lib/company.js` passou a ter CNPJ 70.543.694/0001-99 (dígitos verificadores conferidos em teste), inscrição estadual RJ 16911569 e endereço fiscal "Rua Doutor Lacerda Sobrinho, 255, Bloco 01 Apt 1201, Centro, Campos dos Goytacazes/RJ, CEP 28.010-076". O rodapé e o bloco "Dados da empresa" de `/faq`, `/envios` e `/trocas` mostram as quatro linhas (razão social, CNPJ, inscrição estadual e endereço fiscal), cada uma só quando o campo está preenchido. O Organization da home publica `taxID` e um `address` estruturado (rua, cidade, UF e CEP), separados a partir do endereço no formato "rua, número, complemento, bairro, Cidade/UF, CEP xxxxx-xxx".
  - Search Console: `returnPolicyCategory` mudou para `https://schema.org/MerchantReturnFiniteReturnWindow` (com os 7 dias de devolução já existentes).
  - Catálogo: `scripts/import_catalog.mjs` lê dois arquivos obrigatórios, a lista de 1.629 SKUs reprovados e o CSV da China (leitor próprio, sem dependência). Os reprovados saem depois da deduplicação de sempre, então os 1.483 produtos restantes do estoque Brasil ficaram idênticos aos de antes; o import para se algum SKU da lista não for encontrado. O lote da China entrou com 3.276 itens (8 repetiam item id do estoque Brasil), SKU `CN-<item id>`, preço do CSV com piso de R$ 79,90 (1 produto subiu de R$ 76,76), Pix pela regra única da loja, prazo por produto (2.375 com "10-16 dias úteis" e 901 com "12-22 dias úteis"), galeria de até 6 fotos no shard, marca e modelo na página do produto, categoria fixa do Google por categoria do lote e a variação padrão do fornecedor gravada só no banco. Resultado: 4.759 ativos (1.483 BR + 3.276 CN), feed com 4.743 itens todos com categoria, sitemap com 4.769 URLs, `catalog.json` com 2,4 MB e maior shard com 99 KB. A auditoria de 15/12 (só leitura) acusa 180 produtos com alerta ALTO e 780 com MÉDIO, quase todos do lote; nada foi removido por heurística.
  - Prazo na loja: `originFor` em `src/lib/origin.js` monta a tarja, o prazo da página, a janela do carrinho e do checkout e o `transitTime` do JSON-LD a partir do `delivery_days` de cada produto; `/envios` e `/faq` passaram a dizer "10 a 22 dias úteis conforme o produto".
  - Departamentos: `src/lib/departments.js` com 18 entradas (os 12 originais por quantidade de produtos e, na terceira linha, Relógios & Smartwatches, Games & Periféricos, Casa Inteligente, Cozinha Gourmet & Café, Viagem & Organização e Jardim & Camping, cada uma com ícone). Contagem: Casa & Cozinha 753, Tecnologia & Áudio 432, Esporte & Lazer 347, Ferramentas & Utilidades 336, Beleza & Cuidados 265, Moda & Acessórios 258, Bebês & Brinquedos 248, Pets 242, Papelaria & Arte 233, Automotivo 202, Iluminação 190, Importados 162, Relógios & Smartwatches 180, Games & Periféricos 199, Casa Inteligente 192, Cozinha Gourmet & Café 130, Viagem & Organização 199 e Jardim & Camping 191. Na home a grade é 6×3 no desktop e 3×6 no tablet; no celular é uma faixa horizontal rolável de 202 px de altura, com a vitrine logo abaixo e sem rolagem da página. Com 6 fotos, a fileira de miniaturas da página do produto rola sozinha em telas de 320 px.
  - Mega Banner: os 9 produtos dos três grupos estavam na lista de reprovados. Foram trocados por 9 produtos do estoque Brasil com vídeo do fornecedor, escolhidos depois de conferir 41 candidatos quadro a quadro (fora os que mostram caixa, legenda em chinês ou logo de terceiros); os clipes foram regerados e a versão (`HERO_VIDEO_VERSION`) mudou.
  - Blog: os 5 posts citavam 13 produtos reprovados. As referências saíram e os 3 posts que ficariam sem produto ganharam produtos parecidos do catálogo limpo; o texto dos artigos não foi alterado.
  - Testes: 167 no Node (10 novos: 9 do CSV da China, dos reprovados, dos departamentos, do prazo por produto e da categoria do Google, e 1 da política de devolução) e 415 checagens no Chrome headless (11 novas: barra e grade com os 18 departamentos, departamento novo filtrado, faixa do celular e último badge visível, dados da empresa no rodapé e em `/trocas`, página e vitrine da China com o prazo de 10 a 16 dias, JSON-LD com `taxID` e `address`, e a galeria de 6 fotos em 320 px), em uma rodada só, todos verdes. O fixture do painel passou a montar os itens dos pedidos a partir do catálogo, para o teste não depender de SKU fixo.
  - Limitações: os vídeos novos do Mega Banner ainda não foram vistos pelo dono; 67 pares da China têm o mesmo título e 52 títulos oferecem várias quantidades pelo mesmo preço; 10 produtos da China ficam fora do feed pelas blindagens da loja; os artigos do blog citam produtos que saíram do catálogo; a ficha técnica do CSV só traz anotações de origem, então a descrição publicada do lote é a genérica.
- **16/12/2026 — Recalibração da China e checkout real: Cora PJ, InfinitePay e NOWPayments (Fatias 9 e 10)** (commit "feat: checkout real cora, infinitepay e nowpayments, precos da china 3x (fatias 9 e 10)"):
  - Preços da China: `price_brl = max(79,90, floor(custo_total_operacao_brl × 3) + 0,90)`, com `pix_price_brl = pixPrice(preço)`. Antes: mínimo R$ 79,90, mediana R$ 321,15 e máximo R$ 1.192,74. Depois: mínimo R$ 79,90, mediana R$ 223,90 e máximo R$ 1.192,90; 3.270 dos 3.276 preços mudaram (755 subiram e 2.515 caíram) e 403 produtos ficaram no piso. Os 1.483 produtos do estoque Brasil saíram byte a byte iguais aos do commit anterior. O feed (`4.743` itens) e o sitemap foram regenerados com os preços novos.
  - Banco: migration idempotente `0008_checkout_real.sql` aplicada no D1 local e no remoto por `scripts/migrate.mjs` (colunas de pagamento em `orders` e `pending` convertido em `awaiting_payment`), sem perder dados; backup do banco remoto antes da aplicação.
  - Checkout: três formas na ordem de prioridade (Pix Direto Cora PJ com 5% OFF, Cartão ou Pix InfinitePay pelo valor cheio, Criptomoedas NOWPayments com 5% OFF), com selo curto e total recalculado a cada troca. Pix Direto gera o BR Code EMV com CRC16-CCITT e txid derivado do pedido; a página do pedido mostra o QR Code em SVG desenhado no navegador, o copia e cola, o botão de copiar e o de enviar comprovante pelo WhatsApp. InfinitePay cria o link do Checkout Integrado e as duas rotas de confirmação só marcam o pedido como pago depois do `payment_check`. NOWPayments cria a invoice e o IPN só é aceito com HMAC-SHA512 válido, em tempo constante, com 401 imediato quando a assinatura falta ou não bate.
  - Painel `/painel-mx`: fila "Aguardando Pix (Cora)" com número, txid, cliente e valor com desconto, e "Confirmar Pagamento" em 1 clique; as outras formas seguem com a confirmação em dois cliques.
  - Marca e contato: nenhum arquivo de `src/`, `functions/` ou `extensions/` cita Mercado Pago ou Mercado Livre (teste impede o retorno); a razão social fica só nos blocos legais. WhatsApp (21) 98627-1011 e as redes `/mellimax.shop` (Instagram, Facebook e TikTok) entram no rodapé, no bloco "Dados da empresa" e no JSON-LD (`contactPoint.telephone` e `sameAs`).
  - Testes: 202 no Node (35 novos: preço da China, EMV e CRC, QR Code decodificado pelo `jsqr`, assinatura do NOWPayments, migration idempotente, API de pagamentos e regras de interface) e 448 checagens no Chrome headless (33 novas: três formas com selos, QR Code e copia e cola, confirmação do Pix em 1 clique no painel e a suíte `payments.mjs` com provedor simulado no runtime real).
  - Limitações: o QR do Pix Direto é estático com identificação (o padrão do Banco Central prevê `txid` próprio só para o QR dinâmico com location), então a confirmação é manual no painel; os provedores hospedados não têm ambiente de teste, então a validação de ponta a ponta dependeu de uma chamada real de cada um no preview e de mock no e2e; a abertura de chamado pelo cliente continua fora do escopo.
