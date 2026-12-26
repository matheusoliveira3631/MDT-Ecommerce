import { expect, test } from "@playwright/test";
import { TEST_USERS } from "../../playwright.config";
import { asNewVisitor, criarConta, linkDoEmail, loginAs, novoEmail, placeOrder, SENHA } from "./helpers";

test("cadastro, confirmação do e-mail e pedido feito sem login em Meus pedidos", async ({ page }) => {
  test.setTimeout(60_000);
  const email = novoEmail();
  const { numero } = await placeOrder(page, "Helena", email);

  await criarConta(page, email);
  await expect(page).toHaveURL(/\/conta$/);
  await expect(page.getByRole("heading", { name: "Olá, Maria" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Confirme o seu e-mail" })).toBeVisible();
  await expect(page.getByText(`Pedido ${numero}`)).toBeHidden();

  const link = await linkDoEmail("Confirme o seu e-mail", email, "/confirmar-email");
  await page.goto(link);
  await expect(page.getByLabel("Senha")).toBeHidden();
  await page.getByRole("button", { name: "Confirmar meu e-mail" }).click();
  await expect(page.getByText("E-mail confirmado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Confirme o seu e-mail" })).toBeHidden();
  await page.getByText(`Pedido ${numero}`).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(numero);

  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Link vencido" })).toBeVisible();
});

test("fora da conta, o link de confirmação pede a senha", async ({ page, browser }) => {
  await asNewVisitor(page);
  const email = novoEmail();
  await criarConta(page, email);
  await expect(page).toHaveURL(/\/conta$/);
  const link = await linkDoEmail("Confirme o seu e-mail", email, "/confirmar-email");

  const outro = await (await browser.newContext()).newPage();
  await asNewVisitor(outro);
  await outro.goto(link);
  await outro.getByLabel("Senha").fill("nao-sei-a-senha");
  await outro.getByRole("button", { name: "Confirmar meu e-mail" }).click();
  await expect(outro.getByText("Senha incorreta.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Confirme o seu e-mail" })).toBeVisible();

  await outro.getByLabel("Senha").fill(SENHA);
  await outro.getByRole("button", { name: "Confirmar meu e-mail" }).click();
  await expect(outro.getByText("E-mail confirmado.")).toBeVisible();
  await outro.context().close();
});

test("esqueci a senha: link de uso único, senha nova e sessões antigas fora", async ({ page, browser }) => {
  await asNewVisitor(page);
  const email = novoEmail();
  await criarConta(page, email);
  await expect(page).toHaveURL(/\/conta$/);

  const outro = await (await browser.newContext()).newPage();
  await asNewVisitor(outro);
  await outro.goto("/entrar");
  await outro.getByRole("link", { name: "Esqueci a senha" }).click();
  await expect(outro).toHaveURL(/\/esqueci-a-senha$/);
  await outro.getByLabel("E-mail").fill(email);
  await outro.getByRole("button", { name: "Enviar o link" }).click();
  await expect(outro.getByText(`Se ${email} tiver uma conta`)).toBeVisible();

  const link = await linkDoEmail("Crie uma nova senha", email, "/nova-senha");
  await outro.goto(link);
  await outro.getByLabel("Nova senha", { exact: true }).fill("curta");
  await outro.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(outro.getByText("Use pelo menos 10 caracteres.")).toBeVisible();
  await outro.getByLabel("Nova senha", { exact: true }).fill("senha-nova-da-maria");
  await outro.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(outro.getByText("Senha trocada.")).toBeVisible();
  await outro.goto(link);
  await expect(outro.getByRole("heading", { name: "Link vencido" })).toBeVisible();

  // A sessão que estava aberta caiu, e só a senha nova entra
  await page.goto("/conta");
  await expect(page).toHaveURL(/\/entrar/);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
  await loginAs(page, { email, senha: "senha-nova-da-maria" });
  await outro.context().close();
});

test("e-mail sem conta recebe a mesma resposta; e-mail já cadastrado não vira outra conta", async ({ page }) => {
  await asNewVisitor(page);
  const ninguem = novoEmail();
  await page.goto("/esqueci-a-senha");
  await page.getByLabel("E-mail").fill(ninguem);
  await page.getByRole("button", { name: "Enviar o link" }).click();
  await expect(page.getByText(`Se ${ninguem} tiver uma conta`)).toBeVisible();

  await criarConta(page, TEST_USERS.cliente.email.toUpperCase());
  await expect(page.getByText("Este e-mail já tem uma conta.")).toBeVisible();
  await expect(page.getByLabel("Nome completo")).toHaveValue("Maria Souza");
});

test("limites: recuperação por e-mail e login por conta", async ({ page }) => {
  await asNewVisitor(page);
  const email = novoEmail();
  for (let i = 0; i < 4; i++) {
    await page.goto("/esqueci-a-senha");
    await page.getByLabel("E-mail").fill(email);
    await page.getByRole("button", { name: "Enviar o link" }).click();
    await expect(page.getByText(i < 3 ? `Se ${email} tiver uma conta` : /Muitas tentativas/)).toBeVisible();
  }
  await page.goto("/entrar");
  for (let i = 0; i < 6; i++) {
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha").fill("senha-errada-1");
    await page.getByRole("button", { name: "Entrar" }).click();
    // O React limpa a senha quando a resposta entra na tela. Sem esperar por isso, a mensagem da
    // tentativa anterior ainda visível liberava a próxima, e a limpeza apagava a senha recém-digitada
    await expect(page.getByLabel("Senha")).toHaveValue("");
    await expect(page.getByText(i < 5 ? "E-mail ou senha incorretos." : /Muitas tentativas/)).toBeVisible();
  }
});

test("limite de cadastros por IP", async ({ page, context }) => {
  test.setTimeout(60_000);
  await asNewVisitor(page);
  for (let i = 0; i < 11; i++) {
    await context.clearCookies();
    await criarConta(page, novoEmail());
    if (i < 10) await expect(page).toHaveURL(/\/conta$/);
  }
  await expect(page.getByText(/Muitas tentativas/)).toBeVisible();
});
