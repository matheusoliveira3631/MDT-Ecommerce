import { randomUUID } from "node:crypto";
import fs from "node:fs";
import Database from "better-sqlite3";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { TEST_ASAAS_URL, TEST_DATA, TEST_EMAILS, TEST_WEBHOOK_TOKEN } from "../../playwright.config";

export const PRODUTO = "/produto/caixa-milk-personalizada";

/** Personaliza a caixa milk e adiciona à sacola (no desktop, fecha a sacola lateral). */
export async function addToCart(page: Page, nome: string) {
  await page.goto(PRODUTO);
  await page.getByLabel("Nome na arte").fill(nome);
  await page.locator("form").getByRole("button", { name: "Adicionar à sacola" }).click();
  const drawer = page.getByRole("dialog", { name: /Sua sacola/ });
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    await expect(drawer).toBeVisible();
    // O Esc só fecha depois que a gaveta registra o listener (useEffect); sob carga,
    // o primeiro Esc podia chegar antes e o teste falhava de vez em quando
    await expect(async () => {
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden({ timeout: 1_000 });
    }).toPass({ timeout: 10_000 });
  }
}

export async function fillIdentification(page: Page, email = "maria@email.com") {
  await page.getByLabel("Nome completo").fill("Maria Souza");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("CPF").fill("52998224725");
  await page.getByLabel("WhatsApp").fill("35999998888");
  await page.getByLabel("CEP").fill("37200000");
  await expect(page.getByText("SEDEX")).toBeVisible();
  await page.getByLabel("Rua").fill("Rua das Flores");
  await page.getByLabel("Número").fill("10");
  await page.getByLabel("Bairro").fill("Centro");
  await page.getByLabel("Cidade").fill("Lavras");
  await page.getByLabel("Estado").selectOption("MG");
}

export const cartLabel = (page: Page) => page.locator('header a[href="/sacola"]');

export async function loginAs(page: Page, user: { email: string; senha: string }, voltar = "/conta") {
  await page.goto(`/entrar?voltar=${encodeURIComponent(voltar)}`);
  await page.getByLabel("E-mail").fill(user.email);
  await page.getByLabel("Senha").fill(user.senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((url) => url.pathname === voltar);
}

/** Id da cobrança do pedido, lido direto do banco de testes (o Asaas real mandaria no webhook). */
export function chargeIdOf(numero: string): string {
  const db = new Database(`${TEST_DATA}/loja.db`, { readonly: true });
  try {
    return (db.prepare("select pagamento_id from pedidos where numero = ?").get(numero) as { pagamento_id: string }).pagamento_id;
  } finally {
    db.close();
  }
}

/** Simula o aviso do Asaas sobre a cobrança do pedido. */
export function sendPaymentWebhook(
  request: APIRequestContext,
  numero: string,
  event: "PAYMENT_CONFIRMED" | "PAYMENT_RECEIVED" | "PAYMENT_OVERDUE" | "PAYMENT_REFUNDED",
  { token = TEST_WEBHOOK_TOKEN, billingType = "PIX" } = {},
) {
  return request.post("/api/pagamentos/webhook", {
    data: { id: `evt_${randomUUID()}`, event, payment: { object: "payment", id: chargeIdOf(numero), billingType } },
    headers: { "asaas-access-token": token },
  });
}

/** A cobrança do pedido como ficou no Asaas de teste. */
export async function asaasCharge(request: APIRequestContext, numero: string) {
  const response = await request.get(`${TEST_ASAAS_URL}/payments/${chargeIdOf(numero)}`, { headers: { access_token: "$aact_hmlg_teste" } });
  return (await response.json()) as { value: number; billingType: string; dueDate: string; externalReference: string; deleted: boolean };
}

/**
 * Cada teste que compra se apresenta com um IP próprio (como o Nginx repassa em
 * produção): o limite de 10 pedidos a cada 10 minutos por IP vale por cliente.
 */
export async function asNewVisitor(page: Page) {
  const n = () => Math.floor(Math.random() * 254) + 1;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${n()}.${n()}.${n()}` });
}

/** Cliente fecha um pedido (no Pix, se não disser outra forma); devolve o número e a URL da confirmação. */
export async function placeOrder(page: Page, nome: string, email?: string, pagamento = "Pix") {
  await asNewVisitor(page);
  await addToCart(page, nome);
  await page.goto("/checkout/identificacao");
  await fillIdentification(page, email);
  await page.getByRole("button", { name: "Continuar para o pagamento" }).click();
  await expect(page).toHaveURL(/\/checkout\/pagamento$/);
  await page.getByText(pagamento, { exact: true }).click();
  await page.getByLabel(/Li e concordo/).check();
  await page.getByRole("button", { name: "Finalizar pedido" }).click();
  await expect(page).toHaveURL(/\/checkout\/confirmacao\?pedido=MT\d{5}&token=/);
  const numero = (await page.getByRole("heading", { level: 1 }).textContent())!.match(/MT\d{5}/)![0];
  return { numero, url: page.url() };
}

export interface ReceivedEmail {
  para: string[];
  de: string;
  assunto: string;
  texto: string;
  html: string;
}

/** Espera o e-mail com este assunto (e destinatária) chegar ao SMTP de teste; exige que seja um só. */
export async function emailWithSubject(assunto: string, para?: string): Promise<ReceivedEmail> {
  let found: ReceivedEmail[] = [];
  await expect(() => {
    const files = fs.existsSync(TEST_EMAILS) ? fs.readdirSync(TEST_EMAILS).filter((f) => f.endsWith(".json")) : [];
    found = files
      .map((f) => JSON.parse(fs.readFileSync(`${TEST_EMAILS}/${f}`, "utf8")) as ReceivedEmail)
      .filter((e) => e.assunto === assunto && (!para || e.para.includes(para)));
    expect(found).toHaveLength(1);
  }).toPass({ timeout: 10_000 });
  return found[0];
}

export const SENHA = "senha-da-maria-1";
export const novoEmail = () => `maria-${randomUUID().slice(0, 8)}@teste.com`;

export async function criarConta(page: Page, email: string) {
  await page.goto("/criar-conta");
  await page.getByLabel("Nome completo").fill("Maria Souza");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Criar conta" }).click();
}

/** Caminho do link do e-mail (o endereço da loja nos testes não é o do servidor de testes). */
export async function linkDoEmail(assunto: string, para: string, pagina: string) {
  const { texto } = await emailWithSubject(assunto, para);
  const link = texto.match(new RegExp(`https?://\\S+(${pagina}\\?token=[\\w-]+)`));
  expect(link, texto).not.toBeNull();
  return link![1];
}
