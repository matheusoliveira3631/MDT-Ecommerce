import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { createDatabase, type Database } from "../../src/server/db/connect";
import { pedidoHistorico, pedidos, produtos } from "../../src/server/db/schema";
import { seedCatalog } from "../../src/server/db/seed";
import { expireOrders } from "../../src/server/expire-orders";
import { applyPaymentUpdate, createOrder } from "../../src/server/orders";
import { cancelableFrom, paymentDeadline } from "../../src/server/payment-deadline";
import type { Charge } from "../../src/server/payments";

const HORA = 60 * 60 * 1000;
let db: Database;
let chargeCount = 0;

const estoque = () => db.select().from(produtos).where(eq(produtos.slug, "caixa-milk-personalizada")).get()!.estoque;
const pedido = (numero: string) => db.select().from(pedidos).where(eq(pedidos.numero, numero)).get()!;
const encerra = async () => "encerrada" as const;
const daquiA = (horas: number) => new Date(Date.now() + horas * HORA);

async function novoPedido(pagamento: "pix" | "cartao" | "boleto" = "pix", charge: Partial<Charge> = {}) {
  const result = await createOrder(
    db,
    {
      chaveIdempotencia: crypto.randomUUID(),
      itens: [{ produtoSlug: "caixa-milk-personalizada", quantidade: 20, personalizacao: { tema: "Safari", nome: "Helena", cor: "Lilás" } }],
      cliente: { nome: "Maria Souza", email: "maria@email.com", cpf: "529.982.247-25", whatsapp: "(35) 99999-8888" },
      endereco: { cep: "37200-000", rua: "Rua A", numero: "10", bairro: "Centro", cidade: "Lavras", uf: "MG" },
      freteServico: "PAC",
      pagamento,
    },
    {
      quoteShipping: async () => [{ servico: "PAC", prazo: "8 dias úteis", valorCentavos: 2590 }],
      createCharge: async () => ({ id: `cob_${++chargeCount}`, status: "pendente", instrucoes: {}, ...charge }),
    },
  );
  if (!result.ok) throw new Error(result.error);
  return pedido(result.numero);
}

test.beforeEach(() => {
  db = createDatabase(":memory:");
  seedCatalog(db);
  db.update(produtos).set({ precoBaseCentavos: 550, precoPixCentavos: 500, estoque: 100 }).where(eq(produtos.slug, "caixa-milk-personalizada")).run();
});

test("prazo: Pix e cartão em 24 horas, boleto até o fim do terceiro dia em Brasília", () => {
  const sabado22h = new Date("2026-12-27T01:00:00Z"); // 26/12, 22h em Brasília
  expect(paymentDeadline("pix", sabado22h).toISOString()).toBe("2026-12-28T01:00:00.000Z");
  expect(paymentDeadline("cartao", sabado22h).toISOString()).toBe("2026-12-28T01:00:00.000Z");
  expect(paymentDeadline("boleto", sabado22h).toISOString()).toBe("2026-12-30T02:59:59.999Z");
});

test("folga: 1 hora no Pix; no boleto, 3 dias úteis pulando o fim de semana", () => {
  const vence = new Date("2027-01-08T15:00:00Z"); // sexta
  expect(cancelableFrom("pix", vence).toISOString()).toBe("2027-01-08T16:00:00.000Z");
  // Segunda, terça e quarta: fim do dia 13 em Brasília
  expect(cancelableFrom("boleto", vence).toISOString()).toBe("2027-01-14T02:59:59.999Z");
});

test("Pix vencido é cancelado, devolve o estoque uma vez e encerra a cobrança", async () => {
  const p = await novoPedido();
  expect(estoque()).toBe(80);
  const encerradas: string[] = [];
  const closeCharge = async (id: string) => {
    encerradas.push(id);
    return "encerrada" as const;
  };

  // Vencido há meia hora: ainda na folga
  expect((await expireOrders(db, { closeCharge, agora: daquiA(24.5) })).vencidos).toEqual([]);
  expect(encerradas).toEqual([]);

  const result = await expireOrders(db, { closeCharge, agora: daquiA(25.1) });
  expect(result).toEqual({ vencidos: [p.numero], cancelados: [p.numero], pagos: [], falhas: [] });
  expect(encerradas).toEqual([p.pagamentoId]);
  expect(pedido(p.numero)).toMatchObject({ status: "cancelado", pagamentoStatus: "expirado", estoqueDevolvido: true });
  expect(estoque()).toBe(100);
  const historico = db.select().from(pedidoHistorico).where(eq(pedidoHistorico.pedidoId, p.id)).all();
  expect(historico.at(-1)).toMatchObject({ status: "cancelado", autor: "Loja", nota: "O prazo para pagar acabou." });

  expect((await expireOrders(db, { closeCharge, agora: daquiA(48) })).vencidos).toEqual([]);
  expect(estoque()).toBe(100);
});

test("boleto não cai no prazo do Pix", async () => {
  await novoPedido("boleto");
  expect((await expireOrders(db, { closeCharge: encerra, agora: daquiA(72) })).vencidos).toEqual([]);
  expect((await expireOrders(db, { closeCharge: encerra, agora: daquiA(24 * 11) })).cancelados).toHaveLength(1);
});

test("vale o vencimento que o gateway informou; sem vencimento, não expira", async () => {
  const curto = await novoPedido("pix", { expiraEm: daquiA(2) });
  const combinado = await novoPedido("pix", { expiraEm: null });
  expect(combinado.pagamentoExpiraEm).toBeNull();
  expect((await expireOrders(db, { closeCharge: encerra, agora: daquiA(4) })).cancelados).toEqual([curto.numero]);
  expect((await expireOrders(db, { closeCharge: encerra, agora: daquiA(24 * 365) })).vencidos).toEqual([]);
  expect(pedido(combinado.numero).status).toBe("aguardando_pagamento");
});

test("pedido pago não expira", async () => {
  const p = await novoPedido();
  applyPaymentUpdate(db, p.pagamentoId!, "aprovado");
  expect((await expireOrders(db, { closeCharge: encerra, agora: daquiA(100) })).vencidos).toEqual([]);
  expect(estoque()).toBe(80);
});

test("pago no gateway sem o aviso ter chegado: confirma em vez de cancelar", async () => {
  const p = await novoPedido();
  const avisos: string[] = [];
  const result = await expireOrders(db, { closeCharge: async () => "paga", notify: (e) => avisos.push(e), agora: daquiA(30) });
  expect(result).toMatchObject({ cancelados: [], pagos: [p.numero] });
  expect(pedido(p.numero)).toMatchObject({ status: "aguardando_arte", pagamentoStatus: "aprovado" });
  expect(avisos).toEqual(["pagamento_confirmado"]);
  expect(estoque()).toBe(80);
});

test("webhook que confirma enquanto a cobrança é encerrada vence o cancelamento", async () => {
  const p = await novoPedido();
  const closeCharge = async (id: string) => {
    applyPaymentUpdate(db, id, "aprovado");
    return "encerrada" as const;
  };
  expect((await expireOrders(db, { closeCharge, agora: daquiA(30) })).cancelados).toEqual([]);
  expect(pedido(p.numero).status).toBe("aguardando_arte");
  expect(estoque()).toBe(80);
});

test("gateway fora do ar: o pedido fica para a próxima rodada e os outros seguem", async () => {
  const a = await novoPedido();
  const b = await novoPedido();
  const closeCharge = async (id: string) => {
    if (id === a.pagamentoId) throw new Error("fora do ar");
    return "encerrada" as const;
  };
  expect(await expireOrders(db, { closeCharge, agora: daquiA(30) })).toMatchObject({ cancelados: [b.numero], falhas: [a.numero] });
  expect(pedido(a.numero).status).toBe("aguardando_pagamento");
  expect((await expireOrders(db, { closeCharge: encerra, agora: daquiA(31) })).cancelados).toEqual([a.numero]);
  expect(estoque()).toBe(100);
});

test("simular lista os vencidos sem mudar nada", async () => {
  const p = await novoPedido();
  const closeCharge = async (): Promise<"encerrada"> => {
    throw new Error("não devia falar com o gateway");
  };
  expect(await expireOrders(db, { closeCharge, simular: true, agora: daquiA(30) })).toMatchObject({ vencidos: [p.numero], cancelados: [], falhas: [] });
  expect(pedido(p.numero).status).toBe("aguardando_pagamento");
});
