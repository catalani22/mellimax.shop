import { COMPANY, formatCnpj, supportContacts } from "../../../src/lib/company.js";
import { formatBRL } from "../../../src/lib/format.js";
import { STORE } from "../../../src/lib/store.js";
import { DISCOUNTS } from "../../../src/lib/geniusRules.js";
import { requestOrigin } from "./payments.js";

export const MAIL_FROM = `${COMPANY.brandName} <pedidos@mellimax.shop>`;
export const MAIL_REPLY_TO = COMPANY.supportEmail;
export const MAIL_INTERNAL = "pedidos@mellimax.shop";
export const RESEND_ENDPOINT = "https://api.resend.com/emails";
export const RESET_MINUTES = 30;
const TIMEOUT_MS = 10000;
const INSTALLMENTS = 12;
const COLORS = { navy: "#012B82", text: "#282F6F", blue: "#0F6AFD", yellow: "#FCE719", soft: "#F5F6FA", line: "#E5E7EB", highlight: "#FFFDF0" };
const PAYMENT_LABELS = { pix_cora: "Pix", infinitepay: "Cartão ou Pix (InfinitePay)", crypto_nowpayments: "Criptomoedas (NOWPayments)" };
const STATUS_LABELS = { awaiting_payment: "Aguardando pagamento", paid: "Pagamento confirmado", shipped: "Enviado", delivered: "Entregue", cancelled: "Cancelado" };
const CUPON_RANGE = `${Math.min(...Object.values(DISCOUNTS))}% a ${Math.max(...Object.values(DISCOUNTS))}%`;
const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const TRACKING_SERVICES = [
  [/correio/i, "https://www.linkcorreios.com.br/?id="],
  [/j\s*&\s*t/i, "https://www.jtexpress.com.br/tracking?number="],
  [/shopee|spx/i, "https://spx.com.br/tracking?number="],
];

const text = (value) => String(value ?? "").trim();
const escape = (value) => text(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);
const safeUrl = (value) => (/^https:\/\/[^\s<>"']+$/.test(text(value)) ? text(value) : "");
const firstName = (name) => text(name).split(/\s+/)[0] || "cliente";
const money = (value) => formatBRL(Number(value ?? 0)).replace(/\u00a0/g, " ");
const round = (value) => Math.round(Number(value ?? 0) * 100) / 100;
const pad = (value) => String(value).padStart(2, "0");
const BRASILIA_OFFSET_MS = -3 * 3600 * 1000;
const moment = (stamp) => {
  const value = String(stamp ?? "");
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? `${value.replace(" ", "T")}Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  const local = new Date(date.getTime() + BRASILIA_OFFSET_MS);
  return `${pad(local.getUTCDate())}/${pad(local.getUTCMonth() + 1)}/${local.getUTCFullYear()} ${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
};
const phoneText = (value) => {
  const digits = text(value).replace(/\D/g, "");
  const match = /^(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : text(value);
};
const cpfText = (value) => text(value).replace(/\D/g, "").replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
const cepText = (value) => {
  const digits = text(value).replace(/\D/g, "");
  return /^\d{8}$/.test(digits) ? `${digits.slice(0, 5)}-${digits.slice(5)}` : text(value);
};
const addressText = (address = {}, full = false) =>
  [
    address.street,
    address.number,
    full ? address.complement : "",
    full ? address.neighborhood : "",
    [address.city, address.state].filter(Boolean).join(" - "),
    full && address.cep ? `CEP ${cepText(address.cep)}` : "",
  ]
    .map((part) => text(part))
    .filter((part) => part && part !== "Sem complemento")
    .join(", ");
const siteUrl = (origin, path = "") => `${safeUrl(origin) || STORE.url}${path}`;

export const mailConfigured = (env) => text(env?.RESEND_API_KEY).length > 0;
export const mailFetch = (env) => (typeof env?.MAIL_FETCH === "function" ? env.MAIL_FETCH : (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }));

export async function sendEmail(env, { to, subject, html, replyTo = MAIL_REPLY_TO, idempotencyKey = "" }) {
  if (!mailConfigured(env)) return { ok: false, skipped: true, reason: "sem_chave" };
  const recipients = (Array.isArray(to) ? to : [to]).map(text).filter(Boolean);
  if (!recipients.length) return { ok: false, skipped: true, reason: "sem_destinatario" };
  const body = { from: MAIL_FROM, to: recipients, subject: text(subject), html };
  if (text(replyTo)) body.reply_to = [text(replyTo)];
  const headers = { Authorization: `Bearer ${text(env.RESEND_API_KEY)}`, "Content-Type": "application/json" };
  if (text(idempotencyKey)) headers["Idempotency-Key"] = text(idempotencyKey);
  try {
    const response = await mailFetch(env)(RESEND_ENDPOINT, { method: "POST", headers, body: JSON.stringify(body) });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      console.error(`e-mail "${text(subject)}": Resend ${response.status} ${text(data?.name ?? data?.message)}`);
      return { ok: false, status: response.status };
    }
    return { ok: true, id: text(data?.id), status: response.status };
  } catch (error) {
    console.error(`e-mail "${text(subject)}": ${error?.message ?? error}`);
    return { ok: false, status: 0 };
  }
}

export function dispatchMail(context, env, message) {
  if (!message) return Promise.resolve(null);
  const task = sendEmail(env, message);
  if (typeof context?.waitUntil === "function") {
    context.waitUntil(task);
    return Promise.resolve({ queued: true });
  }
  return task;
}

export function trackingLink(carrier, code) {
  const tracking = text(code);
  if (!tracking) return "";
  const service = TRACKING_SERVICES.find(([pattern]) => pattern.test(text(carrier)));
  return service ? `${service[1]}${encodeURIComponent(tracking)}` : "";
}

const paragraph = (content) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${COLORS.text};">${content}</p>`;
const heading = (content) => `<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:${COLORS.navy};">${content}</h1>`;
const small = (content) => `<p style="margin:0 0 14px;font-size:13px;line-height:1.6;color:${COLORS.text};">${content}</p>`;
const button = (url, label) =>
  safeUrl(url)
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:6px 0 20px;"><a href="${escape(url)}" style="display:inline-block;background:${COLORS.blue};color:#ffffff;font-weight:700;font-size:15px;line-height:1;text-decoration:none;padding:16px 28px;border-radius:10px;">${escape(label)}</a></td></tr></table>`
    : "";
const textLink = (url, label) =>
  safeUrl(url)
    ? `<p style="margin:-10px 0 20px;font-size:14px;line-height:1.6;text-align:center;"><a href="${escape(url)}" style="color:${COLORS.blue};font-weight:600;text-decoration:none;">${escape(label)}</a></p>`
    : "";
const highlight = (content) => `<div style="margin:0 0 18px;padding:16px 18px;background:${COLORS.highlight};border-left:5px solid ${COLORS.yellow};border-radius:10px;">${content}</div>`;
const boxTitle = (label) => `<p style="margin:0;font-size:14px;font-weight:700;line-height:1.5;color:${COLORS.navy};">${label}</p>`;
const boxText = (label) => `<p style="margin:6px 0 0;font-size:13px;line-height:1.6;color:${COLORS.text};">${label}</p>`;
const codeLine = (code) => `<p style="margin:8px 0 0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.6;color:${COLORS.navy};word-break:break-all;">${escape(code)}</p>`;

const itemsTable = (items) =>
  `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;border:1px solid ${COLORS.line};border-radius:10px;border-collapse:separate;overflow:hidden;">
<tr><td colspan="3" style="padding:12px 16px;background:${COLORS.soft};font-size:12px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:${COLORS.text};">Itens do pedido</td></tr>
${items
  .map(
    (item) => `<tr>
<td class="mm-thumb" style="padding:12px 8px 12px 16px;width:64px;vertical-align:top;">${
      safeUrl(item.image) ? `<img src="${escape(item.image)}" alt="" width="56" height="56" style="display:block;width:56px;height:56px;border-radius:8px;object-fit:cover;border:1px solid ${COLORS.line};" />` : ""
    }</td>
<td style="padding:12px 8px;vertical-align:top;"><p style="margin:0;font-size:14px;font-weight:700;line-height:1.45;color:${COLORS.navy};">${escape(item.title)}</p>${
      item.variantLabel ? `<p style="margin:4px 0 0;font-size:13px;line-height:1.5;color:${COLORS.text};">Variação: ${escape(item.variantLabel)}</p>` : ""
    }<p style="margin:4px 0 0;font-size:13px;line-height:1.5;color:${COLORS.text};">${item.qty} × ${money(item.unitPrice)}${
      item.deliveryDays ? ` · Entrega em ${escape(item.deliveryDays)} após a confirmação do pagamento` : ""
    }</p></td>
<td align="right" style="padding:12px 16px 12px 8px;vertical-align:top;font-size:14px;font-weight:700;color:${COLORS.navy};white-space:nowrap;">${money(item.total)}</td>
</tr>`,
  )
  .join("")}
</table>`;

const totalsTable = ({ subtotal, couponDiscount, paymentDiscount, total }) => {
  const rows = [["Subtotal", money(subtotal)]];
  if (Number(couponDiscount) > 0) rows.push(["Cupom Genius", `− ${money(couponDiscount)}`]);
  if (Number(paymentDiscount) > 0) rows.push(["Desconto no pagamento", `− ${money(paymentDiscount)}`]);
  rows.push(["Total", money(total)]);
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px;">${rows
    .map(([label, value], index) => {
      const last = index === rows.length - 1;
      const style = `padding:8px 0;border-top:1px solid ${COLORS.line};font-size:${last ? 16 : 14}px;font-weight:${last ? 800 : 400};color:${last ? COLORS.navy : COLORS.text};`;
      return `<tr><td style="${style}">${label}</td><td align="right" style="${style}">${value}</td></tr>`;
    })
    .join("")}</table>`;
};

const steps = (items) =>
  `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;">${items
    .map(
      (label, index) => `<tr>
<td style="padding:0 0 10px;width:36px;vertical-align:top;"><div style="width:26px;height:26px;border-radius:50%;background:${COLORS.navy};color:#ffffff;font-size:13px;font-weight:800;text-align:center;line-height:26px;">${index + 1}</div></td>
<td style="padding:4px 0 10px;font-size:14px;line-height:1.5;color:${COLORS.text};">${label}</td>
</tr>`,
    )
    .join("")}</table>`;

const deliveryBox = (address = {}) => `<div style="margin:0 0 18px;padding:14px 18px;background:${COLORS.soft};border-radius:10px;">
<p style="margin:0;font-size:12px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:${COLORS.text};">Endereço de entrega</p>
${address.fullName ? `<p style="margin:4px 0 0;font-size:14px;line-height:1.6;color:${COLORS.navy};font-weight:700;">${escape(address.fullName)}</p>` : ""}
<p style="margin:2px 0 0;font-size:14px;line-height:1.6;color:${COLORS.text};">${escape(addressText(address, true))}</p>
</div>`;

const supportLine = () => {
  const link = (contact) =>
    contact?.href ? `<a href="${escape(contact.href)}" style="color:${COLORS.blue};text-decoration:none;font-weight:700;">${escape(contact.value)}</a>` : escape(COMPANY.supportEmail);
  const whatsapp = supportContacts().find((contact) => contact.key === "whatsapp");
  return `Dúvidas? Fale com a gente ${whatsapp?.href ? `pelo WhatsApp ${link(whatsapp)} ou ` : ""}escrevendo para ${link(supportContacts().find((contact) => contact.key === "email"))}.`;
};

const factsTable = (facts) =>
  `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px;">${facts
    .filter(([, value]) => text(value))
    .map(([label, value]) => `<tr><td style="padding:4px 0;font-size:13px;color:${COLORS.text};">${label}</td><td align="right" style="padding:4px 0 12px 16px;font-size:13px;font-weight:700;color:${COLORS.navy};">${escape(value)}</td></tr>`)
    .join("")}</table>`;

const layout = ({ subject, preheader, content, internal = false }) =>
  `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escape(subject)}</title>
<style>@media only screen and (max-width:480px){.mm-card{border-radius:0 !important}.mm-pad{padding-left:18px !important;padding-right:18px !important}.mm-thumb{display:none !important}}</style>
</head>
<body style="margin:0;padding:0;background-color:${COLORS.soft};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escape(preheader)}${"&#847;&nbsp;".repeat(80)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:${COLORS.soft};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" class="mm-card" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#ffffff;border-radius:14px;overflow:hidden;">
<tr><td style="padding:22px 28px;background-color:${COLORS.navy};border-bottom:5px solid ${COLORS.yellow};"><span style="font-size:20px;font-weight:800;color:#ffffff;">${escape(COMPANY.brandName)}</span>${
    internal ? `<span style="font-size:11px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:${COLORS.yellow};margin-left:10px;">Cópia interna</span>` : ""
  }</td></tr>
<tr><td class="mm-pad" style="padding:28px 28px 8px;">${content}</td></tr>
<tr><td style="padding:20px 28px 28px;background-color:${COLORS.soft};border-top:1px solid ${COLORS.line};font-size:12px;line-height:1.7;color:${COLORS.text};">
<p style="margin:0 0 8px;">${supportLine()}<br />Você recebe este e-mail por ter uma conta ou pedido na ${escape(COMPANY.brandName)}.</p>
<p style="margin:0;">${escape(COMPANY.brandName)} · ${escape(STORE.url)}<br />${escape(COMPANY.legalName)} · CNPJ ${escape(formatCnpj(COMPANY.cnpj))}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

export function welcomeEmail({ to, name, origin }) {
  const subject = `Sua conta ${COMPANY.brandName} está pronta`;
  const content = `${heading(`Bem-vindo, ${escape(firstName(name))}!`)}${paragraph(
    `Sua conta foi criada com o e-mail <strong style="color:${COLORS.navy};">${escape(to)}</strong>. Ela guarda seus pedidos, seu endereço de entrega e seus cupons.`,
  )}${steps([
    `<strong style="color:${COLORS.navy};">Pedidos e rastreio em um só lugar.</strong> Você recebe um e-mail a cada etapa: pedido criado, pagamento confirmado e envio com código de rastreio.`,
    `<strong style="color:${COLORS.navy};">Cupons Genius.</strong> Indique amigos e ganhe descontos de ${CUPON_RANGE} para usar nas compras.`,
    `<strong style="color:${COLORS.navy};">Frete grátis para todo o Brasil</strong> e pagamento com Pix, criptomoedas ou cartão em até ${INSTALLMENTS}x.`,
  ])}${button(siteUrl(origin, "/minha-conta"), "Acessar minha conta")}${small(
    "Se você não criou esta conta, ignore este e-mail ou avise o suporte respondendo esta mensagem.",
  )}`;
  return { to, subject, html: layout({ subject, preheader: "Sua conta está pronta: pedidos, rastreio e cupons Genius em um só lugar.", content }), tag: "boas-vindas" };
}

export function passwordResetEmail({ to, name, origin, token }) {
  const resetUrl = `${siteUrl(origin)}/redefinir-senha?token=${encodeURIComponent(token)}`;
  const subject = `Crie uma nova senha para sua conta ${COMPANY.brandName}`;
  const content = `${heading("Redefinir senha")}${paragraph(
    `Olá, ${escape(firstName(name))}. Recebemos um pedido para trocar a senha da sua conta.`,
  )}${button(resetUrl, "Criar nova senha")}${paragraph(
    `Se o botão não funcionar, copie e cole o link no navegador:<br /><a href="${escape(resetUrl)}" style="color:${COLORS.blue};word-break:break-all;">${escape(resetUrl)}</a>`,
  )}${small(
    `O link expira em ${RESET_MINUTES} minutos e pode ser usado uma única vez. Ao salvar a nova senha, os outros dispositivos são desconectados. Se você não pediu a troca, ignore este e-mail: sua senha continua a mesma.`,
  )}`;
  return { to, subject, html: layout({ subject, preheader: `Use o link em até ${RESET_MINUTES} minutos para criar uma nova senha.`, content }), tag: "redefinir-senha" };
}

export function passwordChangedEmail({ to, name, origin, reset = false }) {
  const action = reset ? "redefinida" : "alterada";
  const subject = `Sua senha ${COMPANY.brandName} foi ${action}`;
  const content = `${heading(`Senha ${action}`)}${paragraph(
    `Olá, ${escape(firstName(name))}. A senha da sua conta foi ${reset ? "redefinida pelo link de recuperação" : "alterada"} agora, e os outros dispositivos foram desconectados.`,
  )}${button(siteUrl(origin, "/minha-conta"), "Ir para minha conta")}${small(
    'Se não foi você, crie uma senha nova pela opção "Esqueci minha senha" e avise o suporte respondendo este e-mail.',
  )}`;
  return { to, subject, html: layout({ subject, preheader: `Sua senha foi ${action}. Se não foi você, aja agora.`, content }), tag: "senha-alterada" };
}

const orderFacts = (order, extra = []) => [
  ["Pedido", `nº ${order.id}`],
  ["Feito em", moment(order.createdAt)],
  ["Pagamento", PAYMENT_LABELS[order.paymentMethod] ?? "—"],
  ...extra,
  ["Status", STATUS_LABELS[order.status] ?? order.status],
];

export function orderCreatedEmail({ to, order, origin }) {
  const subject = `Recebemos seu pedido nº ${order.id} · ${COMPANY.brandName}`;
  const orderUrl = siteUrl(origin, `/pedido/${order.id}`);
  const payUrl = safeUrl(order.paymentUrl);
  const pix = order.paymentMethod === "pix_cora";
  const instructions = pix
    ? highlight(
        `${boxTitle(`Pague ${money(order.total)} com Pix para liberar o pedido`)}${boxText(
          "Copie o código abaixo, abra o app do seu banco, toque em Pix e escolha a opção de colar código (Ctrl+V). A confirmação leva segundos e chega por e-mail.",
        )}${codeLine(order.brCode)}`,
      )
    : highlight(
        `${boxTitle(`Complete o pagamento de ${money(order.total)} para liberar o pedido`)}${boxText(
          order.paymentMethod === "crypto_nowpayments"
            ? "Use o botão abaixo para pagar em criptomoedas. As moedas aceitas e o endereço de pagamento aparecem na tela de pagamento."
            : `Use o botão abaixo: pague com cartão em até ${INSTALLMENTS}x ou por Pix no checkout da InfinitePay.`,
        )}`,
      );
  const content = `${heading(`Recebemos seu pedido nº ${order.id}`)}${paragraph(
    `Olá, ${escape(firstName(order.customerName))}. Seu pedido foi registrado e está aguardando pagamento. Ele entra para separação assim que o pagamento for confirmado.`,
  )}${instructions}${steps([
    pix ? "Você paga pelo Pix com o código acima." : "Você paga pelo link de pagamento.",
    "Separamos e embalamos seus produtos.",
    "Você recebe um e-mail com o código de rastreio quando o pedido sair para entrega.",
  ])}${itemsTable(order.items)}${totalsTable(order)}${factsTable(orderFacts(order))}${deliveryBox(order.address)}${
    payUrl ? `${button(payUrl, "Finalizar pagamento")}${textLink(orderUrl, "Acompanhar pedido")}` : button(orderUrl, "Ver pedido e pagamento")
  }${small("Frete grátis para todo o Brasil. O prazo de entrega aparece em cada item e conta a partir da confirmação do pagamento.")}`;
  return { to, subject, html: layout({ subject, preheader: `Pedido nº ${order.id}: pague ${money(order.total)} para liberar a separação.`, content }), tag: "pedido-criado" };
}

export function paymentConfirmedEmail({ to, order, origin }) {
  const subject = `Pagamento confirmado · Pedido nº ${order.id}`;
  const content = `${heading("Pagamento confirmado")}${paragraph(
    `Olá, ${escape(firstName(order.customerName))}. Recebemos o pagamento de <strong style="color:${COLORS.navy};">${money(order.total)}</strong> do pedido nº ${
      order.id
    } e ele já está em separação. Quando sair para entrega, você recebe outro e-mail com o código de rastreio.`,
  )}${factsTable(orderFacts(order, [["Pago em", moment(order.paidAt)]]))}${itemsTable(order.items)}${totalsTable(order)}${deliveryBox(order.address)}${button(
    siteUrl(origin, `/pedido/${order.id}`),
    "Acompanhar pedido",
  )}${small("Frete grátis para todo o Brasil. O prazo de entrega aparece em cada item e conta a partir da confirmação do pagamento.")}`;
  return { to, subject, html: layout({ subject, preheader: `Recebemos o pagamento de ${money(order.total)} do pedido nº ${order.id}. Já estamos separando seus produtos.`, content }), tag: "pagamento-confirmado" };
}

export function orderShippedEmail({ to, order, origin }) {
  const subject = `Seu pedido nº ${order.id} está a caminho`;
  const tracking = text(order.trackingCode);
  const carrier = text(order.carrier) || "transportadora";
  const link = trackingLink(order.carrier, tracking);
  const orderUrl = siteUrl(origin, `/pedido/${order.id}`);
  const content = `${heading("Seu pedido está a caminho")}${paragraph(
    `Olá, ${escape(firstName(order.customerName))}. O pedido nº ${order.id} foi enviado por ${escape(carrier)}${
      order.shippedAt ? ` em ${escape(moment(order.shippedAt))}` : ""
    }.`,
  )}${highlight(
    `${boxTitle("Código de rastreio")}${codeLine(tracking || "não informado")}${
      tracking ? boxText(link ? "Acompanhe pelo botão abaixo, pelo site ou pelo aplicativo da transportadora." : "Acompanhe pelo site ou pelo aplicativo da transportadora.") : ""
    }`,
  )}${button(link || orderUrl, link ? "Acompanhar entrega" : "Ver pedido")}${textLink(link ? orderUrl : "", "Ver pedido")}${factsTable([
    ["Entrega", `${carrier}${tracking ? ` · ${tracking}` : ""}`],
  ])}${itemsTable(order.items)}${deliveryBox(order.address)}${small(
    "O prazo de entrega aparece em cada item e conta a partir da confirmação do pagamento.",
  )}`;
  return { to, subject, html: layout({ subject, preheader: `Pedido nº ${order.id} enviado por ${carrier}${tracking ? ` · rastreio ${tracking}` : ""}.`, content }), tag: "pedido-enviado" };
}

export function orderCancelledEmail({ to, order, origin }) {
  const subject = `Pedido nº ${order.id} cancelado`;
  const content = `${heading(`Pedido nº ${order.id} cancelado`)}${paragraph(
    `Olá, ${escape(firstName(order.customerName))}. Seu pedido nº ${order.id} foi cancelado porque o pagamento não foi concluído. Nenhum valor foi cobrado.`,
  )}${factsTable(orderFacts(order))}${itemsTable(order.items)}${totalsTable(order)}${deliveryBox(order.address)}${paragraph(
    "Se você pagou e mesmo assim recebeu este aviso, responda este e-mail que conferimos com o meio de pagamento.",
  )}${paragraph("Quer receber esses produtos? Faça um novo pedido quando quiser: todos continuam com frete grátis para todo o Brasil.")}${button(
    siteUrl(origin, "/"),
    "Voltar à loja",
  )}`;
  return { to, subject, html: layout({ subject, preheader: `O pedido nº ${order.id} foi cancelado porque o pagamento não foi concluído.`, content }), tag: "pedido-cancelado" };
}

export function internalOrderEmail({ order, kind }) {
  const confirmed = kind === "paid";
  const subject = `${confirmed ? "Pagamento confirmado" : "Novo pedido"} · Pedido nº ${order.id} · ${COMPANY.brandName}`;
  const address = order.address ?? {};
  const supplierLines = order.items
    .filter((item) => safeUrl(item.supplierUrl))
    .map(
      (item) =>
        `<p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:${COLORS.text};">${item.qty} × ${escape(item.title)}${
          item.variantLabel || item.variantSku ? ` (${escape([item.variantLabel, item.variantSku ? `SKU ${item.variantSku}` : ""].filter(Boolean).join(" · "))})` : ""
        }:<br /><a href="${escape(item.supplierUrl)}" style="color:${COLORS.blue};word-break:break-all;">${escape(item.supplierUrl)}</a></p>`,
    )
    .join("");
  const content = `${heading(`Pedido nº ${order.id} · ${confirmed ? "pagamento confirmado" : "aguardando pagamento"}`)}${factsTable([
    ["Conta", order.customerName],
    ["Recebe", address.fullName ?? ""],
    ["E-mail", order.customerEmail],
    ["Telefone", order.phone],
    ["CPF", cpfText(order.cpf)],
    ["Feito em", moment(order.createdAt)],
    ["Pago em", confirmed ? moment(order.paidAt) : ""],
    ["Pagamento", PAYMENT_LABELS[order.paymentMethod] ?? "—"],
    ["Cupom", order.coupon],
    ["Total", money(order.total)],
  ])}${deliveryBox(address)}${itemsTable(order.items)}${paragraph(
    `<strong style="color:${COLORS.navy};">Produtos do fornecedor:</strong>`,
  )}${supplierLines}`;
  return {
    to: [MAIL_INTERNAL],
    subject,
    html: layout({ subject, preheader: `Pedido nº ${order.id} · ${money(order.total)} · ${order.customerEmail}`, content, internal: true }),
    tag: confirmed ? "interno-pago" : "interno-novo-pedido",
  };
}

export async function loadMailOrder(db, orderId) {
  const row = await db
    .prepare(
      "SELECT o.id, o.status, o.payment_status, o.payment_method, o.payment_url, o.payment_payload, o.subtotal_brl, o.discount_genius_brl, o.discount_pix_brl, o.total_brl, o.cpf, o.coupon_code, o.created_at, o.paid_at, o.shipped_at, o.updated_at, o.tracking_code, o.carrier, o.shipping_address_json, u.name AS customer_name, u.email AS customer_email FROM orders o LEFT JOIN users u ON u.id = o.user_id WHERE o.id = ?",
    )
    .bind(orderId)
    .first();
  if (!row || !text(row.customer_email)) return null;
  const items = (await db.prepare("SELECT i.title, i.qty, i.unit_price_brl, i.variant_label, i.variant_sku, i.supplier_url, p.delivery_days, json_extract(p.images_json, '$[0]') AS image FROM order_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.order_id = ? ORDER BY i.id").bind(orderId).all()).results ?? [];
  let payload = {};
  let address = {};
  try {
    payload = JSON.parse(row.payment_payload || "{}") ?? {};
    address = JSON.parse(row.shipping_address_json || "{}") ?? {};
  } catch {
    payload = {};
    address = {};
  }
  const awaiting = row.status === "awaiting_payment";
  return {
    id: Number(row.id),
    status: row.status,
    paymentMethod: row.payment_method,
    refundedAt: lastEventAt(payload, "refunded") || text(row.updated_at),
    paymentUrl: awaiting && row.payment_method !== "pix_cora" ? text(row.payment_url) : "",
    brCode: awaiting && row.payment_method === "pix_cora" ? text(payload.brCode) : "",
    subtotal: round(row.subtotal_brl),
    couponDiscount: round(row.discount_genius_brl),
    paymentDiscount: round(row.discount_pix_brl),
    total: round(row.total_brl),
    cpf: row.cpf ?? "",
    coupon: text(row.coupon_code),
    phone: phoneText(address.phone),
    address,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    shippedAt: row.shipped_at,
    trackingCode: row.tracking_code ?? "",
    carrier: row.carrier ?? "",
    customerName: row.customer_name ?? "",
    customerEmail: text(row.customer_email),
    items: items.map((item) => ({
      title: item.title,
      qty: Number(item.qty),
      unitPrice: round(item.unit_price_brl),
      total: round(round(item.unit_price_brl) * Number(item.qty)),
      variantLabel: item.variant_label ?? "",
      variantSku: item.variant_sku ?? "",
      supplierUrl: text(item.supplier_url),
      deliveryDays: item.delivery_days === undefined || item.delivery_days === null ? "" : text(item.delivery_days),
      image: text(item.image),
    })),
  };
}

const lastEventAt = (payload, status) => {
  const events = Array.isArray(payload?.events) ? payload.events : [];
  for (let index = events.length - 1; index >= 0; index--) if (events[index]?.status === status && text(events[index]?.at)) return text(events[index].at);
  return "";
};
const multiLine = (value) => escape(value).replace(/\r?\n/g, "<br />");

const guarded = (send) => async (context, env, orderId, request) => {
  try {
    if (!mailConfigured(env) || !env?.DB) return null;
    const order = await loadMailOrder(env.DB, orderId);
    return order ? await send(context, env, { order, origin: requestOrigin(request) }) : null;
  } catch (error) {
    console.error(`e-mail do pedido ${orderId}: ${error?.message ?? error}`);
    return null;
  }
};

export const notifyOrderCreated = guarded(async (context, env, { order, origin }) => [
  await dispatchMail(context, env, { ...orderCreatedEmail({ to: order.customerEmail, order, origin }), idempotencyKey: `pedido-${order.id}-criado` }),
  await dispatchMail(context, env, { ...internalOrderEmail({ order, kind: "created" }), idempotencyKey: `pedido-${order.id}-interno-criado` }),
]);

export const notifyOrderPaid = guarded(async (context, env, { order, origin }) => [
  await dispatchMail(context, env, { ...paymentConfirmedEmail({ to: order.customerEmail, order, origin }), idempotencyKey: `pedido-${order.id}-pago` }),
  await dispatchMail(context, env, { ...internalOrderEmail({ order, kind: "paid" }), idempotencyKey: `pedido-${order.id}-interno-pago` }),
]);

export const notifyOrderShipped = guarded((context, env, { order, origin }) =>
  dispatchMail(context, env, { ...orderShippedEmail({ to: order.customerEmail, order, origin }), idempotencyKey: `pedido-${order.id}-enviado` }),
);

export const notifyOrderCancelled = guarded((context, env, { order, origin }) =>
  dispatchMail(context, env, { ...orderCancelledEmail({ to: order.customerEmail, order, origin }), idempotencyKey: `pedido-${order.id}-cancelado` }),
);

export function orderRefundedEmail({ to, order, origin }) {
  const subject = `Estorno confirmado · Pedido nº ${order.id}`;
  const content = `${heading("Pagamento estornado")}${paragraph(
    `Olá, ${escape(firstName(order.customerName))}. O pagamento de <strong style="color:${COLORS.navy};">${money(order.total)}</strong> do pedido nº ${order.id} foi estornado. O valor volta pelo mesmo meio de pagamento usado na compra e aparece no extrato conforme o prazo do seu banco ou da operadora.`,
  )}${factsTable([
    ["Pedido", `nº ${order.id}`],
    ["Pago em", moment(order.paidAt)],
    ["Estornado em", order.refundedAt ? moment(order.refundedAt) : ""],
    ["Meio de pagamento", PAYMENT_LABELS[order.paymentMethod] ?? "—"],
    ["Valor estornado", money(order.total)],
  ])}${itemsTable(order.items)}${button(siteUrl(origin, `/pedido/${order.id}`), "Ver pedido")}${small(
    "Ficou com dúvida sobre o estorno? Responda este e-mail ou fale com a gente pelo WhatsApp.",
  )}`;
  return { to, subject, html: layout({ subject, preheader: `O pagamento de ${money(order.total)} do pedido nº ${order.id} foi estornado e volta pelo meio de pagamento original.`, content }), tag: "pedido-estornado" };
}

export const notifyOrderRefunded = guarded((context, env, { order, origin }) =>
  dispatchMail(context, env, { ...orderRefundedEmail({ to: order.customerEmail, order, origin }), idempotencyKey: `pedido-${order.id}-estornado` }),
);

export function ticketCreatedEmail({ ticket }) {
  const subject = `Novo chamado #${ticket.id} · ${COMPANY.brandName}`;
  const content = `${heading(`Chamado #${ticket.id}: ${escape(ticket.subject)}`)}${factsTable([
    ["Cliente", ticket.customerName],
    ["E-mail", ticket.customerEmail],
    ["Pedido", ticket.orderId ? `nº ${ticket.orderId}` : ""],
    ["Aberto em", moment(ticket.createdAt)],
  ])}${highlight(`${boxTitle("Mensagem do cliente")}${boxText(multiLine(ticket.message))}`)}${paragraph(
    "Responda pelo painel: a resposta vai para o e-mail do cliente e fica registrada no chamado.",
  )}`;
  return { to: [MAIL_INTERNAL], subject, html: layout({ subject, preheader: `Chamado #${ticket.id} de ${ticket.customerEmail}: ${ticket.subject}`, content, internal: true }), tag: "interno-chamado" };
}

export function ticketReplyEmail({ to, ticket, origin }) {
  const subject = `Respondemos seu chamado #${ticket.id} · ${COMPANY.brandName}`;
  const content = `${heading("Respondemos seu chamado")}${paragraph(
    `Olá, ${escape(firstName(ticket.customerName))}. Sua mensagem "${escape(ticket.subject)}" recebeu uma resposta:`,
  )}${highlight(`${boxTitle("Nossa resposta")}${boxText(multiLine(ticket.adminReply || "Encerrado sem resposta."))}`)}${paragraph(
    "Ainda precisa de ajuda? Responda este e-mail: a conversa continua por aqui.",
  )}${ticket.orderId ? button(siteUrl(origin, `/pedido/${ticket.orderId}`), "Ver pedido") : ""}`;
  return { to, subject, html: layout({ subject, preheader: "Sua mensagem recebeu uma resposta da nossa equipe.", content }), tag: "chamado-resposta" };
}

export async function loadMailTicket(db, ticketId) {
  const row = await db
    .prepare("SELECT t.id, t.order_id, t.user_id, t.subject, t.message, t.status, t.admin_reply, t.created_at, t.updated_at, u.name AS customer_name, u.email AS customer_email FROM tickets t LEFT JOIN users u ON u.id = t.user_id WHERE t.id = ?")
    .bind(ticketId)
    .first();
  if (!row) return null;
  return {
    id: Number(row.id),
    orderId: row.order_id == null ? null : Number(row.order_id),
    subject: text(row.subject),
    message: text(row.message),
    adminReply: text(row.admin_reply),
    createdAt: row.created_at,
    updatedAt: text(row.updated_at),
    customerName: row.customer_name ?? "",
    customerEmail: text(row.customer_email),
  };
}

const guardedTicket = (send, { internal = false } = {}) => async (context, env, ticketId) => {
  try {
    if (!mailConfigured(env) || !env?.DB) return null;
    const ticket = await loadMailTicket(env.DB, ticketId);
    if (!ticket || (!internal && !ticket.customerEmail)) return null;
    return await send(context, env, { ticket });
  } catch (error) {
    console.error(`e-mail do chamado ${ticketId}: ${error?.message ?? error}`);
    return null;
  }
};

export const notifyTicketCreated = guardedTicket((context, env, { ticket }) =>
  dispatchMail(context, env, { ...ticketCreatedEmail({ ticket }), idempotencyKey: `chamado-${ticket.id}-novo` }),
);

export const notifyTicketReply = guardedTicket((context, env, { ticket }) =>
  dispatchMail(context, env, { ...ticketReplyEmail({ to: ticket.customerEmail, ticket, origin: STORE.url }), idempotencyKey: `chamado-${ticket.id}-resposta-${ticket.updatedAt.replace(/[^0-9]/g, "")}` }),
);

export function reviewRequestEmail({ to, order, origin, token }) {
  const reviewUrl = `${siteUrl(origin, "")}/avaliar/${encodeURIComponent(token)}`;
  const subject = `Como foi seu pedido nº ${order.id}? · ${COMPANY.brandName}`;
  const content = `${heading("Sua opinião ajuda outros clientes")}${paragraph(
    `Olá, ${escape(firstName(order.customerName))}. Seu pedido nº ${order.id} foi entregue. Você pode avaliar os produtos com até 5 estrelas e, se quiser, contar como foi usar cada um.`,
  )}${steps([
    "Abra a página de avaliação pelo botão abaixo.",
    "Escolha de 1 a 5 estrelas para cada produto que veio no pedido.",
    "Opcional: escreva um comentário curto sobre a sua experiência.",
  ])}${itemsTable(order.items)}${button(reviewUrl, "Avaliar minha compra")}${textLink(reviewUrl, "Copie este link se o botão não funcionar")}${small(
    "Só quem comprou avalia: o link é pessoal deste pedido e expira em 30 dias. Dúvidas ou problemas com algum produto? Responda este e-mail que a gente resolve.",
  )}`;
  return { to, subject, html: layout({ subject, preheader: `Pedido nº ${order.id} entregue: avalie os produtos em um minuto.`, content }), tag: "avaliacao-pedido" };
}
