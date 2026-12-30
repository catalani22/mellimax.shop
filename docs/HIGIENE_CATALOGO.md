# Higiene do catálogo — títulos, categorias e descrições (Fatia 18 · P4)

Regras aplicadas pelo import (`npm run catalog:import`) em todos os 4.759 produtos. O slug nunca muda: os links já indexados continuam válidos.

## Títulos (`src/lib/titleRules.js`)

Sai do título o que não ajuda o comprador a decidir:

- "cores variadas / múltiplas / sortidas / aleatórias" e listas com 2+ cores ou tamanhos no fim ou no começo ("em cores branco e preto", "P M G GG");
- código interno do anúncio no fim ("(AE-123456)"), exceto quando vem depois de "modelo / ref / código".

Fica o que é informação: cor única, medida ("500ml", "70x140cm"), "16 cores" (quantidade de cores do LED), "vermelha e preta" quando é um só produto bicolor, modelo real.

Título que ficaria curto demais depois da limpeza recebe o título da fonte, limpo e validado (mínimo de 15 caracteres). Título repetido ganha sufixo útil nessa ordem: modelo real → atributo escolhido ("Cor: Preto", "Tamanho: 30cm") → "Opção 2/3…". O código interno nunca é usado como sufixo.

Resultado: 687 títulos alterados (247 listas de cores, 122 "cores variadas", 308 listas de tamanhos/outras, 10 códigos internos), 0 slugs alterados, 0 títulos acima de 150 ou abaixo de 15 caracteres.

## Categorias (`src/lib/categoryRules.js`, `scripts/fix_categories.mjs`, `db/category_overrides.json`)

Uma categoria só muda quando dois sinais concordam:

1. a regra reconhece **uma única família** no título (ex.: relógio, suporte de halter, câmera Wi-Fi) e a categoria atual pertence a outro departamento — contexto de pet, carro e bebê vence a palavra solta ("brinquedo para gatos" é pet, não brinquedo);
2. o Groq (`openai/gpt-oss-120b`), escolhendo entre os 18 departamentos da loja, aponta o mesmo departamento.

Quando o Groq diverge ou não responde, nada muda. As correções confirmadas ficam gravadas em `db/category_overrides.json` e são reaplicadas a cada import (a categoria da fonte é guardada em `sourceCategory`).

Resultado: 410 produtos recategorizados (de 814 propostas da regra: 410 confirmadas e gravadas, 328 com o Groq divergente, 73 não avaliadas por limite de uso do Groq — estas ficam como estão). Exemplos: `AE-0029` → Relógios & Smartwatches, `AE-1184` → Desenho & Organização, `AE-3220` → Automação Tuya & Zigbee, `AE-3222` → Fitness & Ciclismo. `google_product_category` do feed é recalculado a partir da categoria corrigida.

## Descrições

Conteúdo por IA continua valendo quando foi escrito sobre os fatos de antes da normalização das variações (P2) ou da correção de categoria: o import valida contra os fatos antigos (`legacyFacts`) e grava os hashes em `db/content_facts.json` (`fatosLegacy`), para que o otimizador não refaça conteúdo que já está bom.

Nova rodada com `--retry-rejected` sobre os 74 produtos sem conteúdo válido: 36 aceitos, 38 recusados pela validação estrita (título sem relação com o produto, número fora dos fatos, promessa de saúde…).

Resultado: descrição por IA 4.680 → 4.713; recusados 16 → 14; regra determinística 62 → 36 (ficam só quando a IA não passa na validação — nada é inventado).

## Como conferir

- `node --no-warnings --test tests/unit/title-rules.test.mjs tests/unit/category-rules.test.mjs`
- `node scripts/fix_categories.mjs --dry-run` (lista propostas sem gravar)
