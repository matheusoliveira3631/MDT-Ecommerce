import { eq } from "drizzle-orm";
import type { Database } from "./db/connect";
import { pedidoHistorico, pedidoItens, pedidos } from "./db/schema";
import {
  artSentEmail,
  orderReceivedEmail,
  orderShippedEmail,
  paymentConfirmedEmail,
  type EmailContent,
  type OrderEmailData,
} from "./email-templates";
import type { SendEmail } from "./mailer";

/*
 * E-mails do pedido. Quem muda o pedido (orders.ts, admin-orders.ts) só avisa
 * o que aconteceu; aqui o e-mail é montado e enviado. Nada disto lança erro:
 * e-mail que não sai não pode derrubar pedido, pagamento nem painel.
 */

export type OrderEvent = "pedido_recebido" | "pagamento_confirmado" | "arte_enviada" | "pedido_enviado";
export type NotifyOrder = (evento: OrderEvent, pedidoId: number) => void;

const TEMPLATES: Record<OrderEvent, { nome: string; render: (order: OrderEmailData) => EmailContent }> = {
  pedido_recebido: { nome: "Pedido recebido", render: orderReceivedEmail },
  pagamento_confirmado: { nome: "Pagamento confirmado", render: paymentConfirmedEmail },
  arte_enviada: { nome: "Arte enviada", render: artSentEmail },
  pedido_enviado: { nome: "Pedido enviado", render: orderShippedEmail },
};

/** Chama o aviso sem deixar um erro dele chegar a quem está mudando o pedido. */
export function safeNotify(notify: NotifyOrder | undefined, evento: OrderEvent, pedidoId: number) {
  try {
    notify?.(evento, pedidoId);
  } catch (error) {
    console.error(`Falha ao agendar o e-mail "${evento}"`, error);
  }
}

/** Monta e envia. Se não sair, o histórico do pedido mostra, para avisar a cliente de outro jeito. */
export async function sendOrderEmail(db: Database, evento: OrderEvent, pedidoId: number, send: SendEmail): Promise<boolean> {
  const template = TEMPLATES[evento];
  try {
    const pedido = db.select().from(pedidos).where(eq(pedidos.id, pedidoId)).get();
    if (!pedido) return false;
    const itens = db.select().from(pedidoItens).where(eq(pedidoItens.pedidoId, pedidoId)).orderBy(pedidoItens.id).all();
    const content = template.render({
      numero: pedido.numero,
      token: pedido.tokenAcesso,
      clienteNome: pedido.clienteNome,
      pagamentoMetodo: pedido.pagamentoMetodo,
      pago: pedido.pagamentoStatus === "aprovado",
      itens: itens.map((i) => ({ nome: i.produtoNome, quantidade: i.quantidade, precoUnitarioCentavos: i.precoUnitarioCentavos })),
      subtotalCentavos: pedido.subtotalCentavos,
      freteServico: pedido.freteServico,
      fretePrazo: pedido.fretePrazo,
      freteCentavos: pedido.freteCentavos,
      descontoCentavos: pedido.descontoCentavos,
      descontoDescricao: pedido.descontoDescricao,
      totalCentavos: pedido.totalCentavos,
      rastreio: pedido.codigoRastreio,
    });
    await send({ to: pedido.clienteEmail, ...content });
    return true;
  } catch (error) {
    // Só código e resposta do servidor: o erro completo pode trazer o e-mail da cliente
    const { code, responseCode } = error as { code?: string; responseCode?: number };
    console.error(`E-mail "${template.nome}" do pedido id ${pedidoId} não enviado (${[code, responseCode].filter(Boolean).join(" ") || "erro"})`);
    recordFailure(db, pedidoId, template.nome);
    return false;
  }
}

function recordFailure(db: Database, pedidoId: number, nome: string) {
  try {
    // Status lido agora: o pedido pode ter andado durante as tentativas
    const pedido = db.select({ status: pedidos.status }).from(pedidos).where(eq(pedidos.id, pedidoId)).get();
    if (!pedido) return;
    db.insert(pedidoHistorico)
      .values({
        pedidoId,
        status: pedido.status,
        autor: "E-mail",
        nota: `O e-mail "${nome}" não foi enviado. Avise a cliente pelo WhatsApp.`,
      })
      .run();
  } catch (error) {
    console.error("Falha ao registrar o e-mail não enviado", error);
  }
}
