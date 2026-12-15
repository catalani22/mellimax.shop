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

## Plano — 16 fatias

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
15. Auditoria do catálogo pré-Merchant, extensão Chrome de despacho e preparo fiscal da SLU
16. Dados fiscais oficiais da SLU, catálogo limpo (estoque Brasil + lote da China) e 18 departamentos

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
npm run catalog:audit    # audita o catálogo antes do Merchant Center (só leitura) e imprime o resumo
npm run catalog:audit -- --out=/tmp/catalog-audit.json   # grava também o relatório completo, sempre fora do repositório
npm run seo:generate     # regenera merchant-feed.xml, sitemap.xml e robots.txt
npm run blog:daily        # gera 2 posts de blog com o Groq, acrescenta em public/data/posts.json e roda seo:generate
npm run blog:daily -- --dry-run      # escolhe os produtos e chama o modelo sem gravar nada
npm run blog:daily -- --count=3      # outro número de posts (1 a 10)
npm run hero:videos      # baixa, corta e envia ao R2 os vídeos do Mega Banner (ffmpeg + CLOUDFLARE_API_TOKEN)
npm test                 # testes da API e das regras no Node, com D1 simulado
npm run test:e2e         # Chrome headless contra o build, servido pelo wrangler pages dev (D1 zerado a cada suíte)
E2E_ONLY=cart.mjs npm run test:e2e   # roda uma suíte só (public, account, genius, cart, vitrine, admin, admin-off, midia, blog ou extensao)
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

Card de despacho (regras puras em `src/lib/dispatch.js`): foto, SKU, quantidade exata, origem e "Abrir Fornecedor no AliExpress" (`products.supplier_url`, ou o retrato guardado no pedido); nove blocos "Copiar" — Nome Completo, CPF, Data de Nascimento, Telefone, CEP, Endereço + Número, Complemento, Bairro, Cidade/UF (CPF, telefone e CEP só em números; nascimento em dd/mm/aaaa); checklist obrigatório (1. Carrinho AliExpress vazio, 2. Origem BR/CN conferida, 3. Endereço/Complemento/CPF batendo 100%, 4. Pix pago) e campos de rastreio e transportadora. "Salvar envio" só libera com as quatro marcas e os dois campos. Com a extensão de despacho instalada no Chrome, o card ganha o botão "Enviar para Extensão" (veja "Extensão Chrome de despacho").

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

- JSON-LD da página do produto em `src/lib/structuredData.js` (`productJsonLd`). Além do que já havia, traz `brand` (a marca informada pela fonte ou, sem ela, "MeLLi Max Shop"), `mpn` (o SKU), `offers.shippingDetails.deliveryTime.handlingTime` (0 a 1 dia), `transitTime` (o prazo de cada produto: 4 a 8 dias no Selo Verde; 10 a 16 ou 12 a 22 dias úteis no Selo Vermelho) e `offers.hasMerchantReturnPolicy` (7 dias do art. 49 do CDC, devolução por postagem com frete pago pela loja, com `returnPolicyCategory` `MerchantReturnFiniteReturnWindow`, o valor que o Search Console aceita). Não há `review` nem `aggregateRating`, porque a loja ainda não tem avaliações próprias.
- A home traz um JSON-LD de `Organization` (`organizationJsonLd`), e o `seller` do produto e o autor e a editora do artigo usam o mesmo nó (`organizationNode`), sempre com `legalName` da empresa (veja "Dados da empresa"). O nó da home traz `taxID` (o CNPJ) e `address` (`PostalAddress` com rua e número, cidade, UF e CEP, montados a partir de `fiscalAddress`).
- `robots.txt` é gerado por `scripts/generate_seo.mjs` e bloqueia `/painel-mx`, `/api/`, `/minha-conta`, `/checkout` e `/pedido/`. Edite o gerador, não o arquivo.
- `merchant-feed.xml` leva `<g:google_product_category>` em todos os itens, com o número da taxonomia oficial do Google Shopping em português (versão 2021-09-21). O mapeamento fica em `src/lib/googleCategory.js`: primeiro o título do produto (500 regras por tipo de produto, em 358 categorias do Google), depois a categoria da loja, depois a raiz da categoria; "Importados" só resolve pelo título. `tests/fixtures/google-product-category.json` guarda o nome de cada id usado, copiado de `https://www.google.com/basepages/producttype/taxonomy-with-ids.pt-BR.txt`, e o teste falha se o mapeamento apontar para um id que não existe. As 18 categorias do lote da China têm número fixo em `SOURCED_CATEGORIES` (tabela exata, consultada antes das regras por título), porque o lote já vem com a `google_product_category` escolhida; como os rótulos do CSV são informais, cada um foi convertido para o id oficial mais próximo da taxonomia em português.
- `sitemap.xml` é gerado no mesmo script. Até 50.000 URLs sai um `urlset` único (home, blog, posts, institucionais e produtos). Acima disso o script passa a gravar `sitemap-1.xml`, `sitemap-2.xml` e assim por diante, com no máximo 50.000 URLs cada, e o `sitemap.xml` vira um `sitemapindex` que lista esses arquivos; o `robots.txt` continua apontando para `sitemap.xml`. Se o catálogo voltar a caber em um arquivo, os `sitemap-N.xml` antigos são apagados.
- Quarentena do catálogo em `scripts/import_catalog.mjs`: além das marcas da ANVISA/Anatel/BPP, ficam com `active = 0` e `merchant_eligible = 0` o SKU `AE-0657-1005012056195540` (leitor de Blu-ray externo), o item `1005012056195540` e qualquer título com "Blu-ray" que seja leitor, gravador, reprodutor, unidade, drive, writer, burner ou player. O produto sai de `catalog.json`, dos detalhes, do feed e do sitemap. O seed já grava esses itens com `active = 0`; como os ids mudam a cada import, aplique o seed inteiro no D1 remoto em vez de um UPDATE por id.

## Catálogo estático: shards e Catálogo 2.0

- A página do produto não lê o banco. `public/data/catalog.json` traz a lista (id, slug, título, categoria, origem, prazo, preços, a foto de capa em `images` e a quantidade de fotos em `image_count`, mais `video_url`) e a descrição de cada produto está em um dos 64 shards `public/data/details/shard-00.json` a `shard-63.json`, um objeto `{ slug: { intro, sections, images, brand?, model? } }`, onde `images` é a galeria completa (até 4 fotos no estoque Brasil e até 6 no lote da China, a capa primeiro).
- O shard de cada produto sai de `shardOf(slug)` em `src/lib/shards.js` (FNV-1a de 32 bits com mistura final, módulo 64), o mesmo cálculo no import, no `seo:generate` e no navegador. Com 4.759 produtos ficam de 56 a 96 produtos por shard e o maior arquivo tem 99 KB.
- `src/lib/detailsStore.js` guarda em memória os shards já baixados: o primeiro produto de um shard baixa o arquivo, os demais produtos do mesmo shard abrem sem nova requisição, inclusive ao navegar sem recarregar a página. `useProductDetails(slug)` devolve `loading`, `ready` ou `error`; sem o shard, a página mostra a descrição genérica do produto.
- Por que shards: o build saiu de 3.142 arquivos estáticos para 94, bem longe do teto de 20.000 arquivos por deploy do Cloudflare Pages. Um shard com 2 MB ou mais faz o import falhar; com 10 mil produtos, cada shard fica entre 260 e 420 KB.
- `catalog.json` segue minificado em uma linha. Só a capa fica nele; as fotos 2 a 4 da galeria moram no shard do produto. São 2,4 MB hoje, cerca de 528 bytes por produto, e o import recusa a partir de 8 MB, o que dá uns 14 mil produtos. No banco (`images_json`) continuam todas as fotos.
- Galeria da página do produto (`Gallery` em `src/pages/Product.jsx`): a capa aparece logo, porque já vem no `catalog.json`, e o resto chega com o shard. Enquanto o shard não chega, a página já reserva o lugar das miniaturas que faltam (usando `image_count`), então o botão "Comprar agora" não pula quando as fotos extras entram. As miniaturas têm 48 px no celular e 80 px a partir de 640 px, para as cinco do estoque Brasil (4 fotos e vídeo) caberem na largura de um celular de 320 px; com as 6 fotos do lote da China a fileira rola sozinha, sem alargar a página. Trocar de produto reinicia a galeria na capa. O JSON-LD lista as fotos do shard quando ele chega e só a capa antes disso.

### Base China (Selo Vermelho)

- O import lê a base atual sem mudança e, se existir, o arquivo opcional `aliexpress_cn_catalog.json` na pasta de origem (`CATALOG_SRC_DIR`; para outro nome, `CATALOG_CN_FILES=a.json,b.json`). Pode ser um array ou um objeto com um array dentro. Esse arquivo é o formato da base China antiga e hoje não existe; o lote da China que está no ar entra pelo CSV descrito abaixo.
- Cada linha da base China traz `item_id`, `title`, `images` (ou `urls_imagens`), `unit_cost_brl`, `shipping_cost_brl`, `import_tax_brl`, `total_landed_cost_brl`, `orders_count`, `product_rating`, e opcionalmente `supplier_rating`, `free_shipping_verified`, `variant_sku`, `description`, `category`, `brand`, `model`, `video_url`, `supplier_url`.
- Portões automáticos (`CN_RULES`, `cnVerdict`): o item só entra se tiver `orders_count >= 500`, `product_rating >= 4.7` e custo landed (unitário + frete + imposto, até a casa dos centavos) de no máximo R$ 350,00. Se o arquivo informar um `total_landed_cost_brl` diferente da soma, o item é recusado. Também são recusados os de quarentena (ANVISA, Anatel, BPP, marca famosa, leitor de Blu-ray e o resto de `RESTRICTED`), os sem imagem e os repetidos, por `item_id` ou por título normalizado, tanto contra a base atual quanto entre eles. O import imprime quantos entraram e quantos foram recusados, por motivo.
- Preço do item aprovado: `max(79,90, custo landed × 3)`, com `pix_price_brl = pixPrice(preço)`, origem `CN`, prazo "12 a 22 dias úteis" e "Tributos inclusos" na descrição genérica. Os itens entram depois da base atual, com ids novos.
- Custo decomposto no D1 (migration `0006_catalogo_2.sql`): `unit_cost_brl`, `shipping_cost_brl`, `import_tax_brl`, `total_landed_cost_brl`, `orders_count`, `product_rating`, `supplier_rating`, `free_shipping_verified` e `variant_sku`. Na base atual valem `import_tax_brl = 0` e `total_landed_cost_brl = cost_brl`. Esses campos nunca vão para `catalog.json` nem para os shards, que são públicos.

### Lote da China (CSV) e SKUs reprovados

- `npm run catalog:import` lê dois arquivos fora do repositório, e os dois são obrigatórios: `/home/netuno/mellimax_reprovados.json` (`CATALOG_REJECTED_FILE`) e `/home/netuno/melimax_china_3284.csv` (`CATALOG_CHINA_FILE`, 56 colunas). Sem qualquer um deles o import para com erro, para o catálogo nunca sair menor por acidente.
- Reprovados: depois da deduplicação de sempre (item id e título), saem da base exatamente os SKUs da lista `itens`. O equivalente de outra fonte com o mesmo título não volta no lugar, e um item id reprovado também não retorna pelo lote da China. O import imprime quantos saíram e para se algum SKU da lista não for encontrado. Resultado: 1.629 removidos e os 1.483 produtos Selo Verde restantes idênticos aos de antes (título, preço, imagens e descrição).
- Cada linha do CSV vira um item com SKU `CN-<aliexpress_item_id>` (o SKU curto do CSV colide em um caso, por isso não é usado). Entra só se tiver id, título, preço, custo e imagem, e é descartado quando o `aliexpress_item_id` já existe na base (inclusive entre os reprovados) ou já apareceu no próprio lote. Entraram 3.276 de 3.284; os 8 restantes repetiam item id do estoque Brasil. Título repetido dentro do lote não derruba ninguém (só o id deduplica).
- Preço e prazo: `price_brl` vem do CSV com o piso de R$ 79,90 (um produto subiu de R$ 76,76) e `pix_price_brl = pixPrice(preço)`, a mesma conta do carrinho (5% OFF; em 309 linhas o valor do CSV diferia por arredondamento de até 1 centavo). `delivery_days` vem do CSV ("10-16 dias úteis" em 2.375 produtos e "12-22 dias úteis" em 901) e é o que aparece no card, na página do produto, no carrinho, no checkout e no `transitTime` do JSON-LD (`originFor` em `src/lib/origin.js`).
- Conteúdo: a galeria guarda até as 6 fotos (`imagem_1` a `imagem_6`) no shard; `category` é a categoria do CSV (18 nomes, uma por departamento); `brand` e `modelo` aparecem como Marca e Modelo na página do produto. A descrição do CSV só repete o título e anotações de origem (termo de busca e id de categoria do AliExpress), então a descrição publicada é a genérica do Selo Vermelho.
- Só no banco, nunca em `catalog.json` nem nos shards: custo unitário, imposto, custo total da operação, nota do produto e do fornecedor, número de vendas e a variação padrão do fornecedor (`sku_id_padrao`, em `variant_sku`).
- Blindagens da loja continuam valendo para o lote: 10 produtos ficam ativos mas fora do feed (`RESTRICTED` e a blindagem de isqueiro e mini câmera). Um título perdeu o prefixo "AliExpress".
- `google_product_category`: fixa por categoria (veja "SEO e quarentena").
- Para atualizar o banco de produção, aplique o seed inteiro: `DELETE FROM products` e depois `--file=db/seed_products.sql`, porque os ids mudam a cada import.

## Departamentos (18)

- `src/lib/departments.js` é a lista única: os 12 departamentos originais, na frente, e mais 6 (`added: true`): Relógios & Smartwatches, Games & Periféricos, Casa Inteligente, Cozinha Gourmet & Café, Viagem & Organização e Jardim & Camping. Cada departamento reconhece as raízes das categorias do estoque Brasil (`roots` e `paths`, como antes) e, os que têm produto da China, o nome exato da categoria do lote (`names`). O mapeamento do estoque Brasil não mudou: relógio brasileiro continua em Moda & Acessórios, por exemplo.
- Ordem: os 12 originais por quantidade de produtos (maior primeiro) e, depois, os 6 novos na ordem acima, que é a terceira linha da grade. Categorias desconhecidas continuam caindo em Importados.
- Na home ("Compre por departamento"): grade de 6 colunas no desktop (3 linhas completas), 3 colunas no tablet e, no celular, uma faixa horizontal rolável com os 18 badges, para os produtos continuarem aparecendo logo no início da tela. A barra de departamentos, a gaveta "Categorias" e o filtro da vitrine leem a mesma lista.

## Blog SEO diário (Groq)

- `npm run blog:daily` roda `scripts/generate_daily_posts.mjs` (Node puro, sem dependência externa) e depois `seo:generate`. Gera 2 posts por execução (`--count=N` para 1 a 10) e os acrescenta ao fim de `public/data/posts.json`. Com `--dry-run` escolhe os produtos e chama o modelo, mas não grava nada.
- Produto de cada post: ativo, dentro do feed, ainda não citado em nenhum post. A ordem é vídeo do fornecedor, estoque no Brasil, quantidade de fatos reais na descrição e preço (quanto maior o preço, maior a margem absoluta, porque o multiplicador é o mesmo para todo o catálogo; o custo nunca é publicado, por isso a margem vem do preço). No máximo um produto por departamento e por execução. O post cita o produto principal e até 3 relacionados da mesma categoria ou departamento.
- Modelo: `openai/gpt-oss-120b` na API do Groq, com `max_tokens: 1600`, `reasoning_effort: "low"` e resposta em JSON. As chaves vêm de `GROQ_API_KEY` e `GROQ_API_KEY_2` a `GROQ_API_KEY_10` no ambiente ou, se não houver nenhuma lá, do arquivo `GROQ_KEYS_FILE` (padrão `/home/netuno/melimax-backup-ml/chaves/backend.env.20261124-1300`). A chave nunca é gravada, impressa nem vai para o git. As chamadas vão rodando pelas chaves; em `429`, `5xx` ou erro de rede a mesma tentativa passa para a chave seguinte.
- Cada artigo passa por até 3 tentativas; nas seguintes o motivo da recusa volta para o modelo. Um artigo só entra se passar em tudo: JSON único com os campos certos; título de 30 a 80 caracteres; subtítulo de 40 a 160; 3 ou 4 parágrafos; 2 a 5 destaques com base no título e nos fatos do produto (os fora disso são descartados); números só os que aparecem nos fatos; nenhuma promessa médica ou proibida; nenhum preço, prazo ou promoção; categoria dentro da lista do blog; tags que retornam produto na busca da loja; `product_slugs` reais, começando pelo produto principal. Caracteres estranhos (aspas curvas, travessões, espaços invisíveis, emoji) são normalizados antes.
- O post gravado traz `slug` (derivado do título, sem repetir os existentes), `title`, `subtitle`, `date` (dia de Brasília), `category`, `image` (a capa do produto), `video` quando o produto tem, `products`, `body`, `highlights` e `tags`. A página do post (`src/pages/BlogPost.jsx`) mostra os destaques em lista e as tags como links para a busca da loja.
- Limite conhecido: a maioria das descrições do catálogo é texto genérica do fornecedor, então o artigo costuma partir do título do produto e de conhecimento geral sobre o tipo de produto. Descrições mais completas geram artigos mais específicos. Produtos que não passam na validação são pulados e continuam disponíveis para a execução seguinte; o script sai com código 2 quando pulou algum produto (inclusive quando não conseguiu gerar nenhum post) e com 1 em erro, como chave ausente ou opção inválida.

## Auditoria do catálogo (pré-Merchant Center)

- `npm run catalog:audit` roda `scripts/audit_catalog.mjs` (Node puro, sem dependência). Só lê: nunca altera, pausa ou põe produto em quarentena. Lê `public/data/catalog.json`, os 64 shards e `public/merchant-feed.xml` e imprime o resumo no terminal.
- Alertas ALTO: kit com quantidade diferente da variação do fornecedor anotada na descrição; título do kit com mais de uma quantidade; várias quantidades pelo mesmo preço; cor ou modelo aleatório; vários tamanhos ou modelos sem dizer qual o preço cobre; mesma capa em outro produto (sobe na lista quando os preços diferem muito ou quando o outro é um kit com outra quantidade); marketplace concorrente ou termo promocional no título (`frete grátis`, `promoção`, `oferta`, `desconto`, `100%` e variáveis, menos composição como "100% algodão"); produto sem imagem; e problemas de feed (produto elegível fora do feed, item sem `google_product_category`, item sem produto ativo, preço diferente do catálogo ou abaixo do piso).
- Alertas MÉDIO: kit sem a quantidade confirmada na descrição; quantidade diferente no texto da descrição; várias cores sem dizer qual a cor vendida; vários tamanhos com a variação fixa; faixa de medida no título; itens ou cores variadas; anúncio duplicado (mesma capa, título parecido e mesmo preço); título repetido, com menos de 15 ou mais de 150 caracteres, ou em maiúsculas; produto ativo fora do feed pela blindagem do import.
- Saída: total analisado, produtos e alertas ALTO e MÉDIO, contagem por tipo, saúde do feed (itens, quantos têm categoria, quantas descrições trazem termo promocional) e os 15 alertas ALTO de maior risco, com slug, SKU, preço e motivo. `--top=N` muda o tamanho da lista. `--out=/tmp/catalog-audit.json` grava o relatório completo com todos os alertas; o caminho tem de ficar fora do repositório, nunca em `public/` ou `dist/`. O comando sai com 0 mesmo havendo alertas e com 1 em erro de argumento ou de leitura.
- A detecção é heurística (título, variação do fornecedor na descrição, capa e feed), então a lista é uma pauta de conferência. Corrija no catálogo de origem e rode `npm run catalog:import`.

## Extensão Chrome de despacho (`extensions/mellimax-dispatch/`)

Leva o pedido aberto no `/painel-mx` até o formulário de endereço do AliExpress sem digitar. Manifest V3, JavaScript puro, sem passo de build e sem dependência. Ela só preenche endereço: nunca clica em "Pagar", "Confirmar pedido" nem finaliza a compra, e nunca tem acesso à chave do painel (não lê cookie nem armazenamento do site).

- Instalar: abra `chrome://extensions`, ligue o "Modo do desenvolvedor", clique em "Carregar sem compactação" e escolha a pasta `extensions/mellimax-dispatch`. O ícone "MeLLi Max Dispatch" passa a aparecer na barra do Chrome.
- Usar: no `/painel-mx`, abra o pedido na fila e clique em "Enviar para Extensão" (o botão só aparece com a extensão instalada). Abra o item do fornecedor pelo "Abrir Fornecedor no AliExpress" do card ou pelo "Abrir fornecedor" da extensão. Na página de endereço do AliExpress, clique no ícone da extensão e em "Preencher endereço na aba atual". A extensão preenche nome, telefone, CEP, rua com número, complemento, bairro, cidade, estado (também em lista suspensa) e CPF, disparando os eventos que formulários controlados por React esperam, e mostra um aviso discreto com quantos campos preencheu e quais ficaram para conferir à mão. Conferir e pagar é sempre com você.
- Popup: número do pedido, cliente, CPF, telefone, endereço completo, CEP, SKU, quantidade e link do fornecedor de cada item, "Copiar" por campo, "Abrir fornecedor", "Preencher endereço na aba atual" e "Limpar pedido". Os dados ficam só no `chrome.storage.local` do navegador e somem sozinhos depois de 12 horas.
- Permissões: `storage`, `activeTab` e `clipboardWrite`. Hosts: só `https://mellimax.shop/*`, `https://*.mellimax-shop.pages.dev/*` e `https://*.aliexpress.com/*`.
- Arquivos: `manifest.json`, `popup.html`, `popup.js`, `popup.css`, `content-panel.js` (lê os atributos `data-dispatch-*` do card de despacho), `content-aliexpress.js` (preenche o formulário) e `lib/` (`config.js`; `normalize.js`, com a normalização de endereço, CPF, telefone, CEP e UF; `match.js`, com o reconhecimento de cada campo pelo rótulo, placeholder e atributos e com a lista de controles que nunca são clicados).
- Integração com o painel: o `#dispatch-card` expõe o pedido em `data-dispatch-*` (`dispatchAttributes` em `src/lib/dispatch.js`) e fala com a extensão pelos eventos `mellimax:dispatch` e `mellimax:dispatch-saved`. Sem a extensão, o painel funciona igual e não mostra o botão.
- Testes: `tests/unit/dispatch-extension.test.mjs` cobre o manifest, as permissões mínimas e as funções puras; a suíte e2e `extensao.mjs` carrega a extensão de verdade no Chrome (uma cópia só com o manifest ajustado para os endereços locais de teste), clica no botão do painel, abre o popup e preenche uma réplica do formulário de endereço, conferindo que "Place order" e o campo de cartão nunca são tocados.
- Limite conhecido: o preenchimento foi validado nessa réplica, não no AliExpress real, porque o checkout exige login e carrinho. O layout de lá muda com o tempo, então a primeira compra real precisa ser conferida campo a campo; o aviso da extensão diz o que ficou para conferir.

## Dados da empresa (SLU)

- `src/lib/company.js` é a fonte única dos dados institucionais: `brandName`, `legalName` (razão social da SLU, "NETUNO BZ COMERCIO SERVICOS & SOLUCOES LTDA"), `cnpj`, `fiscalAddress`, `supportEmail` e `supportWhatsapp`. `src/lib/store.js` (`STORE`), o rodapé, as páginas institucionais (`/faq`, `/envios` e `/trocas`, pelo bloco "Dados da empresa") e o JSON-LD leem dali.
- Com a SLU deferida pela JUCERJA, o rodapé e o bloco "Dados da empresa" mostram razão social, CNPJ (70.543.694/0001-99), inscrição estadual (RJ, `ie`) e endereço fiscal. Cada linha continua aparecendo só quando o campo está preenchido, sem rótulo nem placeholder. Não há WhatsApp de suporte cadastrado na loja, então `supportWhatsapp` está vazio.
- Para mudar um dado, edite `src/lib/company.js`, rode `npm test` e `npm run build` e envie o commit para a `main`. Mantenha `fiscalAddress` no formato "rua, número, complemento, bairro, Cidade/UF, CEP xxxxx-xxx": o JSON-LD da home separa rua, cidade, UF e CEP a partir dele e, se o texto estiver em outro formato, publica o endereço inteiro em `streetAddress`.
