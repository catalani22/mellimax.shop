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

### Sprint 1 — Fundação, Vitrine, Catálogo e Google Merchant

1. Bootstrap (Vite + React + Tailwind + wrangler.toml)
2. Schema D1 + importação/higienização do catálogo (2,8x, piso R$ 79,90)
3. Vitrine pública (banner, busca, filtros, cards, paginação)
4. Página do produto + FAQ + Envios
5. Merchant feed, sitemap, robots + deploy Cloudflare/Dynadot

### Sprint 2 — OAuth, Genius e Checkout

6. Autenticação (Google OAuth + e-mail/senha, JWT HttpOnly)
7. Área do Cliente (pedidos, cupons, Genius, compartilhamento)
8. Carrinho + Checkout (CPF, cupom Genius, 5% OFF Pix/Cripto)
9. Mercado Pago (Pix, Cartão, webhook)
10. NOWPayments (Cripto, webhook HMAC)

### Sprint 3 — Admin, Pós-Venda e Auditoria

11. Rota admin oculta (noindex, login separado, Cloudflare Access)
12. Admin — Produtos & Mídia (CRUD, banners no R2)
13. Admin — Pedidos & Envios (fila, SKU AliExpress, rastreio)
14. Admin — Reclamações/Pós-venda + auditoria Genius
15. Auditoria final + ativação do Google Merchant Center

## Desenvolvimento

```bash
npm install
npm run dev
npm run build
npm run catalog:import   # regenera public/data (catálogo + detalhes) a partir das fontes
npm run seo:generate     # regenera merchant-feed.xml, sitemap.xml e robots.txt
```
