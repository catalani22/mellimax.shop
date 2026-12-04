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
npm run test:e2e         # Chrome headless contra o build, servido pelo wrangler pages dev
```

O D1 local usa `wrangler.local.toml` (somente para `wrangler d1 execute`). Em produção, o banco é o bloco `[[d1_databases]]` do `wrangler.toml`, com o `database_id` real, e o schema é aplicado com `npx wrangler d1 execute mellimax-shop-db --remote --file=db/schema.sql`.

Variáveis do Cloudflare Pages usadas pelas Functions:

- `AUTH_SECRET`: obrigatória, com 32 caracteres aleatórios ou mais; assina a sessão e o hash de senha.
- `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`: opcionais; sem elas o botão do Google fica oculto. Redirect autorizado: `https://mellimax.shop/api/auth/google/callback`.
