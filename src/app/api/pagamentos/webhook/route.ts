import { after, NextResponse, type NextRequest } from "next/server";
import { isWebhookToken, webhookSchema, webhookStatus } from "@/server/asaas";
import { db } from "@/server/db";
import { notifyOrder } from "@/server/notify";
import { applyPaymentUpdate } from "@/server/orders";
import { closeCharge } from "@/server/payments";

/**
 * Avisos do Asaas sobre as cobranças, com ASAAS_WEBHOOK_TOKEN no cabeçalho
 * asaas-access-token. Só o 200 conta como entregue: depois de 15 falhas seguidas
 * o Asaas pausa a fila. Por isso, o que não é da loja (outro evento, cobrança
 * feita à mão no painel) também recebe 200. Repetições não mudam nada.
 */
export async function POST(request: NextRequest) {
  const token = process.env.ASAAS_WEBHOOK_TOKEN?.trim();
  if (!token) return NextResponse.json({ erro: "Webhook não configurado." }, { status: 503 });
  if (!isWebhookToken(request.headers.get("asaas-access-token"), token)) {
    return NextResponse.json({ erro: "Token inválido." }, { status: 401 });
  }

  const parsed = webhookSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 });

  const status = webhookStatus(parsed.data);
  const pagamentoId = parsed.data.payment?.id;
  if (!status || !pagamentoId) return NextResponse.json({ ok: true, resultado: "ignorado" });

  const resultado = applyPaymentUpdate(db, pagamentoId, status, notifyOrder);
  if (status === "expirado" && resultado === "ok") {
    // Vencida ainda dá para pagar no Asaas: encerra a cobrança do pedido que acabou de ser cancelado
    after(() =>
      closeCharge(pagamentoId).catch((error) => console.error(`Cobrança ${pagamentoId} não foi encerrada`, error)),
    );
  }
  return NextResponse.json({ ok: true, resultado });
}
