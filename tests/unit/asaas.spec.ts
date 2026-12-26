import { expect, test } from "@playwright/test";
import {
  asaasConfig,
  closeAsaasCharge,
  createAsaasCharge,
  isWebhookToken,
  restoreKey,
  webhookStatus,
  type AsaasChargeRequest,
  type AsaasConfig,
} from "../../src/server/asaas";
import { paymentDeadline } from "../../src/server/payment-deadline";
import { createCharge } from "../../src/server/payments";

interface Chamada {
  rota: string;
  corpo?: Record<string, unknown>;
  headers: Record<string, string>;
}

/** Asaas simulado: cada rota devolve um JSON, ou [status, JSON]. */
function asaas(respostas: Record<string, unknown>) {
  const chamadas: Chamada[] = [];
  const config: AsaasConfig = {
    apiKey: "$aact_hmlg_x",
    ambiente: "sandbox",
    baseUrl: "https://asaas.teste/v3",
    fetch: (async (url: string, init: RequestInit) => {
      const rota = `${init.method} ${url.replace("https://asaas.teste/v3", "")}`;
      chamadas.push({ rota, corpo: init.body ? JSON.parse(init.body as string) : undefined, headers: init.headers as Record<string, string> });
      const resposta = respostas[rota];
      if (resposta === undefined) throw new Error(`rota sem resposta: ${rota}`);
      const [status, json] = Array.isArray(resposta) ? resposta : [200, resposta];
      return Response.json(json, { status });
    }) as typeof fetch,
  };
  return { config, chamadas };
}

const pedido = (extra: Partial<AsaasChargeRequest> = {}): AsaasChargeRequest => ({
  pedidoNumero: "MT00042",
  valorCentavos: 12590,
  metodo: "pix",
  cliente: { nome: "Maria Souza", email: "maria@email.com", cpf: "529.982.247-25" },
  // 23h30 do dia 27 em Brasília, já dia 28 em UTC
  expiraEm: new Date("2026-12-28T02:30:00Z"),
  ...extra,
});

const BUSCA = "GET /customers?cpfCnpj=52998224725&limit=10";
const MARIA = { id: "cus_1", name: "Maria Souza", email: "maria@email.com", notificationDisabled: true };
const COBRANCA = { id: "pay_1", invoiceUrl: "https://asaas.teste/i/1", bankSlipUrl: "https://asaas.teste/b/1" };

test("chave: recoloca os cifrões que o .env não aceita e confere o ambiente", () => {
  const completa = "$aact_hmlg_000abc::11-22::$aach_33";
  expect(restoreKey("aact_hmlg_000abc::11-22::aach_33")).toBe(completa);
  expect(restoreKey(completa)).toBe(completa);

  expect(asaasConfig({})).toBeNull();
  expect(asaasConfig({ ASAAS_API_KEY: "aact_hmlg_1" })).toMatchObject({ ambiente: "sandbox", baseUrl: "https://api-sandbox.asaas.com/v3" });
  expect(asaasConfig({ ASAAS_API_KEY: "aact_prod_1", ASAAS_AMBIENTE: "producao" })).toMatchObject({ baseUrl: "https://api.asaas.com/v3" });
  // Chave de produção sem ASAAS_AMBIENTE=producao, o contrário, e a chave que o Next estragou
  expect(() => asaasConfig({ ASAAS_API_KEY: "aact_prod_1" })).toThrow(/sandbox/);
  expect(() => asaasConfig({ ASAAS_API_KEY: "aact_hmlg_1", ASAAS_AMBIENTE: "producao" })).toThrow(/produção/);
  expect(() => asaasConfig({ ASAAS_API_KEY: "::11-22::" })).toThrow(/cifrões/);
});

test("Pix: cria a cliente pelo CPF e cobra o valor do servidor, com o dia de Brasília", async () => {
  const { config, chamadas } = asaas({
    [BUSCA]: { data: [] },
    "POST /customers": MARIA,
    "POST /payments": COBRANCA,
    "GET /payments/pay_1/pixQrCode": { encodedImage: "cG5n", payload: "000201", expirationDate: "2027-12-27 23:59:59" },
  });
  const cobranca = await createAsaasCharge(config, pedido());
  expect(cobranca).toEqual({
    id: "pay_1",
    instrucoes: { pixCopiaECola: "000201", pixQrCode: "cG5n", teste: "1" },
    expiraEm: new Date("2026-12-28T02:30:00Z"),
  });
  expect(chamadas[1].corpo).toEqual({ name: "Maria Souza", email: "maria@email.com", cpfCnpj: "52998224725", notificationDisabled: true });
  expect(chamadas[2].corpo).toMatchObject({ customer: "cus_1", billingType: "PIX", value: 125.9, dueDate: "2026-12-27", externalReference: "MT00042" });
  expect(chamadas[2].headers).toMatchObject({ access_token: "$aact_hmlg_x" });
});

test("sem chave Pix na conta, vale o prazo menor do QR Code", async () => {
  const { config } = asaas({
    [BUSCA]: { data: [MARIA] },
    "POST /payments": COBRANCA,
    "GET /payments/pay_1/pixQrCode": { encodedImage: "cG5n", payload: "000201", expirationDate: "2026-12-26 23:59:59" },
  });
  expect((await createAsaasCharge(config, pedido())).expiraEm).toEqual(new Date("2026-12-27T02:59:59Z"));
});

test("cliente que já existe é reaproveitada, e atualizada se os dados mudaram", async () => {
  const respostas = { "POST /payments": COBRANCA, "PUT /customers/cus_1": MARIA };
  const igual = asaas({ ...respostas, [BUSCA]: { data: [MARIA] } });
  const cobranca = await createAsaasCharge(igual.config, pedido({ metodo: "cartao" }));
  expect(cobranca.instrucoes).toEqual({ faturaUrl: "https://asaas.teste/i/1", teste: "1" });
  expect(igual.chamadas.map((c) => c.rota)).toEqual([BUSCA, "POST /payments"]);

  const mudou = asaas({ ...respostas, [BUSCA]: { data: [{ ...MARIA, name: "Outra" }] } });
  await createAsaasCharge(mudou.config, pedido({ metodo: "cartao" }));
  expect(mudou.chamadas.map((c) => c.rota)).toEqual([BUSCA, "PUT /customers/cus_1", "POST /payments"]);
});

test("boleto: linha digitável e PDF; sem a linha, o PDF basta", async () => {
  const LINHA = "GET /payments/pay_1/identificationField";
  const base = { [BUSCA]: { data: [MARIA] }, "POST /payments": COBRANCA };
  const completo = asaas({ ...base, [LINHA]: { identificationField: "0019" } });
  expect((await createAsaasCharge(completo.config, pedido({ metodo: "boleto" }))).instrucoes).toEqual({
    boletoUrl: "https://asaas.teste/b/1",
    linhaDigitavel: "0019",
    teste: "1",
  });
  const semLinha = asaas({ ...base, [LINHA]: [500, null] });
  expect((await createAsaasCharge(semLinha.config, pedido({ metodo: "boleto" }))).instrucoes.linhaDigitavel).toBeUndefined();
});

test("sem o QR Code, apaga a cobrança e falha; o erro não leva o CPF", async () => {
  const { config, chamadas } = asaas({
    [BUSCA]: { data: [MARIA] },
    "POST /payments": COBRANCA,
    "GET /payments/pay_1/pixQrCode": [400, { errors: [{ description: "Sem chave Pix." }] }],
    "DELETE /payments/pay_1": { deleted: true, id: "pay_1" },
  });
  await expect(createAsaasCharge(config, pedido())).rejects.toThrow("Sem chave Pix.");
  expect(chamadas.at(-1)!.rota).toBe("DELETE /payments/pay_1");

  const recusado = asaas({ [BUSCA]: [401, null] });
  const erro = await createAsaasCharge(recusado.config, pedido()).catch((e: Error) => e.message);
  expect(erro).toContain("401");
  expect(erro).not.toContain("52998224725");
});

test("encerrar a cobrança: apaga a pendente, não mexe na paga e não chuta na dúvida", async () => {
  const GET = "GET /payments/pay_1";
  const DELETE = "DELETE /payments/pay_1";
  const aberta = asaas({ [GET]: { status: "OVERDUE" }, [DELETE]: { deleted: true } });
  expect(await closeAsaasCharge(aberta.config, "pay_1")).toBe("encerrada");
  expect(aberta.chamadas).toHaveLength(2);

  const paga = asaas({ [GET]: { status: "CONFIRMED" } });
  expect(await closeAsaasCharge(paga.config, "pay_1")).toBe("paga");
  expect(await closeAsaasCharge(asaas({ [GET]: [404, null] }).config, "pay_1")).toBe("encerrada");
  expect(await closeAsaasCharge(asaas({ [GET]: { status: "PENDING", deleted: true } }).config, "pay_1")).toBe("encerrada");
  await expect(closeAsaasCharge(asaas({ [GET]: { status: "AWAITING_RISK_ANALYSIS" } }).config, "pay_1")).rejects.toThrow();
  await expect(closeAsaasCharge(asaas({ [GET]: [500, null] }).config, "pay_1")).rejects.toThrow();
  // Paga entre a consulta e a exclusão: o Asaas recusa apagar
  await expect(closeAsaasCharge(asaas({ [GET]: { status: "PENDING" }, [DELETE]: [400, null] }).config, "pay_1")).rejects.toThrow();
});

test("eventos do webhook: boleto vencido não cancela na hora", () => {
  const de = (event: string, billingType = "PIX") => webhookStatus({ event, payment: { id: "pay_1", billingType } });
  expect(de("PAYMENT_CONFIRMED", "CREDIT_CARD")).toBe("aprovado");
  expect(de("PAYMENT_RECEIVED")).toBe("aprovado");
  expect(de("PAYMENT_OVERDUE")).toBe("expirado");
  expect(de("PAYMENT_OVERDUE", "BOLETO")).toBeNull();
  expect(de("PAYMENT_REFUNDED")).toBe("estornado");
  expect(de("PAYMENT_CREATED")).toBeNull();
});

test("token do webhook", () => {
  expect(isWebhookToken("abc", "abc")).toBe(true);
  expect(isWebhookToken("abcd", "abc")).toBe(false);
  expect(isWebhookToken("", "abc")).toBe(false);
  expect(isWebhookToken(null, "abc")).toBe(false);
});

test("sem ASAAS_API_KEY, o pedido é aceito para combinar o pagamento e sem prazo", async () => {
  const antes = process.env.ASAAS_API_KEY;
  delete process.env.ASAAS_API_KEY;
  try {
    const { pedidoNumero, valorCentavos, metodo, cliente } = pedido();
    expect(await createCharge({ pedidoNumero, valorCentavos, metodo, cliente })).toMatchObject({ status: "pendente", instrucoes: {}, expiraEm: null });
  } finally {
    if (antes !== undefined) process.env.ASAAS_API_KEY = antes;
  }
});

test("validade: Pix e cartão em 24 horas; boleto até o fim do 3º dia em Brasília", () => {
  // 23h30 do dia 26 em Brasília
  const agora = new Date("2026-12-27T02:30:00Z");
  expect(paymentDeadline("pix", agora)).toEqual(new Date("2026-12-28T02:30:00Z"));
  expect(paymentDeadline("cartao", agora)).toEqual(new Date("2026-12-28T02:30:00Z"));
  expect(paymentDeadline("boleto", agora)).toEqual(new Date("2026-12-30T02:59:59.999Z"));
});
