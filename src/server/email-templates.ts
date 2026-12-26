import { store } from "@/data/mock";
import { PAYMENT_LABELS, type PaymentMethod } from "@/lib/checkout";
import { formatPrice, formatShipping } from "@/lib/format";
import { absoluteUrl } from "@/lib/site";
import { whatsappHref } from "@/lib/whatsapp";
import { RETIRADA_SERVICO } from "./pickup";

/*
 * Textos e layout dos e-mails da loja. Cada função devolve assunto, HTML e a
 * versão em texto puro. O HTML usa tabelas e estilo inline, porque muitos
 * leitores de e-mail ignoram CSS externo; as cores são as de globals.css.
 */

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

export interface OrderEmailData {
  numero: string;
  token: string;
  clienteNome: string;
  pagamentoMetodo: PaymentMethod;
  pago: boolean;
  itens: Array<{ nome: string; quantidade: number; precoUnitarioCentavos: number }>;
  subtotalCentavos: number;
  freteServico: string;
  fretePrazo: string;
  freteCentavos: number;
  descontoCentavos: number;
  descontoDescricao: string | null;
  totalCentavos: number;
  rastreio: string | null;
}

const reais = (cents: number) => formatPrice(cents / 100);

export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/**
 * "Oi, Maria!". Quem fecha um pedido escolhe o nome e o e-mail de destino:
 * só entra um primeiro nome de verdade, para a loja não virar carteiro de
 * link ou recado de terceiros.
 */
export function greeting(nome: string): string {
  const primeiro = nome.trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}\p{M}'’-]{2,30}$/u.test(primeiro) ? `Oi, ${primeiro}!` : "Oi!";
}

interface Layout {
  subject: string;
  /** Trecho que aparece ao lado do assunto na caixa de entrada. */
  resumo: string;
  titulo: string;
  paragrafos: string[];
  botao: { texto: string; url: string };
  /** Bloco extra entre os parágrafos e o botão (já em HTML seguro) e sua versão em texto. */
  detalhe?: { html: string; text: string };
  depois?: string;
  motivo: string;
}

function render(l: Layout): EmailContent {
  const p = (texto: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#4e3443">${escapeHtml(texto)}</p>`;
  const whatsapp = whatsappHref(store.whatsapp.numero);
  const url = escapeHtml(l.botao.url);
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(l.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#fffbf6;font-family:Nunito,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(l.resumo)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fffbf6">
<tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td align="center" style="padding:0 0 20px;font-size:22px;font-weight:bold;color:#b23a6e">${escapeHtml(store.nome)}</td></tr>
<tr><td style="background:#ffffff;border:1px solid #f3dfe7;border-radius:16px;padding:32px 24px">
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:#4e3443">${escapeHtml(l.titulo)}</h1>
${l.paragrafos.map(p).join("\n")}
${l.detalhe?.html ?? ""}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="background:#b23a6e;border-radius:999px">
<a href="${url}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none">${escapeHtml(l.botao.texto)}</a>
</td></tr></table>
${l.depois ? p(l.depois) : ""}
<p style="margin:0;font-size:14px;line-height:1.5;color:#765966">Se o botão não abrir, copie este endereço no navegador:<br><a href="${url}" style="color:#b23a6e;word-break:break-all">${url}</a></p>
</td></tr>
<tr><td align="center" style="padding:20px 8px 0;font-size:13px;line-height:1.6;color:#765966">
Dúvidas? Responda este e-mail ou chame no <a href="${escapeHtml(whatsapp)}" style="color:#b23a6e">WhatsApp ${escapeHtml(store.whatsapp.exibicao)}</a>.<br>
${escapeHtml(l.motivo)}<br>
${escapeHtml(store.nome)} · CNPJ ${escapeHtml(store.cnpj)}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const text = [
    l.titulo,
    ...l.paragrafos,
    l.detalhe?.text,
    `${l.botao.texto}: ${l.botao.url}`,
    l.depois,
    `Dúvidas? Responda este e-mail ou chame no WhatsApp ${store.whatsapp.exibicao}: ${whatsapp}`,
    l.motivo,
    `${store.nome} · CNPJ ${store.cnpj}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: l.subject, html, text };
}

const orderUrl = (o: OrderEmailData) =>
  absoluteUrl(`/checkout/confirmacao?pedido=${encodeURIComponent(o.numero)}&token=${encodeURIComponent(o.token)}`);

const orderButton = (o: OrderEmailData) => ({ texto: "Ver meu pedido", url: orderUrl(o) });

const motivoPedido = (o: OrderEmailData) => `Você recebeu este e-mail por causa do pedido ${o.numero}.`;

/** Itens e totais do pedido. */
function summary(o: OrderEmailData): { html: string; text: string } {
  const itens = o.itens.map((i): [string, string] => [`${i.quantidade} × ${i.nome}`, reais(i.quantidade * i.precoUnitarioCentavos)]);
  const totais: Array<[string, string]> = [
    ["Subtotal", reais(o.subtotalCentavos)],
    [`Frete (${o.freteServico})`, formatShipping(o.freteCentavos / 100)],
  ];
  if (o.descontoCentavos > 0) totais.push([o.descontoDescricao ?? "Desconto", `−${reais(o.descontoCentavos)}`]);

  const row = ([nome, valor]: [string, string], style: string) =>
    `<tr><td style="padding:6px 12px 6px 0;${style}">${escapeHtml(nome)}</td><td align="right" style="padding:6px 0;white-space:nowrap;${style}">${escapeHtml(valor)}</td></tr>`;
  const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-top:1px solid #f3dfe7;border-bottom:1px solid #f3dfe7;font-size:15px;line-height:1.5">
${itens.map((i) => row(i, "color:#4e3443")).join("\n")}
${totais.map((t) => row(t, "color:#765966")).join("\n")}
${row([`Total no ${PAYMENT_LABELS[o.pagamentoMetodo]}`, reais(o.totalCentavos)], "color:#4e3443;font-weight:bold")}
</table>`;
  const text = [...itens, ...totais, [`Total no ${PAYMENT_LABELS[o.pagamentoMetodo]}`, reais(o.totalCentavos)]]
    .map(([nome, valor]) => `${nome}: ${valor}`)
    .join("\n");
  return { html, text };
}

export function orderReceivedEmail(o: OrderEmailData): EmailContent {
  const pagamento = o.pago
    ? "O pagamento já está confirmado."
    : o.pagamentoMetodo === "cartao"
      ? "Falta só o pagamento: o botão para pagar com cartão está na página do pedido. Se você já pagou, é só aguardar a confirmação."
      : `Falta só o pagamento: os dados do ${PAYMENT_LABELS[o.pagamentoMetodo]} estão na página do pedido. Se você já pagou, é só aguardar a confirmação.`;
  return render({
    subject: `Pedido ${o.numero} recebido`,
    resumo: `Recebemos o seu pedido, no total de ${reais(o.totalCentavos)}.`,
    titulo: `Pedido ${o.numero} recebido`,
    paragrafos: [`${greeting(o.clienteNome)} Recebemos o seu pedido. Obrigada pela compra!`, pagamento],
    detalhe: summary(o),
    botao: orderButton(o),
    depois: "Guarde este e-mail: o link acima mostra o andamento do pedido e é só seu.",
    motivo: motivoPedido(o),
  });
}

export function paymentConfirmedEmail(o: OrderEmailData): EmailContent {
  return render({
    subject: `Pagamento do pedido ${o.numero} confirmado`,
    resumo: "Agora vamos preparar a sua arte.",
    titulo: "Pagamento confirmado",
    paragrafos: [
      `${greeting(o.clienteNome)} O pagamento de ${reais(o.totalCentavos)} do pedido ${o.numero} foi confirmado.`,
      "Agora vamos preparar a sua arte. Ela chega no seu WhatsApp para você aprovar, e a produção só começa depois do seu ok.",
    ],
    botao: orderButton(o),
    motivo: motivoPedido(o),
  });
}

export function artSentEmail(o: OrderEmailData): EmailContent {
  return render({
    subject: `A arte do pedido ${o.numero} está esperando o seu ok`,
    resumo: "Confira a arte no seu WhatsApp.",
    titulo: "Sua arte está pronta",
    paragrafos: [
      `${greeting(o.clienteNome)} Enviamos a arte do pedido ${o.numero} para o seu WhatsApp.`,
      "Confira nomes, datas e cores e responda por lá, com o seu ok ou com o que precisa mudar. A produção só começa depois da sua aprovação.",
    ],
    botao: orderButton(o),
    motivo: motivoPedido(o),
  });
}

/** Formato dos Correios (AA123456789BR); outras transportadoras usam outros códigos. */
const CODIGO_CORREIOS = /^[A-Z]{2}\d{9}[A-Z]{2}$/;

export function orderShippedEmail(o: OrderEmailData): EmailContent {
  if (o.freteServico === RETIRADA_SERVICO) {
    return render({
      subject: `Pedido ${o.numero} pronto para retirada`,
      resumo: "Combinamos dia e horário pelo WhatsApp.",
      titulo: "Seu pedido está pronto",
      paragrafos: [
        `${greeting(o.clienteNome)} O pedido ${o.numero} está pronto para você retirar em Mococa/SP.`,
        "Combinamos dia e horário pelo WhatsApp.",
      ],
      botao: orderButton(o),
      motivo: motivoPedido(o),
    });
  }

  const correios = o.rastreio != null && CODIGO_CORREIOS.test(o.rastreio);
  const onde = "https://rastreamento.correios.com.br/";
  const detalhe = o.rastreio
    ? {
        html: `<p style="margin:0 0 16px;padding:16px;background:#fdf2f6;border-radius:12px;font-size:16px;line-height:1.6;color:#4e3443">Código de rastreio: <strong>${escapeHtml(o.rastreio)}</strong>${correios ? `<br><a href="${onde}" style="color:#b23a6e">Acompanhar nos Correios</a>` : ""}</p>`,
        text: `Código de rastreio: ${o.rastreio}${correios ? `\nAcompanhe nos Correios: ${onde}` : ""}`,
      }
    : undefined;
  return render({
    subject: `Pedido ${o.numero} enviado`,
    resumo: o.rastreio ? `Código de rastreio: ${o.rastreio}` : "Seu pedido está a caminho.",
    titulo: "Seu pedido está a caminho",
    paragrafos: [
      `${greeting(o.clienteNome)} O pedido ${o.numero} foi enviado por ${o.freteServico}. Prazo de entrega: ${o.fretePrazo}.`,
      ...(o.rastreio ? ["O rastreio pode levar algumas horas para mostrar a primeira movimentação."] : []),
    ],
    detalhe,
    botao: orderButton(o),
    motivo: motivoPedido(o),
  });
}

/** Link de uso único para trocar a senha; quem gera o token e a validade é a recuperação de senha. */
export function passwordResetEmail({ nome, url, validadeMinutos }: { nome: string; url: string; validadeMinutos: number }): EmailContent {
  return render({
    subject: "Crie uma nova senha",
    resumo: `O link vale por ${validadeMinutos} minutos.`,
    titulo: "Crie uma nova senha",
    paragrafos: [
      `${greeting(nome)} Recebemos um pedido para trocar a senha da sua conta.`,
      `O link abaixo vale por ${validadeMinutos} minutos e só pode ser usado uma vez.`,
    ],
    botao: { texto: "Criar nova senha", url },
    depois: "Se não foi você, ignore este e-mail: a sua senha continua a mesma.",
    motivo: "Você recebeu este e-mail porque alguém pediu a troca de senha desta conta.",
  });
}

/** Link de uso único que prova que o e-mail da conta é de quem se cadastrou. */
export function confirmAccountEmail({ nome, url, validadeHoras }: { nome: string; url: string; validadeHoras: number }): EmailContent {
  return render({
    subject: "Confirme o seu e-mail",
    resumo: "Falta só confirmar que este e-mail é seu.",
    titulo: "Confirme o seu e-mail",
    paragrafos: [
      `${greeting(nome)} Uma conta na ${store.nome} foi criada com este e-mail.`,
      "Confirme que ele é seu para ver na conta também os pedidos que você fez sem entrar.",
      `O link abaixo vale por ${validadeHoras} horas e só pode ser usado uma vez.`,
    ],
    botao: { texto: "Confirmar meu e-mail", url },
    depois: "Se não foi você que criou a conta, ignore este e-mail e não confirme.",
    motivo: "Você recebeu este e-mail porque ele foi usado para criar uma conta na loja.",
  });
}
