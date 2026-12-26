import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { TEST_USERS } from "../../playwright.config";
import { addToCart, asNewVisitor, criarConta, linkDoEmail, loginAs, novoEmail, placeOrder } from "./helpers";

const PAGES = [
  "/",
  "/categorias",
  "/categoria/caixas-milk",
  "/busca?q=",
  "/busca?q=unicornio",
  "/produto/caixa-milk-personalizada",
  "/produto/lembrancinha-tubete",
  "/sacola",
  "/favoritos",
  "/ajuda/perguntas-frequentes",
  "/privacidade",
  "/pagina-x",
  "/entrar",
  "/criar-conta",
  "/esqueci-a-senha",
  "/nova-senha?token=vencido",
  "/confirmar-email?token=vencido",
];

async function scan(page: import("@playwright/test").Page) {
  // Em páginas dinâmicas o <title> chega junto com o streaming: espera antes de auditar
  await expect(page).toHaveTitle(/\S/);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`);
}

for (const path of PAGES) {
  test(`WCAG 2.1 AA sem violações: ${path}`, async ({ page }) => {
    await page.goto(path);
    expect(await scan(page)).toEqual([]);
  });
}

test("WCAG 2.1 AA sem violações: sacola com itens e checkout", async ({ page }) => {
  await addToCart(page, "Helena");
  for (const path of ["/sacola", "/checkout/identificacao"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await scan(page), path).toEqual([]);
  }
});

test("WCAG 2.1 AA sem violações: conta e painel do admin", async ({ page }) => {
  test.setTimeout(90_000);
  await loginAs(page, TEST_USERS.admin);
  expect(await scan(page), "/conta").toEqual([]);
  const { numero } = await placeOrder(page, "Alice");
  for (const path of [
    "/admin/pedidos",
    `/admin/pedidos/${numero}`,
    "/admin/produtos",
    "/admin/produtos/novo",
    "/admin/categorias",
    "/admin/loja",
    "/admin/cupons",
    "/admin/promocoes",
    "/admin/produtos/1",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await scan(page), path).toEqual([]);
  }
});

test("WCAG 2.1 AA sem violações: conta sem confirmar e links do e-mail", async ({ page, context }) => {
  await asNewVisitor(page);
  const email = novoEmail();
  await criarConta(page, email);
  await expect(page.getByRole("heading", { name: "Confirme o seu e-mail" })).toBeVisible();
  expect(await scan(page), "/conta").toEqual([]);

  await context.clearCookies();
  await criarConta(page, email);
  await expect(page.getByText("Este e-mail já tem uma conta.")).toBeVisible();
  expect(await scan(page), "/criar-conta com erro").toEqual([]);

  await page.goto("/esqueci-a-senha");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar o link" }).click();
  await expect(page.getByText(`Se ${email} tiver uma conta`)).toBeVisible();
  for (const [assunto, pagina] of [
    ["Confirme o seu e-mail", "/confirmar-email"],
    ["Crie uma nova senha", "/nova-senha"],
  ]) {
    await page.goto(await linkDoEmail(assunto, email, pagina));
    await expect(page.getByRole("button", { name: /Confirmar meu e-mail|Salvar nova senha/ })).toBeVisible();
    expect(await scan(page), pagina).toEqual([]);
  }
});
