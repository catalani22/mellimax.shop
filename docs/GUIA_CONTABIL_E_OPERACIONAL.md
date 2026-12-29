# Guia contábil e operacional — MeLLi Max Shop

Este guia descreve como o dinheiro e os pedidos passam pela loja, quais e-mails saem em cada etapa e como fechar o mês para o contador. Tudo acontece dentro do painel `/painel-mx` (acesso restrito pela chave de acesso).

## 1. Fechamento contábil mensal

Painel › aba **Contábil** › escolha o mês de competência › **Baixar fechamento-AAAA-MM.zip**.

O painel mostra o resumo do mês na tela (pedidos pagos, total pago, estornos, cancelamentos e receita líquida) e o pacote traz cinco arquivos:

| Arquivo | Conteúdo |
| --- | --- |
| `README.txt` | Totais do período, resumo por meio de pagamento e os critérios usados |
| `resumo-por-meio.csv` | Consolidado por meio de pagamento (Pix, InfinitePay, cripto) |
| `pedidos-pagos.csv` | Um pedido pago por linha: data, meio, situação, subtotal, descontos, total, transação, cliente e endereço |
| `itens-pagos.csv` | Um produto por linha com SKU, variação, quantidade e valores |
| `cancelamentos-estornos.csv` | Pedidos cancelados sem pagamento e estornos feitos no período |

Critérios:

1. Entra o pedido cujo pagamento foi confirmado dentro do mês, no fuso de Brasília.
2. O total de cada pedido já tem os descontos deduzidos e não inclui frete (o frete é gratuito para todo o Brasil).
3. Para o Simples Nacional, a receita bruta do período é o total pago menos os estornos ocorridos no próprio período.
4. Estorno é a devolução de um pedido que já tinha sido pago; cancelamento é o pedido anulado antes do pagamento e não movimenta o caixa.
5. As taxas das operadoras (Cora, InfinitePay e NOWPayments) ficam nos extratos de cada uma e não entram no pacote.

Os CSV usam ponto e vírgula como separador, valores em reais com vírgula decimal e estão prontos para abrir no Excel.

## 2. Fluxos de pagamento

| Meio | Como o pedido é confirmado | E-mail para o cliente |
| --- | --- | --- |
| Pix (Cora) | Você confere o extrato da conta Cora e clica em **Confirmar Pagamento** no painel | "Pagamento confirmado" |
| Cartão ou Pix (InfinitePay) | Automático pelo aviso da InfinitePay, conferido de novo no `payment_check`; a volta do cliente também confirma; há confirmação manual no painel | "Pagamento confirmado" |
| Criptomoedas (NOWPayments) | Automático pelo aviso assinado da NOWPayments | "Pagamento confirmado" |

Regras que valem para todos os meios:

- O pedido nasce como **Aguardando pagamento** e só vira **Pago** quando o dinheiro é confirmado. Nada é separado antes disso.
- A confirmação é registrada uma única vez: avisos repetidos não geram segunda baixa nem segundo e-mail.
- **Cancelar** só existe para pedidos aguardando pagamento (nada foi cobrado).
- **Estorno**: devolva o valor primeiro no painel da operadora (Cora, InfinitePay ou NOWPayments) e depois clique em **Registrar estorno** no card do pedido. O pedido passa a **Cancelado** com situação **Pagamento estornado**, o cliente recebe o e-mail "Estorno confirmado" e o valor entra no fechamento do mês.
- **Entrega**: depois de salvar o envio com o código de rastreio, use **Marcar como entregue** quando a transportadora confirmar a entrega.

## 3. E-mails enviados em cada etapa

Todos saem de `pedidos@mellimax.shop` com resposta para `suporte@mellimax.shop`.

| Etapa | Para quem | Assunto |
| --- | --- | --- |
| Conta criada | cliente | Sua conta MeLLi Max Shop está pronta |
| Pedido criado | cliente | Recebemos seu pedido nº … |
| Pedido criado | cópia interna (`pedidos@`) | Novo pedido · Pedido nº … |
| Pagamento confirmado | cliente | Pagamento confirmado · Pedido nº … |
| Pagamento confirmado | cópia interna (`pedidos@`) | Pagamento confirmado · Pedido nº … |
| Pedido enviado | cliente | Seu pedido nº … está a caminho (com rastreio e link da transportadora) |
| Pedido cancelado antes do pagamento | cliente | Pedido nº … cancelado (avisa que nada foi cobrado) |
| Estorno | cliente | Estorno confirmado · Pedido nº … |
| Chamado aberto pelo cliente | cópia interna (`pedidos@`) | Novo chamado #… |
| Resposta da loja no chamado | cliente | Respondemos seu chamado #… |
| Pedido entregue | cliente | Como foi seu pedido nº …? (link para avaliar os produtos) |
| Redefinição de senha | cliente | Crie uma nova senha para sua conta (link válido por 30 minutos) |
| Senha alterada ou redefinida | cliente | Sua senha MeLLi Max Shop foi alterada |

Se o envio falhar, o pedido ou o chamado segue normalmente e o erro fica registrado no log da função.

## 4. Chamados de pós-venda

O cliente abre um chamado na página do pedido (seção **Ajuda com este pedido**), escolhe o assunto e descreve o problema. Você recebe uma cópia interna por e-mail e responde na aba **Chamados** do painel. A resposta vai por e-mail para o cliente e fica visível na página do pedido. Cada cliente pode ter até 5 chamados abertos ao mesmo tempo.

## 5. Como os clientes nos encontraram

Depois do checkout, a página do pedido pergunta, de forma opcional, como o cliente chegou à loja (Google, ChatGPT / IA, Instagram, Facebook, TikTok, Búzios FM, Indicação ou Outro). O painel mostra, no card **Como os clientes nos encontraram**, quantos pedidos pagos e quanto de receita vieram de cada resposta. A primeira resposta é a que vale.

## 5.1 Avaliações de quem comprou

Quando você marca um pedido como entregue (aba Pedidos › card do pedido), o cliente recebe o e-mail "Como foi seu pedido?" com um link pessoal. Importados e pedidos sem marcação recebem o mesmo e-mail automaticamente 10 dias (estoque no Brasil) ou 26 dias (importados) depois do envio. O link vale por 30 dias e permite uma avaliação por produto.

- Só quem comprou avalia: o link é assinado e amarrado ao pedido.
- Tudo passa por um filtro automático de spam e é publicado na hora na página do produto.
- Aba **Avaliações** do painel: total, média, publicadas e aguardando. **Pausar coleta** é o botão de emergência: para de enviar e-mails e segura o que chegar até você publicar.
- A nota que aparece no produto e no Google (JSON-LD) sai só de avaliações reais; sem avaliação, nenhuma nota é exibida.

## 5.2 Privacidade e medição

A loja não vende dados e não usa cookies de propaganda. Desde 23/12 a página inicial carrega o Google Tag Manager (com um código de GA4) para medição de visitas. A página `/privacidade` ainda precisa citar essa medição, ou o trecho deve ser removido do `index.html` — decisão registrada em `docs/FATIA_18_CHECKLIST.md`.

## 6. Rotina de despacho

1. Aba **Pedidos** › fila **Para enviar**.
2. Confira os dados de quem recebe e abra o link do fornecedor em cada produto.
3. Marque as quatro conferências, informe o código de rastreio e a transportadora e salve o envio. O cliente recebe o e-mail com o rastreio.
4. Quando a transportadora confirmar a entrega, clique em **Marcar como entregue**.

## 7. O que fica fora do sistema

- Frete: gratuito para o cliente; o custo de envio é lançado pela contabilidade fora da loja.
- Taxas das operadoras: consulte os extratos de Cora, InfinitePay e NOWPayments.
- Impostos: o fechamento entrega a receita bruta por período; o cálculo do Simples Nacional é feito pelo contador.
