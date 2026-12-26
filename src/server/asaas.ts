import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { PaymentMethod } from "@/lib/checkout";
import { toYmdBR } from "@/lib/dates";

/*
 * API do Asaas (https://docs.asaas.com). Sem acesso ao banco: recebe a
 * configuração pronta, para os testes usarem um `fetch` simulado.
 */

export interface AsaasConfig {
  apiKey: string;
  ambiente: "sandbox" | "producao";
  baseUrl: string;
  fetch?: typeof fetch;
}

const BASE_URLS = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  producao: "https://api.asaas.com/v3",
} as const;

const KEY_PREFIX = { sandbox: "$aact_hmlg_", producao: "$aact_prod_" } as const;

export class AsaasError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/**
 * A chave do Asaas tem cifrões, e o Next troca `$nome` por variável ao ler o
 * .env. Por isso ela é guardada sem eles, e os cifrões voltam aqui.
 */
export function restoreKey(raw: string): string {
  return raw.trim().replace(/^\$?aact_/, "$$aact_").replace(/::\$?aach_/, "::$$aach_");
}

/** Configuração do ambiente; `null` sem ASAAS_API_KEY. Lança erro se a chave não for do ambiente escolhido. */
export function asaasConfig(env: Record<string, string | undefined> = process.env): AsaasConfig | null {
  if (!env.ASAAS_API_KEY?.trim()) return null;
  // Só "producao" cobra de verdade: um valor vazio ou errado fica no sandbox
  const ambiente = env.ASAAS_AMBIENTE?.trim().toLowerCase() === "producao" ? "producao" : "sandbox";
  const apiKey = restoreKey(env.ASAAS_API_KEY);
  if (!apiKey.startsWith(KEY_PREFIX[ambiente])) {
    throw new AsaasError(
      `ASAAS_API_KEY não é uma chave de ${ambiente === "producao" ? "produção" : "sandbox"}. Confira ASAAS_AMBIENTE e grave a chave sem os cifrões ($).`,
    );
  }
  return { apiKey, ambiente, baseUrl: env.ASAAS_API_URL?.trim() || BASE_URLS[ambiente] };
}

export async function asaasRequest<T>(
  config: AsaasConfig,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
): Promise<T> {
  // Sem os parâmetros: a busca de cliente leva o CPF, que não pode parar no log
  const rota = `${method} ${path.split("?")[0]}`;
  let response: Response;
  try {
    response = await (config.fetch ?? fetch)(`${config.baseUrl}${path}`, {
      method,
      headers: {
        Accept: "application/json",
        "User-Agent": "MimosDaTati",
        access_token: config.apiKey,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new AsaasError(`Asaas fora do ar (${rota}): ${error instanceof Error ? error.message : error}`);
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errors = z.object({ errors: z.array(z.object({ description: z.string() })) }).safeParse(json);
    const motivo = errors.success ? errors.data.errors.map((e) => e.description).join(" ") : "sem detalhes";
    throw new AsaasError(`Asaas respondeu ${response.status} (${rota}): ${motivo.slice(0, 300)}`, response.status);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new AsaasError(`Resposta inesperada do Asaas (${rota}).`);
  return parsed.data;
}

const segment = (id: string) => encodeURIComponent(id);

const customerSchema = z.object({
  id: z.string().min(1),
  name: z.string().nullish(),
  email: z.string().nullish(),
  notificationDisabled: z.boolean().nullish(),
  deleted: z.boolean().nullish(),
});

export interface AsaasCustomer {
  nome: string;
  email: string;
  cpf: string;
}

/**
 * Cliente do Asaas para o CPF. Quem já existe é atualizada com os dados deste
 * pedido: o boleto e a página do cartão mostram o nome do cadastro.
 */
async function ensureCustomer(config: AsaasConfig, cliente: AsaasCustomer): Promise<string> {
  const cpfCnpj = cliente.cpf.replace(/\D/g, "");
  // Os e-mails do pedido saem da loja: sem avisos duplicados (e cobrados) do Asaas
  const dados = { name: cliente.nome, email: cliente.email, cpfCnpj, notificationDisabled: true };
  const found = await asaasRequest(config, "GET", `/customers?cpfCnpj=${cpfCnpj}&limit=10`, z.object({ data: z.array(customerSchema) }));
  const existing = found.data.find((c) => !c.deleted);
  if (!existing) return (await asaasRequest(config, "POST", "/customers", customerSchema, dados)).id;
  if (existing.name !== dados.name || existing.email !== dados.email || !existing.notificationDisabled) {
    await asaasRequest(config, "PUT", `/customers/${segment(existing.id)}`, customerSchema, dados);
  }
  return existing.id;
}

const BILLING_TYPE = { pix: "PIX", boleto: "BOLETO", cartao: "CREDIT_CARD" } as const satisfies Record<PaymentMethod, string>;

const httpsUrl = z.url({ protocol: /^https$/ });

const chargeSchema = z.object({
  id: z.string().min(1),
  invoiceUrl: httpsUrl.nullish(),
  bankSlipUrl: httpsUrl.nullish(),
});

const pixSchema = z.object({ encodedImage: z.string().min(1), payload: z.string().min(1), expirationDate: z.string().nullish() });

export interface AsaasChargeRequest {
  pedidoNumero: string;
  valorCentavos: number;
  metodo: PaymentMethod;
  cliente: AsaasCustomer;
  /** Até quando dá para pagar. */
  expiraEm: Date;
}

export interface AsaasCharge {
  id: string;
  /** O que a página do pedido mostra para a cliente pagar. */
  instrucoes: Record<string, string>;
  expiraEm: Date;
}

/** Cria a cobrança e busca os dados para pagar. Se eles não vierem, apaga a cobrança e lança o erro. */
export async function createAsaasCharge(config: AsaasConfig, request: AsaasChargeRequest): Promise<AsaasCharge> {
  const customer = await ensureCustomer(config, request.cliente);
  const charge = await asaasRequest(config, "POST", "/payments", chargeSchema, {
    customer,
    billingType: BILLING_TYPE[request.metodo],
    value: request.valorCentavos / 100,
    // O Asaas só aceita o dia; a hora exata do Pix e do cartão é a loja que controla
    dueDate: toYmdBR(request.expiraEm),
    description: `Pedido ${request.pedidoNumero}`,
    externalReference: request.pedidoNumero,
  });

  try {
    const { instrucoes, expiraEm } = await paymentInstructions(config, request, charge);
    // Cobrança de teste não pode passar por uma de verdade
    if (config.ambiente === "sandbox") instrucoes.teste = "1";
    return { id: charge.id, instrucoes, expiraEm: expiraEm ?? request.expiraEm };
  } catch (error) {
    // Sem os dados para pagar, o pedido é cancelado: não deixa a cobrança solta
    await deleteCharge(config, charge.id).catch((e) => console.error(`Cobrança ${charge.id} ficou aberta no Asaas`, e));
    throw error;
  }
}

async function paymentInstructions(
  config: AsaasConfig,
  request: AsaasChargeRequest,
  charge: z.infer<typeof chargeSchema>,
): Promise<{ instrucoes: Record<string, string>; expiraEm?: Date }> {
  if (request.metodo === "cartao") {
    if (!charge.invoiceUrl) throw new AsaasError("O Asaas não devolveu a página de pagamento do cartão.");
    return { instrucoes: { faturaUrl: charge.invoiceUrl } };
  }

  if (request.metodo === "pix") {
    const qr = await asaasRequest(config, "GET", `/payments/${segment(charge.id)}/pixQrCode`, pixSchema);
    // Sem chave Pix na conta, o QR Code do Asaas só vale até o fim do dia
    const fim = qr.expirationDate ? new Date(`${qr.expirationDate.trim().replace(" ", "T")}-03:00`) : null;
    return {
      instrucoes: { pixCopiaECola: qr.payload, pixQrCode: qr.encodedImage },
      expiraEm: fim && fim < request.expiraEm ? fim : undefined,
    };
  }

  const instrucoes: Record<string, string> = {};
  if (charge.bankSlipUrl) instrucoes.boletoUrl = charge.bankSlipUrl;
  try {
    const linha = await asaasRequest(
      config,
      "GET",
      `/payments/${segment(charge.id)}/identificationField`,
      z.object({ identificationField: z.string().min(1) }),
    );
    instrucoes.linhaDigitavel = linha.identificationField;
  } catch (error) {
    // Com o PDF, dá para pagar sem a linha digitável
    if (!instrucoes.boletoUrl) throw error;
    console.error("Boleto sem linha digitável", error);
  }
  return { instrucoes };
}

const deleteCharge = (config: AsaasConfig, id: string) =>
  asaasRequest(config, "DELETE", `/payments/${segment(id)}`, z.object({ deleted: z.literal(true) }));

const PAID = new Set(["CONFIRMED", "RECEIVED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED"]);

/**
 * Encerra a cobrança de um pedido que não vai mais ser pago, para a cliente não
 * pagar um pedido cancelado. "paga": o dinheiro já entrou e ela não foi mexida.
 * Lança erro quando não dá para ter certeza (Asaas fora do ar, cartão em análise).
 */
export async function closeAsaasCharge(config: AsaasConfig, id: string): Promise<"encerrada" | "paga"> {
  let charge;
  try {
    charge = await asaasRequest(config, "GET", `/payments/${segment(id)}`, z.object({ status: z.string(), deleted: z.boolean().nullish() }));
  } catch (error) {
    if (error instanceof AsaasError && error.status === 404) return "encerrada";
    throw error;
  }
  if (charge.deleted || charge.status === "REFUNDED") return "encerrada";
  if (PAID.has(charge.status)) return "paga";
  if (charge.status !== "PENDING" && charge.status !== "OVERDUE") {
    throw new AsaasError(`A cobrança ${id} está em ${charge.status} e não pode ser encerrada agora.`);
  }
  await deleteCharge(config, id);
  return "encerrada";
}

export const webhookSchema = z.object({
  event: z.string(),
  payment: z.object({ id: z.string().min(1), billingType: z.string().nullish() }).nullish(),
});

/** O que o evento muda no pedido; `null` para os que não mudam nada. */
export function webhookStatus({ event, payment }: z.infer<typeof webhookSchema>): "aprovado" | "expirado" | "estornado" | null {
  switch (event) {
    // Cartão e boleto mandam os dois (o segundo, dias depois); o Pix, só o RECEIVED
    case "PAYMENT_CONFIRMED":
    case "PAYMENT_RECEIVED":
      return "aprovado";
    case "PAYMENT_OVERDUE":
      // Boleto pago no último dia vence no Asaas antes de compensar: quem cancela é a rotina de expiração, com folga
      return payment?.billingType === "BOLETO" ? null : "expirado";
    case "PAYMENT_REFUNDED":
      return "estornado";
    default:
      return null;
  }
}

/** Compara o cabeçalho asaas-access-token com ASAAS_WEBHOOK_TOKEN em tempo constante. */
export function isWebhookToken(received: string | null, expected: string): boolean {
  if (!received) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(received), hash(expected));
}
