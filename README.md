# MeLLi Max Shop

Mega Store em Cloudflare Pages + Pages Functions, D1 e R2. Domínio: mellimax.shop.

## Stack

- Vite + React + Tailwind CSS v4
- Cloudflare Pages (frontend + Edge API), D1 (transacional), R2 (mídia)

## Paleta oficial

| Cor | Hex |
| --- | --- |
| Amarelo | #FCE719 |
| Amarelo Capa | #FDE036 |
| Azul Marinho | #012B82 |
| Azul Logo | #282F6F |
| Azul Vibrante | #0F6AFD |
| Azul Claro | #0489FE |
| Fundo | #F5F6FA |

## Plano — 15 fatias

Detalhamento completo, prompts e estado de execução em `PLANO_SPRINTS_RESTANTES_MELLIMAX.md`.

### Sprint 1 — Fundação, Vitrine, Catálogo e Google Merchant

1. Bootstrap (Vite + React + Tailwind + wrangler.toml)
2. Schema D1 + importação/higienização do catálogo (2,8x, piso R$ 79,90)
3. Vitrine pública (banner, busca, filtros, cards, paginação)
4. Página do produto + FAQ + Envios
5. Merchant feed, sitemap, robots + deploy Cloudflare/Dynadot

### Sprint 2 — Banco D1, Autenticação, Programa Genius, Carrinho e Gateways

6. Ativação D1 + autenticação de clientes (e-mail/senha e Google) + `/minha-conta`
7. Programa de indicação e cupons Genius
8. Carrinho persistente + checkout determinístico
9. Gateway Mercado Pago (Pix, cartão, webhook)
10. Gateway cripto (NOWPayments) + meus pedidos + tickets

### Sprint 3 — Painel Admin, R2, Catálogo China e Automação

11. Painel admin protegido + despacho determinístico
12. Cloudflare R2 + vídeos próprios no mega banner
13. Catálogo China (Selo Vermelho) + sharding estático
14. Blog SEO diário automatizado + `google_product_category` no feed
15. Extensão Chrome de despacho + checklist de go-live PJ

## Desenvolvimento

```bash
npm install
npm run dev             # só o frontend, sem API (recarrega ao salvar)
cp .dev.vars.example .dev.vars   # segredo local da sessão (nunca versionado)
npm run db:reset        # cria o D1 local em .wrangler/state e aplica db/schema.sql
npm run db:seed         # carrega os produtos no D1 local
npm run build
npm run preview:full    # o build de dist + Pages Functions + D1 local em http://localhost:8788
npm run catalog:import   # regenera public/data (catálogo + 64 shards de detalhes) e roda seo:generate
npm run seo:generate     # regenera merchant-feed.xml, sitemap.xml e robots.txt
npm run hero:videos      # baixa, corta e envia ao R2 os vídeos do Mega Banner (ffmpeg + CLOUDFLARE_API_TOKEN)
npm test                 # testes da API e das regras no Node, com D1 simulado
npm run test:e2e         # Chrome headless contra o build, servido pelo wrangler pages dev (D1 zerado a cada suíte)
E2E_ONLY=cart.mjs npm run test:e2e   # roda uma suíte só (public, account, genius, cart, vitrine, admin, admin-off ou midia)
```

O D1 local usa `wrangler.local.toml` (somente para `wrangler d1 execute`). Em produção, o banco é o bloco `[[d1_databases]]` do `wrangler.toml`, com o `database_id` real, e o schema é aplicado com `npx wrangler d1 execute mellimax-shop-db --remote --file=db/schema.sql` e depois `--file=db/seed_products.sql` (com `CLOUDFLARE_API_TOKEN` no ambiente e `CI=true`). O seed não pode ter `BEGIN TRANSACTION`, que o D1 remoto recusa. Bancos criados com o schema de uma fatia anterior recebem `db/migrations/*.sql` (um arquivo por fatia, na ordem); banco novo usa só `db/schema.sql`.

O binding `DB` está gravado duas vezes com o mesmo banco: no `wrangler.toml` e nas configurações do projeto Pages (produção e preview). Por isso os endereços de preview usam o banco de produção: dado criado em teste de preview precisa ser apagado depois. Ao mexer nas variáveis do projeto pela API, não reenvie a lista de `env_vars` sem o valor dos segredos, porque o valor é zerado.

Variáveis do Cloudflare Pages usadas pelas Functions:

- `AUTH_SECRET`: obrigatória, com 32 caracteres aleatórios ou mais; assina a sessão e o hash de senha. Trocar esse valor invalida todas as sessões e todas as senhas, então guarde uma cópia fora do repositório.
- `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`: opcionais; sem elas o botão do Google fica oculto. Redirect autorizado: `https://mellimax.shop/api/auth/google/callback`.
- `ADMIN_SECRET_TOKEN`: chave de acesso do painel `/painel-mx`, com 32 caracteres aleatórios ou mais. Enquanto não estiver cadastrada, `/api/admin/*` responde 503 e o painel mostra um aviso. Já está cadastrada em produção e preview; a cópia fica fora do repositório, em `/home/netuno/.config/mellimax-shop/prod.env`.

Segredo novo se cadastra com `npx wrangler pages secret put NOME --project-name mellimax-shop` (repetindo com `--env preview`) e só vale no deploy seguinte; esse comando não toca nos outros valores. O binding `MEDIA` (bucket R2 `mellimax-shop-media`) vem do `[[r2_buckets]]` do `wrangler.toml` e também está gravado nas configurações do projeto Pages, em produção e preview, como o `DB`.

## Deploy

O projeto `mellimax-shop` no Cloudflare Pages está conectado ao GitHub. Cada push para `main` entra automaticamente em produção em `https://mellimax.shop`; as outras branches ganham um endereço de preview (`<branch>.mellimax-shop.pages.dev`). Um build que falha não troca a versão que está no ar, e o `fail_open` do projeto mantém as páginas estáticas no ar mesmo quando uma Function dá erro.

- `public/_routes.json` faz só `/api/*`, `/media/*` e `/painel-mx` passar pelas Functions; todo o resto é servido como arquivo estático.
- `melimax.shop` (grafia com um L) redireciona 301 para `mellimax.shop`.
- Sem o binding `DB`, as rotas que precisam do banco respondem 503 com aviso; o resto da loja funciona normalmente.
- Sem o binding `MEDIA`, `/media/*` responde 503 e o Mega Banner cai na imagem do pôster; o resto da loja funciona normalmente.

## Programa Genius

Regras em `src/lib/geniusRules.js` (compartilhadas entre o site e as Functions).

- Nível 1, 10% OFF: 1 compra aprovada ou 3 compartilhamentos validados.
- Nível 2, 15% OFF: 2 compras aprovadas com 3 compartilhamentos validados, ou 1 indicação convertida.
- Nível 3 (VIP), 20% OFF: 5 compras aprovadas com 3 compartilhamentos validados, ou 3 indicações convertidas.
- Cada nível vale 12 meses a partir do dia em que foi alcançado, com desconto em todas as compras do período. Ao subir de nível, o cupom anterior é trocado pelo novo.
- Para manter o nível por mais 12 meses, contando só o que foi feito depois de alcançá-lo: Nível 1, 1 compra ou 1 compartilhamento; Nível 2, 1 compra com 1 compartilhamento, ou 1 indicação convertida; VIP, 2 compras com 1 compartilhamento, ou 2 indicações convertidas. Sem a manutenção, nível e cupom expiram juntos.
- Compra aprovada é `orders.status` em `paid`, `shipped` ou `delivered` com `paid_at` preenchido. Indicação convertida é um cadastro feito por `?ref=` que tem compra aprovada.
- Compartilhamento validado é a conclusão do nosso próprio fluxo, sem integrar com a rede social: o usuário logado clica na rede na página do produto (o clique abre a rede) e a conclusão só é aceita `SHARE_MIN_SECONDS` depois (padrão 12) e até 24 horas depois. Cada rede conta uma vez por produto, um novo fluxo só começa depois da espera do anterior e há teto de 30 fluxos por conta a cada 24 horas.
- Um cupom ativo por conta, vinculado à conta e ao CPF, com o percentual e a validade do nível. Não acumula com outro cupom. O desconto soma com Pix e Cripto: `priceBreakdown()` aplica o cupom sobre o subtotal e os 5% do pagamento sobre o que sobrou, sempre em centavos.
- O preço Pix mostrado na loja toda sai de `pixPrice()`, que é o total do `priceBreakdown` no Pix sem cupom. Vitrine, página do produto, busca, banner, carrinho e checkout mostram o mesmo valor, e é ele que o `catalog:import` grava em `pix_price_brl`.

Endpoints em `functions/api/genius/`: `POST /track-click` (público; 1 clique por IP, aparelho e código a cada 24 h, teto de 50 por IP por dia), `POST /share` (inicia o fluxo), `POST /share/complete` (conclui), `GET /summary` e `POST /validate-coupon`; estes quatro exigem login. `validate-coupon` não gasta o cupom: cada pedido pago registra um uso por meio de `burnCoupon()` em `functions/api/_lib/genius.js`.

Registro para auditoria: `share_flows` guarda o início e a conclusão de cada compartilhamento; `coupon_events` guarda emissão, renovação, substituição, validação, uso e expiração de cupons.

`SHARE_MIN_SECONDS` é opcional. Em produção fica o padrão de 12 segundos; os testes e2e usam 2.

## Carrinho, checkout e pedidos

Regras puras do carrinho em `src/lib/cart.js` e o estado global em `src/lib/useCart.jsx` (`CartProvider` no `App.jsx`, hook `useCart`).

- O carrinho vive só no `localStorage` (chave `mm_cart`) com um retrato de cada produto (id, slug, título, preço, imagem, origem, quantidade). Visitante anônimo não faz nenhuma chamada `/api` por causa do carrinho; o carrinho acompanha entre páginas e abas.
- Limites: 20 produtos diferentes e 10 unidades por produto.
- Na página do produto, "Comprar agora" adiciona e vai para `/checkout`; "Adicionar ao carrinho" adiciona e abre o `CartDrawer`. O contador do ícone no `Header` é real.
- `/checkout`: quem não está logado vê o resumo e o login; logado, preenche quem recebe (nome, CPF, data de nascimento obrigatória, telefone), endereço (CEP com ViaCEP, rua, número, complemento, bairro, cidade, UF), cupom Genius e forma de pagamento (Pix com 5% OFF, Cripto com 5% OFF, Cartão em até 12x sem juros). Os campos vêm pré-preenchidos com os dados da conta. Os totais são recalculados no navegador com `priceBreakdown()` a cada troca de cupom ou de pagamento.
- Cupom Genius: se a conta tem cupom ativo, ele é aplicado sozinho no checkout (lido de `/api/genius/summary`). Um cupom digitado é conferido em `/api/genius/validate-coupon` com o CPF do formulário.

Endpoints em `functions/api/orders/` (todos exigem login):

- `POST /api/orders` recebe `{ items: [{ productId, qty }], paymentMethod: "pix" | "card" | "crypto", couponCode?, shipping: { fullName, cpf, birthDate, phone, cep, street, number, complement, neighborhood, city, state }, expectedSubtotal? }` e devolve `{ orderId, status, subtotal, couponDiscount, paymentDiscount, total, paymentMethod }` com status 201.
- Todo preço vem da tabela `products` no D1; o valor enviado pelo navegador é ignorado. Produto inativo ou inexistente devolve 409 com `unavailable`. Se `expectedSubtotal` (o subtotal que o cliente viu) não bater com o do servidor, devolve 409 com `priceChanged` e os valores atuais, para o cliente confirmar de novo.
- O cupom é validado de novo no servidor e não é queimado: o uso só é registrado por `burnCoupon()` quando o pedido é confirmado como pago, no painel ou pelo gateway (Fatias 9 e 10). Para usar cupom, o CPF do pedido precisa ser o da conta.
- Fica gravado `orders` com `status = 'pending'` e `order_items` com `sku`, `title`, `qty`, `unit_price_brl` e `supplier_url` do momento da compra. Complemento em branco é gravado como "Sem complemento". Limite de 20 pedidos por conta a cada hora.
- `GET /api/orders` lista os últimos 50 pedidos da conta; `GET /api/orders/:id` devolve um pedido com o endereço. Pedido de outra conta responde 404. Pedido já enviado vem com `carrier`, `trackingCode` e `shippedAt`.

Páginas: `/checkout` (`src/pages/Checkout.jsx`), `/pedido/:id` (`src/pages/OrderPayment.jsx`, resumo do pedido onde os gateways das Fatias 9 e 10 entram) e a aba "Meus pedidos" da `/minha-conta` (`src/components/OrderHistory.jsx`). Enquanto o pagamento online não existe, o pedido fica em "Aguardando pagamento" e a página do pedido orienta o cliente a falar com o suporte.

## Painel admin (`/painel-mx`)

Rota oculta (`src/pages/Admin.jsx`, carregada só nessa rota), fora do Header e do Footer da loja, sem link em página pública ou no sitemap. Tem `meta robots noindex, nofollow`, o cabeçalho `X-Robots-Tag: noindex, nofollow` (Function `functions/painel-mx.js`) e `Disallow: /painel-mx` no `robots.txt`. O caminho aparece no repositório público: a proteção vem da chave, não do nome da rota.

- Acesso: login com `ADMIN_SECRET_TOKEN` (32 caracteres ou mais) grava o cookie `mx_admin` (HttpOnly, Secure, SameSite=Strict, caminho `/api/admin`, 8 horas), assinado pelo `AUTH_SECRET` com chave própria e com um identificador aleatório (`jti`). Cada login cria uma linha em `admin_sessions` no D1, e o painel só aceita o cookie se a linha existir, não estiver revogada nem tiver expirado. "Sair" (`POST /logout`) grava `revoked_at` na hora: um cookie copiado antes de sair deixa de valer no servidor, não só no navegador. Sessões expiradas são apagadas no login e no logout seguintes. A sessão de cliente não abre o painel e a do painel não abre as rotas de cliente. Scripts usam `Authorization: Bearer <ADMIN_SECRET_TOKEN>`, que não é sessão e não passa por esse registro.
- `functions/api/admin/_middleware.js` valida o acesso em todas as rotas, menos `login` e `logout`. Login aceita 5 falhas por IP a cada 15 minutos; Bearer errado, 30.
- Sem `ADMIN_SECRET_TOKEN` configurada, tudo em `/api/admin/*` responde 503 "Painel indisponível no momento." e a página mostra um aviso, sem detalhes internos. Para liberar, cadastre a variável (tipo Secret) no projeto Pages, em produção e preview.
- Local: `npx wrangler pages dev dist --d1 DB=mellimax-shop-db --persist-to .wrangler/state --binding ADMIN_SECRET_TOKEN=<chave local de 32 caracteres>`.

Endpoints em `functions/api/admin/`:

- `POST /login` (`{ token }`) e `POST /logout`.
- `GET /kpis`: faturamento do dia e do mês (horário de Brasília) somando `paid`, `shipped` e `delivered` por `paid_at`; ticket médio do mês; pedidos por status; chamados abertos.
- `GET /orders?status=paid|pending|shipped|delivered|cancelled&q=`: últimos 100. A busca confere número do pedido, nome, e-mail e CPF (com ou sem pontuação). `status=paid` devolve do mais antigo ao mais novo; os demais, do mais novo ao mais antigo.
- `POST /orders/:id/pay`: confirma o pagamento recebido fora da loja (`pending` vira `paid`). Chama `confirmOrderPaid()` em `functions/api/_lib/orders.js`, que muda o status uma única vez, grava `paid_at`, registra o uso do cupom (`burnCoupon`) e roda `syncGenius()` para o cliente e para quem o indicou. É a mesma função que os webhooks das Fatias 9 e 10 devem chamar.
- `POST /orders/:id/cancel`: só para pedido `pending`.
- `POST /orders/:id/ship` (`{ trackingCode, carrier }`): só para pedido `paid`; grava o rastreio em maiúsculas, a transportadora e `shipped_at`, e passa para `shipped`. Não há edição depois de salvo.
- `GET /tickets` e `POST /tickets/:id/reply` (`{ reply?, close? }`): responder mantém aberto; `close` encerra. A abertura de chamado pelo cliente fica para a Fatia 10.

Card de despacho (regras puras em `src/lib/dispatch.js`): foto, SKU, quantidade exata, origem e "Abrir Fornecedor no AliExpress" (`products.supplier_url`, ou o retrato guardado no pedido); nove blocos "Copiar" — Nome Completo, CPF, Data de Nascimento, Telefone, CEP, Endereço + Número, Complemento, Bairro, Cidade/UF (CPF, telefone e CEP só em números; nascimento em dd/mm/aaaa); checklist obrigatório (1. Carrinho AliExpress vazio, 2. Origem BR/CN conferida, 3. Endereço/Complemento/CPF batendo 100%, 4. Pix pago) e campos de rastreio e transportadora. "Salvar envio" só libera com as quatro marcas e os dois campos.

## Mídia no R2 e Mega Banner

- Bucket R2 `mellimax-shop-media`, ligado às Functions pelo binding `MEDIA`. `functions/media/[[path]].js` serve `GET` e `HEAD` em `/media/<pasta>/<arquivo>` com `Cache-Control: public, max-age=31536000, immutable`, `Accept-Ranges: bytes` e `X-Content-Type-Options: nosniff`. Aceita só `mp4`, `webm`, `webp`, `jpg`, `png`, `avif` e `gif`, com pastas e nomes em minúsculas, números, `-` e `_`.
- Range: `bytes=a-b`, `bytes=a-` e `bytes=-n` devolvem `206 Partial Content` lendo do R2 só o trecho pedido. Intervalo inválido ou múltiplo devolve o arquivo inteiro; intervalo fora do tamanho, `416`. Arquivo de até 4 MB fica no cache de borda do data center (Cache API), então os pedidos seguintes não leem o bucket de novo. A chave do cache é a URL inteira, com a query string.
- O endereço é imutável, então o vídeo só muda de verdade quando a URL muda. Por isso o `src` do Mega Banner leva `?v=<versão>`, e `src/lib/heroVideos.js` guarda a versão, que é um hash dos nove clipes.
- `npm run hero:videos` (`scripts/prepare_hero_videos.mjs`): baixa o `video_url` dos produtos dos três grupos de `VIDEO_GROUPS` (`src/lib/heroCampaign.js`), corta até 20 s, reduz para no máximo 720p e 30 fps, codifica em H.264 com áudio AAC de 64 kbps e `-movflags +faststart`, mantém cada clipe em até 2,5 MB e envia para `hero/w0-1.mp4` até `hero/w2-3.mp4`. No fim regrava a versão em `src/lib/heroVideos.js`; commit esse arquivo junto. Fontes e clipes ficam em `.cache/hero/`, fora do git. Opções: `--no-upload`, `--only=w1-2` e `--force`, sempre depois de `--` para o npm repassar ao script.
- O nome do clipe vem da posição do produto no grupo (semana de 0 a 2, posição de 1 a 3). Ao trocar um produto em `VIDEO_GROUPS`, apague o clipe antigo em `.cache/hero/src/` e `.cache/hero/out/` e rode `npm run hero:videos -- --only=<slot>` para o vídeo novo entrar com o produto certo. Sem o `--`, o npm engole a opção e o script reenvia os nove clipes.
- Escolha do vídeo: dê preferência a fonte em paisagem (16:9). Vídeo em pé ou quadrado entra com `object-contain` e, no celular, fica quase todo escondido atrás do título.
- No Mega Banner, os textos têm uma folga lateral de 60 px (64 px a partir de 640 px) para o título de duas linhas não ficar atrás das setas ‹ ›; em telas de menos de 360 px o banner passa a 4:3 para o texto caber abaixo do botão de som.
- `videoSlides()` deixou de exigir `video_url` no produto: o vídeo do banner é sempre o clipe próprio. O `video_url` do AliExpress segue sendo usado só na galeria da página do produto.
- Em `npm run test:e2e`, o R2 local recebe `tests/e2e/fixtures/hero.mp4` (7,8 KB, 160×90) nos três slots da semana, copiado de um modelo único em `.wrangler/e2e-r2`.

## SEO e quarentena

- JSON-LD da página do produto em `src/lib/structuredData.js` (`productJsonLd`). Além do que já havia, traz `brand` (a marca informada pela fonte ou, sem ela, "MeLLi Max Shop"), `mpn` (o SKU), `offers.shippingDetails.deliveryTime.handlingTime` (0 a 1 dia), `transitTime` (4 a 8 dias no Selo Verde, 12 a 22 no Selo Vermelho) e `offers.hasMerchantReturnPolicy` (7 dias do art. 49 do CDC, devolução por postagem com frete pago pela loja). Não há `review` nem `aggregateRating`, porque a loja ainda não tem avaliações próprias.
- `robots.txt` é gerado por `scripts/generate_seo.mjs` e bloqueia `/painel-mx`, `/api/`, `/minha-conta`, `/checkout` e `/pedido/`. Edite o gerador, não o arquivo.
- Quarentena do catálogo em `scripts/import_catalog.mjs`: além das marcas da ANVISA/Anatel/BPP, ficam com `active = 0` e `merchant_eligible = 0` o SKU `AE-0657-1005012056195540` (leitor de Blu-ray externo), o item `1005012056195540` e qualquer título com "Blu-ray" que seja leitor, gravador, reprodutor, unidade, drive, writer, burner ou player. O produto sai de `catalog.json`, dos detalhes, do feed e do sitemap. No D1 remoto vale `UPDATE products SET active = 0, merchant_eligible = 0 WHERE id IN (653, 3222)`.

## Catálogo estático: shards e Catálogo 2.0

- A página do produto não lê o banco. `public/data/catalog.json` traz a lista (id, slug, título, categoria, origem, prazo, preços, imagens e `video_url`) e a descrição de cada produto está em um dos 64 shards `public/data/details/shard-00.json` a `shard-63.json`, um objeto `{ slug: { intro, sections, brand?, model? } }`.
- O shard de cada produto sai de `shardOf(slug)` em `src/lib/shards.js` (FNV-1a de 32 bits com mistura final, módulo 64), o mesmo cálculo no import, no `seo:generate` e no navegador. Com 3.112 produtos ficam de 33 a 63 produtos por shard e o maior arquivo tem 76 KB.
- `src/lib/detailsStore.js` guarda em memória os shards já baixados: o primeiro produto de um shard baixa o arquivo, os demais produtos do mesmo shard abrem sem nova requisição, inclusive ao navegar sem recarregar a página. `useProductDetails(slug)` devolve `loading`, `ready` ou `error`; sem o shard, a página mostra a descrição genérica do produto.
- Por que shards: o build saiu de 3.142 arquivos estáticos para 94, bem longe do teto de 20.000 arquivos por deploy do Cloudflare Pages. Um shard com 2 MB ou mais faz o import falhar; com 10 mil produtos, cada shard fica entre 180 e 290 KB.
- `catalog.json` segue minificado em uma linha, com os mesmos campos, e o import recusa se chegar a 4 MB. São 2,07 MB hoje (cerca de 670 bytes por produto, 45% disso são os endereços das imagens), o que dá uns 6.200 produtos. Para passar disso, o próximo passo é tirar as fotos 2 a 4 do catálogo e levá-las para o shard, reservando o espaço das miniaturas na galeria para não pular o layout.

### Base China (Selo Vermelho)

- O import lê a base atual sem mudança e, se existir, o arquivo opcional `aliexpress_cn_catalog.json` na pasta de origem (`CATALOG_SRC_DIR`; para outro nome, `CATALOG_CN_FILES=a.json,b.json`). Pode ser um array ou um objeto com um array dentro. Hoje esse arquivo não existe, então a loja segue só com os 3.112 produtos Selo Verde.
- Cada linha da base China traz `item_id`, `title`, `images` (ou `urls_imagens`), `unit_cost_brl`, `shipping_cost_brl`, `import_tax_brl`, `total_landed_cost_brl`, `orders_count`, `product_rating`, e opcionalmente `supplier_rating`, `free_shipping_verified`, `variant_sku`, `description`, `category`, `brand`, `model`, `video_url`, `supplier_url`.
- Portões automáticos (`CN_RULES`, `cnVerdict`): o item só entra se tiver `orders_count >= 500`, `product_rating >= 4.7` e custo landed (unitário + frete + imposto, até a casa dos centavos) de no máximo R$ 350,00. Se o arquivo informar um `total_landed_cost_brl` diferente da soma, o item é recusado. Também são recusados os de quarentena (ANVISA, Anatel, BPP, marca famosa, leitor de Blu-ray e o resto de `RESTRICTED`), os sem imagem e os repetidos, por `item_id` ou por título normalizado, tanto contra a base atual quanto entre eles. O import imprime quantos entraram e quantos foram recusados, por motivo.
- Preço do item aprovado: `max(79,90, custo landed × 3)`, com `pix_price_brl = pixPrice(preço)`, origem `CN`, prazo "12 a 22 dias úteis" e "Tributos inclusos" na descrição genérica. Os itens entram depois da base atual, com ids novos.
- Custo decomposto no D1 (migration `0006_catalogo_2.sql`): `unit_cost_brl`, `shipping_cost_brl`, `import_tax_brl`, `total_landed_cost_brl`, `orders_count`, `product_rating`, `supplier_rating`, `free_shipping_verified` e `variant_sku`. Na base atual valem `import_tax_brl = 0` e `total_landed_cost_brl = cost_brl`. Esses campos nunca vão para `catalog.json` nem para os shards, que são públicos.
