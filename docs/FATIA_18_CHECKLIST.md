# FATIA 18 — Checklist: o que ficou real e o que resta

Estado em 29/12/2026, produção `mellimax.shop` no commit `cebdb15` (branch `fatia-17` = `main`). Relatório consolidado: `audit_out/final/audit_report.json`.

## O que ficou real (em produção e testado)

| Card | Entrega | Onde comprovar |
| --- | --- | --- |
| Polimento | checkout com pagamentos na lateral, hero amarelo-azul em loop, ícones sociais | `/checkout`, home |
| Dados | preço da China com custo alto, catálogo com 4.759 produtos, variações no D1, auditoria do feed | `scripts/audit_feed.mjs`, `audit_out/` |
| C1 | títulos e descrições por IA validados pelos fatos (4 rodadas, 1.226 produtos na última) | `scripts/optimize_content.mjs`, `db/content_overrides.json` |
| C2 | variações reais na página do produto, carrinho, checkout e pedidos | produto com cor/tamanho, `orders` |
| C3 | e-mails transacionais pela Resend + redefinição e troca de senha | `functions/api/_lib/mail.js` |
| C4 | HTML inicial por produto e por post (title, OG, canonical, JSON-LD, conteúdo legível), 404 real, arquivos GEO (`/ai-info`, `/llms.txt`) | HTML cru de qualquer `/produto/…` |
| C5 | páginas legais reais `/privacidade`, `/termos`, `/contato` com razão social e CNPJ | rodapé |
| C6 | "Como nos encontrou?" no pós-checkout, Fechamento Contábil mensal (zip), estorno, entrega e chamados de pós-venda com e-mails | abas do `/painel-mx` |
| C7 | Blog GEO em 1 clique (IA no servidor, posts no D1) + IndexNow | aba Blog & SEO |
| C8 | avaliações de quem comprou: e-mail com link pessoal depois da entrega, filtro antispam, publicação automática, kill-switch, nota no produto e no JSON-LD só quando existe avaliação real | aba Avaliações, `/avaliar/<token>` |
| C9 | Merchant: descrição do feed = ficha do produto (antes era só o título em 100% dos itens), atributos de vestuário quando a fonte informa, exclusão explícita do item de arma, **256 capas trocadas ou recortadas** (203 trocadas por imagem limpa do mesmo produto, 53 recortadas e hospedadas em `/media/products/`), feed só com imagens limpas | `scripts/audit_feed.mjs`, `db/image_overrides.json`, `scripts/image_hygiene.py` |

Validação: 328 testes unitários/de API, build do frontend ok e **E2E completo 583/583 nas 14 suítes**. Em 29/12 rodou um teste de ponta a ponta em produção com usuário de teste (removido ao final): pedido criado nos três meios de pagamento, cancelamento, confirmação de pagamento, envio, entrega, e-mail e link de avaliação, publicação, nota no HTML cru e ocultação no painel — tudo passou. Você deve ter recebido em `suporte@mellimax.shop` cerca de 10 e-mails desse teste (assuntos "Recebemos seu pedido", "Pagamento confirmado", "Pedido enviado", "Como foi seu pedido", "Pedido cancelado" e o de boas-vindas); a entrega em si só dá para confirmar na caixa de entrada.

## Merchant Center — o que esperar

- O feed em `https://mellimax.shop/merchant-feed.xml` tem 4.759 itens, todos com imagem e descrição.
- "Deturpação" foi resolvida em 23/12. As 1.091 marcações de **sobreposição promocional na imagem** (export de 24/12) receberam correção em 256 itens; os demais ~835 são fotos com texto dentro da própria imagem ou fundo colorido, sem imagem limpa alternativa na fonte. Eles continuam reprovados até o fornecedor ter outra foto — são as "raras exceções".
- Cor, gênero, idade e tamanho ausentes: o feed já informa quando o título ou a ficha trazem o dado; o resto depende de a fonte ter a informação.
- Rebaixamentos somem quando o Merchant reprocessa o feed: normalmente em 24–72 h; para antecipar, em Merchant Center → Produtos → Feeds → "Buscar agora" (Re-fetch).

## Ações do dono (a loja não consegue fazer sozinha)

1. **Política de devolução e reembolso no Merchant Center** (Configurações → Política de devolução e reembolso). Sem isso a "Qualidade da loja" fica "sem índice".
2. **Privacidade × medição**: desde 23/12 o `index.html` carrega o Google Tag Manager (`GTM-N3MPZJGZ`) com um config de GA4 (`G-G9PB7N7TJ6`), inserido fora desta fatia. A página `/privacidade` ainda afirma que o site não usa scripts de terceiros. Decidir: (a) manter a medição e reescrever o item de cookies/medição da página e do `/termos` (mais um aviso de cookies simples), ou (b) remover o trecho do GTM do `index.html`. Até decidir, os dois textos estão contraditórios entre si.
3. **DMARC**: publicar um registro `TXT _dmarc.mellimax.shop = "v=DMC1; p=none; rua=mailto:…"` (começar em `p=none`) depois de confirmar SPF/DKIM da Resend no DNS.
4. **301 de `www` para sem `www`**: o aplicativo já redireciona; falta o redirect na zona da Cloudflare (Regras → Redirect Rules), para onde o token usado pela automação não tem permissão.
5. **E-mails do Google Search Console**: revisar os avisos que chegam; as correções de canonical, 404 real e conteúdo no HTML inicial desta fatia tendem a eliminá-los nas próximas rastreagens.
6. **Blog**: o botão "Gerar artigo" da aba Blog & SEO é manual. Se quiser frequência diária, agendar `npm run blog:daily` (com `GROQ_KEYS_FILE` apontando para o `groq.env`) ou definir um cron.

## Pendências técnicas conhecidas (próxima fatia)

- Cadastro feito pelo Google não recebe e-mail de boas-vindas.
- O pagamento de um pedido real (Pix pago de fato, cartão aprovado, cripto confirmada e os webhooks correspondentes) não é testável por automação; fazer uma compra pequena real na abertura e estornar em seguida.
- Recortes de imagem são heurísticos (sem modelo de visão): revisar visualmente os 53 recortes e os itens de maior venda.
- `scripts/image_hygiene.py` depende de Pillow e numpy na máquina local; rodar de novo a cada novo export de problemas do Merchant (`--issues <csv>`).
- GA4, Google Ads e consent mode: fora de escopo por decisão do dono (opcionais).

## Mapa rápido

- Feed: `scripts/generate_seo.mjs` (`buildFeed`), `src/lib/feedAttributes.js`, `db/feed_exclusions.json`, `db/image_overrides.json`.
- Avaliações: `functions/api/_lib/reviews.js`, `functions/api/reviews/[token].js`, `src/pages/ReviewOrder.jsx`.
- Segredos: `docs/SECRETS.md`.
