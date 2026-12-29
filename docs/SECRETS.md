# Segredos e variáveis de ambiente

Regra geral: nenhum valor de segredo entra no repositório, em log, em commit ou no chat. Este documento lista **só os nomes**, para onde cada um vai e onde se obtém.

## Onde cada coisa roda

| Onde | O que recebe |
| --- | --- |
| **Cloudflare Pages → projeto `mellimax-shop` → Settings → Variables and Secrets** | segredos da aplicação (tabela abaixo), em **Production** e **Preview** conforme a coluna "Ambiente" |
| **Bindings do `wrangler.toml`** | `DB` (D1 `mellimax-shop-db`), `MEDIA` (R2 `mellimax-shop-media`) e `ASSETS` — não são segredos |
| **Máquina do dono: `/home/netuno/.config/mellimax-shop/`** | cópias locais usadas pelos scripts (`scripts/migrate.mjs --remote`, `scripts/apply_sync.mjs --remote`, `wrangler r2 …`) |

Os scripts locais leem os arquivos com `node --env-file=<arquivo>`. Nunca use `source` nem imprima o conteúdo.

## Segredos da aplicação (Cloudflare Pages)

| Nome | Para quê | Ambiente | Onde obter |
| --- | --- | --- | --- |
| `AUTH_SECRET` | assinatura da sessão, tokens de redefinição de senha e do link de avaliação (`functions/api/_lib/auth.js`) | Production **e** Preview | gerar uma vez com `openssl rand -base64 48`; trocar desloga todo mundo e invalida os links de avaliação em aberto |
| `ADMIN_SECRET_TOKEN` | acesso ao `/painel-mx` (`functions/api/admin/_middleware.js`) | Production **e** Preview | frase longe e aleatória, escolhida pelo dono |
| `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` | login com Google (`functions/api/auth/google/`) | Production **e** Preview | Google Cloud Console → APIs e serviços → Credenciais → ID do cliente OAuth; redirect autorizado: `https://mellimax.shop/api/auth/google/callback` (e o endereço `.pages.dev` para Preview) |
| `RESEND_API_KEY` | e-mails transacionais (`functions/api/_lib/mail.js`): boas-vindas, pedido, pagamento, envio, avaliação, chamados, senha | Production **e** Preview | resend.com → API Keys; domínio de envio `mellimax.shop` verificado com os registros SPF e DKIM que a Resend informa |
| `NOWPAYMENTS_API_KEY` | cartão e cripto (`functions/api/payments.js`, IPN em `/api/webhooks/nowpayments`) | Production **e** Preview | nowpayments.io → API keys; IPN configurado para `https://mellimax.shop/api/webhooks/nowpayments` |
| `INFINITEPAY_HANDLE` | identificador da loja no InfinitePay (não é segredo; sem ele o cartão/Pix do InfinitePay aparece desligado em `/api/payments`) | Production **e** Preview | painel do InfinitePay → Checkout → slug da loja |
| `CORA_PIX_KEY` | Pix Cora (`functions/api/payments.js`, `functions/api/webhooks/infinitepay.js`) | Production **e** Preview | painel Cora Empresas → API |
| `GROQ_API_1`, `GROQ_API_2`, `GROQ_API_3` | IA do painel: Blog & SEO em 1 clique (`functions/api/admin/blog.js`) e ajuda de conteúdo (`src/lib/groqEngine.js`, modelo `openai/gpt-oss-120b`) | **só Production** | console.groq.com → API Keys. Sem chave, Preview fica determinístico: gera nada por IA e avisa no painel ("sem chave neste ambiente") |

Sem `RESEND_API_KEY` a loja segue funcionando e registra o e-mail que deixaria de sair (por isso a ausência pode passar despercebida — confira após qualquer troca de variáveis).

## Variáveis só da máquina local (nunca no Pages)

| Nome | Para quê |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` (em `cloudflare.env`) | migrations e `apply_sync` remotos, upload de recortes para o R2 (`wrangler … --remote`). Escopo: D1 edit, R2 edit e Pages read da conta |
| `GROQ_KEYS_FILE` | caminho do `groq.env` (`GROQ_API_1..3`) para `scripts/optimize_content.mjs` e `scripts/generate_daily_posts.mjs` |
| `GROQ_API_BASE`, `GROQ_SUITES`, `MAIL_SUITES`, `E2E_ONLY`, `E2E_VERBOSE`, `E2E_SHOTS` | apenas dos testes E2E (`tests/e2e/run.mjs`) |
| `CATALOG_SRC_DIR`, `CATALOG_REJECTED_FILE`, `CATALOG_ENRICHMENT_FILE`, `CATALOG_CN_FILES`, `CATALOG_CHINA_FILE`, `BRAND_ASSETS_DIR` | `scripts/import_catalog.mjs` (têm padrão; só mudar se as fontes mudarem de lugar) |

## Arquivos locais

| Arquivo | Contém |
| --- | --- |
| `cloudflare.env` | `CLOUDFLARE_API_TOKEN` |
| `prod.env` | `AUTH_SECRET`, `ADMIN_SECRET_TOKEN` |
| `payments.env` | `NOWPAYMENTS_API_KEY`, `CORA_PIX_KEY` |
| `groq.env` | `GROQ_API_1`, `GROQ_API_2`, `GROQ_API_3` |

Permissão recomendada: `chmod 600` nos arquivos e `chmod 700` na pasta. `RESEND_API_KEY` e as credenciais do Google existem só no painel da Cloudflare.

## Checklist depois de qualquer troca

1. `node --env-file=…/cloudflare.env scripts/migrate.mjs --remote` deve dizer "nada pendente".
2. Fazer um pedido de teste e confirmar o e-mail de "pedido recebido".
3. Abrir o `/painel-mx` e a aba Blog & SEO: "Groq: 3 chave(s) pronta(s)".
