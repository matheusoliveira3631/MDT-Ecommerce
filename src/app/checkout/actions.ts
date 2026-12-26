"use server";

import { headers } from "next/headers";
import { getCurrentUser } from "@/server/auth";
import { db } from "@/server/db";
import { notifyOrder } from "@/server/notify";
import { createOrder, getOrderForCustomer, type CreateOrderResult } from "@/server/orders";
import { createCharge } from "@/server/payments";
import { rateLimit } from "@/server/rate-limit";
import { quoteShipping } from "@/server/shipping";

/** Fecha o pedido: tudo o que é cobrado é recalculado no servidor. */
export async function placeOrderAction(input: unknown): Promise<CreateOrderResult> {
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  // 10 tentativas de pedido a cada 10 minutos por IP
  if (!rateLimit(`pedido:${ip}`, 10, 10 * 60 * 1000).ok) {
    return { ok: false, error: "Muitas tentativas seguidas. Espere alguns minutos e tente de novo." };
  }
  const user = await getCurrentUser();
  const payload = typeof input === "object" && input ? { ...input, usuarioId: user?.id ?? null } : input;
  return createOrder(db, payload, { quoteShipping, createCharge, notify: notifyOrder });
}

/** Situação do pedido para a página de confirmação se atualizar quando o pagamento cair; exige o token. */
export async function orderStatusAction(numero: string, token: string): Promise<string | null> {
  if (typeof numero !== "string" || typeof token !== "string") return null;
  const order = getOrderForCustomer(db, numero, token);
  return order && `${order.status}:${order.pagamento.status}`;
}
