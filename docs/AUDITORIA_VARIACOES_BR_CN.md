# Auditoria das variações — Brasil e China (Fatia 18, P2)

Gerada em 29/12/2026 a partir do catálogo publicado. Números "antes" vêm do catálogo da Fatia 17 (`369f20e`) e "depois" do catálogo regenerado com `src/lib/variantRules.js`. O JSON bruto do estado final está em `audit_out/variacoes_p2.json`.

## Resumo

| Indicador | Antes | Depois |
| --- | --- | --- |
| Produtos com seletor de variações (ativo) | 3.467 | 3.049 |
| Produtos com combinações de SKU mapeadas | 2.960 | 2.919 |
| Opções de variação no total | 19.920 | 18.718 |
| Atributos chamados `Cor` com valor que não é cor | 621 | 0 |
| Valores duplicados sem diferenciar maiúsculas/acentos | 394 | 0 |
| Opções repetidas depois da deduplicação | 1.149 | 0 |
| Produtos com "variação" de uma opção só (ou só SKU sintético) | 418 | 0 |
| Kits multi-quantidade com preço próprio | 0 | 94 |
| Opções com preço próprio | 0 | 94 |
| Custo do fornecedor vazando nas variações | 0 | 0 |

## Por origem

| Origem | Produtos | Com variações antes → depois | Opções antes → depois | `Cor` errado antes → depois | Duplicados antes → depois | Kits com preço |
| --- | --- | --- | --- | --- | --- | --- |
| Brasil (Selo Verde) | 1.483 | 248 → 246 | 987 → 961 | 99 → 0 | 2 → 0 | 75 |
| China (Selo Vermelho) | 3.276 | 3.219 → 2.803 | 18.933 → 17.757 | 522 → 0 | 392 → 0 | 19 |

## O que mudou

1. **Deduplicação sem diferenciar maiúsculas e acentos.** `CN-1005006782834665` tinha `Cor: ["white G964A", "White", "White G964A", "White g964a"]` e quatro opções (`OPT-1` a `OPT-4`); agora tem `Cor: ["White G964A", "White"]` e duas opções. Entre as grafias do mesmo valor fica a que começa com maiúscula.
2. **Rótulo semântico.** `Cor:` só continua sendo `Cor:` quando os valores são cores (ex.: `AE-1184-1005012991711586`, "Kit 20 Branco", "Kit 20 Amarelo"...). Valores de quantidade viraram `Quantidade:` (86 atributos; ex.: `AE-0778-1005013294712449`, antes "Cor: 1/2/3 unidades"), tamanhos viraram `Tamanho:` (293), voltagem `Voltagem:` (14) e códigos de modelo `Opção:` (463) ou `Modelo:` (19). Nomes em inglês (`Bearing`, `Prescription`, `Source`, `Switch / Modelo`, `Pacote / Kit`) foram traduzidos; quando dois atributos differentes cairiam no mesmo rótulo, o segundo mantém o nome original.
3. **Sem variação real sai do catálogo.** 418 produtos tinham um "seletor" com uma única opção (na maioria com SKU sintético `OPT-N`); eles agora não reservam seletor e caem no campo de observação do produto.
4. **Preço do kit multi-quantidade** (quando a fonte não tem custo por SKU): 1 unidade = preço de tabela; 2 unidades = +35%; 3 unidades = +70%; cada unidade seguinte +35%; sempre terminando em `,90` e nunca abaixo de R$ 79,90. Exemplo: `AE-0778-1005013294712449` a R$ 79,90 → 2 unidades R$ 107,90 → 3 unidades R$ 135,90. O preço aparece no seletor, vai para o carrinho, para o checkout, para o Pix/Cripto (5% OFF sobre ele) e é o que o servidor cobra em `/api/orders` (linha com rótulo que não existe no produto cai no preço base e devolve 409 se o subtotal não bater).
5. **Preço real por variação:** a fonte do Brasil (`fornecedor_datahub_enrichment.json`) traz `preco_custo_brl` por variação, mas em todos os 494 produtos com variações o custo é o mesmo entre as opções daquele produto; por isso nenhuma opção recebeu preço por custo nesta rodada. A regra está pronta em `priceVariants()` e passa a valer sozinha quando a fonte trouxer custos distintos.

## Onde está

- Regras: `src/lib/variantRules.js` (deduplicação, rótulos, quantidade, preço) e `src/lib/pricing.js` (`packPrice`).
- Aplicação no catálogo: `scripts/import_catalog.mjs` (`addProduct`), com as estatísticas impressas no `npm run catalog:import`.
- Loja: `src/lib/variants.js` (`optionLabel`, `variantPrice`, preço em `resolveVariant`), `src/lib/cart.js`, `src/pages/Product.jsx`.
- Servidor: `functions/api/_lib/orders.js` (`priceItems` lê `variants_json`).
- Testes: `tests/unit/variant-rules.test.mjs`, `tests/unit/cart.test.mjs`, `tests/api/order-variants.test.mjs`, `tests/unit/variants.test.mjs`.
- Auditoria reproduzível: `node scripts/audit_variants.mjs --data <pasta public/data>`.
