import { randomUUID } from "node:crypto";
import type { PaymentMethod } from "@/lib/checkout";
import { asaasConfig, closeAsaasCharge, createAsaasCharge } from "./asaas";
import { paymentDeadline } from "./payment-deadline";

/*
 * Cobrança do pedido no Asaas. O resultado chega em /api/pagamentos/webhook.
 * Sem ASAAS_API_KEY, o pedido é aceito sem cobrança e a página dele pede para
 * combinar o pagamento pelo WhatsApp.
 */

export interface ChargeRequest {
  pedidoNumero: string;
  valorCentavos: number;
  metodo: PaymentMethod;
  cliente: { nome: string; email: string; cpf: string };
}

export interface Charge {
  id: string;
  status: "pendente" | "aprovado";
  /** O que a cliente precisa para pagar (QR Code, linha do boleto...); ver OrderView. */
  instrucoes: Record<string, string>;
  /** Até quando dá para pagar. `null`: sem prazo, o pedido não é cancelado sozinho. */
  expiraEm?: Date | null;
}

/** Id das cobranças que não existem no Asaas (loja sem chave). */
const MANUAL_PREFIX = "sim_";
export const isManualCharge = (pagamentoId: string | null) => pagamentoId?.startsWith(MANUAL_PREFIX) ?? false;

export async function createCharge(request: ChargeRequest): Promise<Charge> {
  const config = asaasConfig();
  if (!config) return { id: `${MANUAL_PREFIX}${randomUUID()}`, status: "pendente", instrucoes: {}, expiraEm: null };
  const charge = await createAsaasCharge(config, { ...request, expiraEm: paymentDeadline(request.metodo, new Date()) });
  return { ...charge, status: "pendente" };
}

/**
 * Encerra a cobrança de um pedido que vai ser cancelado. "paga": o dinheiro já
 * entrou. Lança erro quando não dá para saber.
 */
export async function closeCharge(pagamentoId: string): Promise<"encerrada" | "paga"> {
  if (isManualCharge(pagamentoId)) return "encerrada";
  const config = asaasConfig();
  if (!config) throw new Error("ASAAS_API_KEY sem valor: não dá para encerrar a cobrança.");
  return closeAsaasCharge(config, pagamentoId);
}
