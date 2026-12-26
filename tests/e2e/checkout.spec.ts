import path from "node:path";
import { expect, test } from "@playwright/test";
import { TEST_USERS, TEST_WEBHOOK_TOKEN } from "../../playwright.config";
import { addToCart, asaasCharge, asNewVisitor, cartLabel, fillIdentification, loginAs, placeOrder, sendPaymentWebhook } from "./helpers";

test("sem itens, o checkout volta para a sacola", async ({ page }) => {
  await page.goto("/checkout/pagamento");
  await expect(page).toHaveURL(/\/sacola$/);
});

test("compra completa: identificação, pagamento e confirmação", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await asNewVisitor(page);
  await addToCart(page, "Helena");

  await page.goto("/checkout/pagamento");
  await expect(page).toHaveURL(/\/checkout\/identificacao$/);

  await page.getByRole("button", { name: "Continuar para o pagamento" }).click();
  await expect(page.getByLabel("Nome completo")).toBeFocused();

  await fillIdentification(page);
  await page.getByLabel("CPF").fill("52998224724");
  await page.getByRole("button", { name: "Continuar para o pagamento" }).click();
  await expect(page.getByText("CPF inválido. Confira os 11 números.")).toBeVisible();
  await expect(page.getByLabel("CPF")).toBeFocused();
  await page.getByLabel("CPF").fill("52998224725");
  // 20 × R$ 5,50 + frete PAC simulado (R$ 25,90)
  await expect(page.locator("aside dl")).toContainText("R$ 25,90");
  await expect(page.locator("aside dl")).toContainText("R$ 135,90");
  await page.getByRole("button", { name: "Continuar para o pagamento" }).click();

  await expect(page).toHaveURL(/\/checkout\/pagamento$/);
  await expect(page.getByText("Rua das Flores, 10")).toBeVisible();
  await page.getByText("Cartão de crédito", { exact: true }).click();
  await expect(page.getByText("Página segura do Asaas")).toBeVisible();
  await page.getByText("Pix", { exact: true }).click();

  await page.getByRole("button", { name: "Finalizar pedido" }).click();
  await expect(page.getByText("Para continuar, confirme que leu a política de trocas.")).toBeVisible();
  await page.getByLabel(/Li e concordo/).check();
  await page.getByRole("button", { name: "Finalizar pedido" }).click();

  await expect(page).toHaveURL(/\/checkout\/confirmacao\?pedido=MT\d{5}&token=/);
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(/^Pedido MT\d{5} recebido$/);
  const numero = (await heading.textContent())!.match(/MT\d{5}/)![0];
  // Pix: 20 × R$ 5,00 (preço do Pix) + frete R$ 25,90, calculado no servidor
  await expect(page.getByText("Pague R$ 125,90")).toBeVisible();
  await expect(page.getByRole("img", { name: "QR Code do Pix" })).toHaveJSProperty("naturalWidth", 1);
  await expect(page.getByLabel("Pix copia e cola")).toHaveValue(/^00020126pix-pay_teste/);
  await expect(page.getByText("Loja em modo de teste")).toBeVisible();
  expect(await asaasCharge(page.request, numero)).toMatchObject({ value: 125.9, billingType: "PIX", externalReference: numero });
  await expect(page.locator("[aria-current=step]")).toContainText("Pedido recebido");
  await page.getByRole("button", { name: "Copiar" }).click();
  await expect(page.getByText("Código copiado")).toBeVisible();

  // Sem o token, ninguém vê o pedido
  expect((await page.request.get(`/checkout/confirmacao?pedido=${numero}`)).status()).toBe(404);
  expect((await page.request.get(`/checkout/confirmacao?pedido=${numero}&token=errado`)).status()).toBe(404);

  // Webhook do Asaas: token inválido é recusado; o válido confirma o pagamento
  expect((await sendPaymentWebhook(page.request, numero, "PAYMENT_RECEIVED", { token: "errado" })).status()).toBe(401);
  expect((await sendPaymentWebhook(page.request, numero, "PAYMENT_RECEIVED")).status()).toBe(200);

  // A página confere sozinha a cada 10 segundos, sem recarregar
  await expect(page.getByText("Pagamento confirmado. Obrigada!")).toBeVisible({ timeout: 20_000 });
  await expect(heading).toHaveText(/^Pedido MT\d{5} recebido$/);
  await expect(page.locator("[aria-current=step]")).toContainText("Pagamento confirmado");
  await expect(page.getByText("Pagamento confirmado. Obrigada!")).toBeVisible();

  await page.goto("/");
  await expect(cartLabel(page)).toHaveAttribute("aria-label", "Sacola vazia");
});

test("Mococa e região podem retirar sem custo", async ({ page }) => {
  await page.goto("/produto/caixa-milk-personalizada");
  await page.getByLabel("Calcular frete").fill("13732000");
  await page.getByRole("button", { name: "Calcular" }).click();
  const retirada = page.locator("label").filter({ hasText: "Retirada em Mococa/SP" });
  await expect(retirada).toContainText("Grátis");
  // Fora da região, só as transportadoras
  await page.getByLabel("Calcular frete").fill("37200000");
  await page.getByRole("button", { name: "Calcular" }).click();
  await expect(page.getByText("SEDEX")).toBeVisible();
  await expect(page.getByText("Retirada em Mococa/SP")).toHaveCount(0);
});

test("a imagem de referência vai com o pedido e só quem tem o link do pedido vê", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await asNewVisitor(page);
  await page.goto("/produto/caixa-milk-personalizada");
  await page.getByLabel("Nome na arte").fill("Lis");
  await page.locator('input[name="referencia"]').setInputFiles(path.join(__dirname, "..", "fixtures", "foto-lilas.png"));
  await expect(page.getByText("Imagem enviada ✓")).toBeVisible();
  await page.locator("form").getByRole("button", { name: "Adicionar à sacola" }).click();
  await page.keyboard.press("Escape");

  await page.goto("/checkout/identificacao");
  await fillIdentification(page);
  await page.getByRole("button", { name: "Continuar para o pagamento" }).click();
  await page.getByText("Pix", { exact: true }).click();
  await page.getByLabel(/Li e concordo/).check();
  await page.getByRole("button", { name: "Finalizar pedido" }).click();
  await expect(page).toHaveURL(/\/checkout\/confirmacao\?pedido=MT\d{5}&token=/);
  const numero = (await page.getByRole("heading", { level: 1 }).textContent())!.match(/MT\d{5}/)![0];

  const link = page.getByRole("link", { name: /Sua referência/ });
  await expect(link).toContainText("foto-lilas.png");
  const src = (await link.locator("img").getAttribute("src"))!;
  expect((await page.request.get(src)).status()).toBe(200);
  // Sem a assinatura (ou com ela adulterada), a imagem não abre
  const semAssinatura = src.split("?")[0];
  expect((await page.request.get(semAssinatura)).status()).toBe(404);
  expect((await page.request.get(src.replace(/sig=[^&]+/, "sig=abc"))).status()).toBe(404);
  // Nem dá para enviar arquivo para a pasta das referências sem o link de envio
  expect((await page.request.put(semAssinatura, { headers: { "Content-Type": "image/png" }, data: Buffer.from("x") })).status()).toBe(403);

  // No painel, a referência aparece no pedido
  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await loginAs(admin, TEST_USERS.admin, `/admin/pedidos/${numero}`);
  await expect(admin.getByRole("img", { name: "Referência enviada pela cliente: foto-lilas.png" })).toBeVisible();
  await adminContext.close();
});

test("cartão paga na página do Asaas; vencido cancela o pedido e encerra a cobrança", async ({ page }) => {
  const { numero, url } = await placeOrder(page, "Alice", undefined, "Cartão de crédito");
  await expect(page.getByRole("link", { name: "Pagar com cartão" })).toHaveAttribute("href", /^https:\/\/sandbox\.asaas\.com\/i\/pay_/);
  expect(await asaasCharge(page.request, numero)).toMatchObject({ value: 135.9, billingType: "CREDIT_CARD", deleted: false });

  expect((await sendPaymentWebhook(page.request, numero, "PAYMENT_OVERDUE", { billingType: "CREDIT_CARD" })).status()).toBe(200);
  await page.goto(url);
  await expect(page.getByText("Este pedido foi cancelado.")).toBeVisible();
  await expect.poll(async () => (await asaasCharge(page.request, numero)).deleted).toBe(true);
});

test("boleto mostra a linha digitável e o PDF, e vencer não cancela na hora", async ({ page }) => {
  const { numero, url } = await placeOrder(page, "Bento", undefined, "Boleto");
  await expect(page.getByLabel("Linha digitável")).toHaveValue(/^\d{47}$/);
  await expect(page.getByRole("link", { name: "Abrir o boleto" })).toHaveAttribute("href", /\/b\/pdf\/pay_/);

  // Pago no último dia: o Asaas avisa o vencimento antes da confirmação
  await sendPaymentWebhook(page.request, numero, "PAYMENT_OVERDUE", { billingType: "BOLETO" });
  await sendPaymentWebhook(page.request, numero, "PAYMENT_CONFIRMED", { billingType: "BOLETO" });
  await page.goto(url);
  await expect(page.getByText("Pagamento confirmado. Obrigada!")).toBeVisible();

  await sendPaymentWebhook(page.request, numero, "PAYMENT_REFUNDED", { billingType: "BOLETO" });
  await page.reload();
  await expect(page.getByText("O valor pago foi estornado.")).toBeVisible();
});

test("webhook responde 200 ao que não é da loja, para o Asaas não pausar a fila", async ({ request }) => {
  const headers = { "asaas-access-token": TEST_WEBHOOK_TOKEN };
  const enviar = (data: unknown) => request.post("/api/pagamentos/webhook", { data, headers });
  expect((await enviar({ event: "PAYMENT_RECEIVED", payment: { id: "pay_de_outra_venda" } })).status()).toBe(200);
  expect((await enviar({ event: "TRANSFER_CREATED", transfer: { id: "1" } })).status()).toBe(200);
  expect((await enviar("não é json")).status()).toBe(400);
});
