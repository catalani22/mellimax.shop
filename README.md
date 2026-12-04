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
npm run catalog:import   # regenera public/data (catálogo + detalhes) e roda seo:generate
npm run seo:generate     # regenera merchant-feed.xml, sitemap.xml e robots.txt
npm test                 # testes da API no Node, com D1 simulado
npm run test:e2e         # Chrome headless contra o build, servido pelo wrangler pages dev (D1 zerado a cada suíte)
```

O D1 local usa `wrangler.local.toml` (somente para `wrangler d1 execute`). Em produção, o banco é o bloco `[[d1_databases]]` do `wrangler.toml`, com o `database_id` real, e o schema é aplicado com `npx wrangler d1 execute mellimax-shop-db --remote --file=db/schema.sql` e depois `--file=db/seed_products.sql`. Bancos criados com o schema de uma fatia anterior recebem `db/migrations/*.sql` (um arquivo por fatia, na ordem); banco novo usa só `db/schema.sql`.

Variáveis do Cloudflare Pages usadas pelas Functions:

- `AUTH_SECRET`: obrigatória, com 32 caracteres aleatórios ou mais; assina a sessão e o hash de senha. Trocar esse valor invalida todas as sessões e todas as senhas, então guarde uma cópia fora do repositório.
- `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`: opcionais; sem elas o botão do Google fica oculto. Redirect autorizado: `https://mellimax.shop/api/auth/google/callback`.

## Deploy

O projeto `mellimax-shop` no Cloudflare Pages está conectado ao GitHub. Cada push para `main` entra automaticamente em produção em `https://mellimax.shop`; as outras branches ganham um endereço de preview (`<branch>.mellimax-shop.pages.dev`). Um build que falha não troca a versão que está no ar, e o `fail_open` do projeto mantém as páginas estáticas no ar mesmo quando uma Function dá erro.

- `public/_routes.json` faz só `/api/*` passar pelas Functions; todo o resto é servido como arquivo estático.
- `melimax.shop` (grafia com um L) redireciona 301 para `mellimax.shop`.
- Sem o binding `DB`, as rotas que precisam do banco respondem 503 com aviso; o resto da loja funciona normalmente.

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

Endpoints em `functions/api/genius/`: `POST /track-click` (público; 1 clique por IP, aparelho e código a cada 24 h, teto de 50 por IP por dia), `POST /share` (inicia o fluxo), `POST /share/complete` (conclui), `GET /summary` e `POST /validate-coupon`; estes quatro exigem login. `validate-coupon` não gasta o cupom: cada pedido pago registra um uso por meio de `burnCoupon()` em `functions/api/_lib/genius.js`.

Registro para auditoria: `share_flows` guarda o início e a conclusão de cada compartilhamento; `coupon_events` guarda emissão, renovação, substituição, validação, uso e expiração de cupons.

`SHARE_MIN_SECONDS` é opcional. Em produção fica o padrão de 12 segundos; os testes e2e usam 2.
