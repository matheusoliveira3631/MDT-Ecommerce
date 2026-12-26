import { expect, test } from "@playwright/test";

test("favoritar mostra o toast, guarda e lista em /favoritos", async ({ page }) => {
  await page.goto("/favoritos");
  await expect(page.getByText("Nenhum favorito ainda")).toBeVisible();

  await page.goto("/");
  const heart = page.getByRole("button", { name: "Favoritar Caixa milk personalizada" });
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('header a[href="/favoritos"]')).toHaveAttribute("aria-label", "Favoritos, 1");
  await page.getByRole("link", { name: "Ver favoritos" }).click();

  await expect(page).toHaveURL(/\/favoritos$/);
  await expect(page.locator("main article")).toHaveCount(1);
  await page.reload();
  await expect(page.locator("main article")).toHaveCount(1);

  await page.getByRole("button", { name: "Favoritar Caixa milk personalizada" }).click();
  await expect(page.getByText("Nenhum favorito ainda")).toBeVisible();
});

test("produto esgotado: o card leva ao produto, sem compra e com o WhatsApp", async ({ page }) => {
  await page.goto("/busca?q=tubete");
  await page.locator("main article").getByRole("link", { name: "Ver produto" }).click();
  await expect(page).toHaveURL(/\/produto\/lembrancinha-tubete$/);
  await expect(page.getByText("Esgotado no momento")).toBeVisible();
  await expect(page.getByRole("button", { name: "Adicionar à sacola" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Tirar dúvidas no WhatsApp" })).toBeVisible();
});
