import { and, eq } from "drizzle-orm";
import type { Database } from "./db/connect";
import { pedidos } from "./db/schema";
import type { NotifyOrder } from "./order-emails";
import { applyPaymentUpdate, cancelOrder } from "./orders";
import { cancelableFrom } from "./payment-deadline";
import type { closeCharge } from "./payments";

/*
 * Pedidos que ninguém pagou: cancela e devolve o estoque. Roda por um timer
 * (scripts/expirar-pedidos.ts), em outro processo, com a loja no ar.
 */

export interface ExpireDeps {
  closeCharge: typeof closeCharge;
  notify?: NotifyOrder;
  agora?: Date;
  /** Só devolve os vencidos, sem mudar nada nem falar com o gateway. */
  simular?: boolean;
}

export interface ExpireResult {
  /** Vencidos encontrados nesta rodada. */
  vencidos: string[];
  cancelados: string[];
  /** O gateway diz que foi pago, mas o aviso não tinha chegado. */
  pagos: string[];
  /** O gateway não respondeu: ficam para a próxima rodada. */
  falhas: string[];
}

export async function expireOrders(db: Database, deps: ExpireDeps): Promise<ExpireResult> {
  const agora = deps.agora ?? new Date();
  const result: ExpireResult = { vencidos: [], cancelados: [], pagos: [], falhas: [] };
  const vencidos = db
    .select()
    .from(pedidos)
    .where(and(eq(pedidos.status, "aguardando_pagamento"), eq(pedidos.pagamentoStatus, "pendente")))
    .all()
    // Sem prazo, o pagamento foi combinado fora do gateway: só a loja cancela
    .filter((p) => p.pagamentoExpiraEm && agora >= cancelableFrom(p.pagamentoMetodo, p.pagamentoExpiraEm));
  result.vencidos = vencidos.map((p) => p.numero);
  if (deps.simular) return result;

  for (const pedido of vencidos) {
    try {
      // Sem id, a cobrança nunca chegou a ser criada
      if (pedido.pagamentoId && (await deps.closeCharge(pedido.pagamentoId)) === "paga") {
        applyPaymentUpdate(db, pedido.pagamentoId, "aprovado", deps.notify);
        result.pagos.push(pedido.numero);
        continue;
      }
      // O webhook pode ter confirmado enquanto o gateway respondia: só cancela se ainda estiver pendente
      const cancelou = cancelOrder(db, pedido.id, {
        pagamentoStatus: "expirado",
        autor: "Loja",
        nota: "O prazo para pagar acabou.",
        sePendente: true,
      });
      if (cancelou) result.cancelados.push(pedido.numero);
    } catch (error) {
      console.error(`Pedido ${pedido.numero}: não foi possível expirar`, error instanceof Error ? error.message : error);
      result.falhas.push(pedido.numero);
    }
  }
  return result;
}
