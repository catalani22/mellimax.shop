// Famílias de produto por palavra-chave no título e a categoria da loja que combina com cada uma. Servem para
// auditar desvios claros de categoria (ex.: relógio classificado em Informática); a proposta só é aplicada
// quando o título bate com uma única família e a validação confirma.
export const FAMILY_RULES = Object.freeze([
  { category: "Periféricos Gamer", pattern: /\b(gamer|teclado mec[aâ]nico|mouse ?pad|mouse com fio|mouse sem fio|headset gamer|suporte de monitor|cadeira gamer|controle para ?pc|joystick)\b/i },
  { category: "Relógios & Smartwatches", pattern: /\b(rel[oó]gios?|smartwatches?|smart ?watch|pulseira inteligente)\b/i },
  { category: "Áudio & Carregamento", pattern: /\b(fones? de ouvido|earbuds?|earphone|headphones?|headsets?|alto[- ]falantes?|caixa de som|soundbar|microfone|carregador|adaptador|extens[ãa]o|cabo usb|cabo type[- ]c|hub usb|power bank|banco de energia|dap|amplificador)\b/i },
  { category: "Automação Tuya & Zigbee", pattern: /\b(c[âa]mera (de seguran[çc]a|externa|wi-?fi|dome|bullet|ip)|fechadura (digital|eletr[ôo]nica)|campainha ( inteligente|com c[âa]mera|video)|v[ií]deo porteiro|videporteiro|sensor de movimento|tomada inteligente|l[âa]mpada inteligente|interruptor inteligente|alarme|central de alarme|rob[oô] aspirador|assistant|controle remoto universal|roteador|repetidor wi-?fi|chaveiro localizador|rastreador gps|air tag|aixa)\b/i },
  { category: "LED & Luminárias", pattern: /\b(lumin[áa]rias?|l[âa]mpadas?|led|fita de led|spot|arandelas?|lustres?|pendentes?|abajur|toch[eê]iro|refletor)\b/i },
  { category: "Fitness & Ciclismo", pattern: /\b(halteres?|halter|pesos? (de |para )?(muscula[çc][ãa]o|academia|treino)|academia|muscula[çc][ãa]o|esteira|bicicleta|spinning|yoga|pilates|corda de pular|el[áa]sticos? de (exerc[íi]cio|resist[êe]ncia)|faixa de resist[êe]ncia|treino|fitness|supino|barra de exerc[íi]cio|polichinelo|medidor de press[ãa]o|monitor card[íi]aco|bike|capacete)\b/i },
  { category: "Desenho & Organização", pattern: /\b(papel (de embrulho|adesivo|cartolina|kraft|de seda|fantasia)|cartolina|canetas?|canetinhas?|l[áa]pis|lapiseira|marcadores?|cadernos?|tesoura|cola|apontador|estojo|borracha|giz de cera|tinta|pincel|aquarela|desenho|colorir|quadro branco|quadro de corti[çc]a|organizador|clips|grampeador|fita adesiva|fita crepe|carimbos?|régua|cola)\b/i },
  { category: "Mochilas & Bagagem", pattern: /\b(mochilas?|malas?|bolsas? de (viagem|ombro|transpass)|necessaires?|bagagem|organizador de (viagem|malas?)|almofada de (viagem|pesco[çc]o)|adaptador de viagem|porta[- ]passaporte|carteiras de viagem|tags? de bagagem|cadenas?|cinto de bagagem)\b/i },
  { category: "Higiene & Alimentação Pet", pattern: /\b(para (cachorro|c[ãa]es|gato|gatos|pets?)|pet ?shop|cachorros?|gatinhos?|gatos?|aqu[áa]rios?|peixes?|hamsters?|p[áa]ssaros?|gaiolas?|arranhador|brinquedo para (cachorro|gato)|ra[çc][ãa]o|comedouro|bebedouro|coleira|guia para (cachorro|gato)|tapete higi[êe]nico|caixa de areia|transportadora de (pet|cachorro|gato))\b/i },
  { category: "Acessórios Automotivos", pattern: /\b(automotiv[oa]s?|para (carro|carros|moto|motos|ve[íi]culos?)|do carro|da moto|carros?|motos?|pneus?|parabrisa|retrovisor|bancada de carro|suporte celular para carro|carregador de carro|inox para carro|lava[- ]jato|aspirador de carro|encosto de carro|tapete de carro|volante|h[éé]lices?|[óo]leo de motor|aditivo|capa de carro|antena|cameras? de r[ée]|dvr)\b/i },
  { category: "Camping & Jardim", pattern: /\b(camping|acampamento|tendas?|lanternas?|camping gas|buqu[êe]s?|buque|flores? artificiais|vasos? de (planta|flores)|plantio|jardim|jardineira|regador|mangueira de jardim|cortador de grama|poda|tesoura de poda|churrasqueira|churrasco|utens[íi]lios? de churrasco|rede de descansar|guarda[- ]chuva|repelente|mosquiteiro|saco de dormir|isqueiro|machadinha|p[áa]|picareta|bolsa t[ée]rmica|geladeira port[áa]til|garrafa t[ée]rmica)\b/i },
  { category: "Barista & Café Especial", pattern: /\b(caf[ée]|cafeteiras?|moedores? de caf[ée]|prensa francesa|coador|filtros? de caf[ée]|capsulas? de caf[ée]|barista|expresso|aeropress|moka|bule)\b/i },
  { category: "Educativos & Maternidade", pattern: /\b(beb[êe]s?|maternidade|fraldas?|chupetas?|ber[çc]os?|carrinhos? de beb[êe]|amamenta[çc][ãa]o|mamadeiras?|brinquedos?|quebra[- ]cabe[çc]as?|blocos? de montar|montessori|pel[úu]cias?|bonecas?|carrinhos? de brinquedo|pi[ãa]o|estrela|bexigas?|massinha|pintura facial|pijama infantil|bolsa maternidade)\b/i },
  { category: "Cuidados Pessoais", pattern: /\b(maquiagem|batom|base l[ií]quida|p[oó] facial|delineador|m[áa]scara de c[ií]lios|escova de cabelo|secador de cabelo|prancha|chapinha|modelador de cabelo|barbear|barbeador|depila[çc][ãa]o|l[ií]quida? removedor|creme|s[ée]rum|perfume|desodorante|unhas?|lixadeira de unha|esmalte|cortador de unha|limpeza facial|esponja de banho|toalha de banho|spa|massagem|umidificador de ar|aparelho de press[ãa]o)\b/i },
  { category: "Ferramentas de Precisão", pattern: /\b(parafusos?|furadeiras?|parafusadeiras?|chaves? (de fenda|phillips|de boca|allen|catraca)|mult[íi]metros?|solda|ferro de solda|alicates?|serras?|fita m[ée]trica|trena|n[íi]veis? a laser|esmerilhadeira|marteles?|brocas?|buchas?|ep[oó]xi|cola quente|chicote|bits? de parafus|limas?|formões?|serrote|torqu[eí]metro|corte|grafite)\b/i },
  { category: "Óculos & Carteiras", pattern: /\b([óo]culos (de sol|grau|prote[çc][ãa]o)|carteiras?|bolsas? femininas?|bolsas? de couro|cintos?|bon[ée]s?|chap[ée]us?|meias?|camisetas?|jaquetas?|m[áa]scaras? de tecido|len[çc]os?|pingentes?|brincos?|colares?|aneis?|pulseiras? de (couro|a[çc]o)|cordões?|babadores?|toalhinhas?)\b/i },
]);

// Famílias que batem no título, com a posição da primeira palavra-chave de cada uma.
export function titleFamilies(title) {
  const text = String(title ?? "");
  return FAMILY_RULES.map((rule) => ({ rule, index: text.search(rule.pattern) })).filter((item) => item.index >= 0);
}

// Categoria sugerida para um título cujo departamento atual é outro. Vale só quando uma família ganha sozinha
// (a palavra-chave mais próxima do começo do título, sem empate) e o departamento é realmente diferente.
// Contexto forte no título decide antes da posição: produto para pet, para carro ou para bebê é da família do contexto.
const CONTEXTS = Object.freeze([
  { category: "Higiene & Alimentação Pet", pattern: /\b(para (cachorros?|c[ãa]es|gatos?|pets?)|(cachorros?|gatos?|cães) (e|ou) gatos?|de (cachorro|gato|cão)|pet ?dog|pet ?cat)\b/i },
  { category: "Acessórios Automotivos", pattern: /\b(automotiv[oa]s?|de (carro|carros|moto|motos)|do carro|da moto|para (carro|carros|moto|motos|ve[íi]culo)|ve[íi]culos?)\b/i },
  { category: "Educativos & Maternidade", pattern: /\b(para beb[êe]s?|de beb[êe]|do beb[êe]|beb[êe]s?|maternidade|amamenta[çc][ãa]o)\b/i },
]);

export function suggestedCategory(title, currentCategory, departmentOf) {
  const families = titleFamilies(title);
  if (!families.length) return "";
  const sorted = [...families].sort((a, b) => a.index - b.index);
  const context = CONTEXTS.find((item) => item.pattern.test(String(title ?? "")) && families.some((family) => family.rule.category === item.category));
  if (!context && families.length > 1 && sorted[0].index === sorted[1].index) return "";
  const winner = context ? context.category : sorted[0].rule.category;
  const current = String(currentCategory ?? "");
  if (typeof departmentOf === "function" ? departmentOf(current).id === departmentOf(winner).id : current === winner) return "";
  return winner;
}
