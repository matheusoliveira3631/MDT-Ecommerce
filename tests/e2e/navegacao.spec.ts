import { expect, test } from "@playwright/test";

test("página inicial mostra as seções principais", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Cada detalhe da sua festa");
  await expect(page.getByRole("heading", { name: "Mais vendidos" })).toBeVisible();
  await expect(page.locator("#mais-vendidos article")).toHaveCount(4);
  await expect(page.getByRole("heading", { name: "Como funciona a personalização" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(/\[X\]|\[N\]|\[data/);
});

test("endereço inexistente mostra a 404 com busca", async ({ page }) => {
  const response = await page.goto("/pagina-que-nao-existe");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Essa página se perdeu no meio dos papéis");
  await page.locator("#busca-destaque").fill("topo");
  await page.locator("#busca-destaque").press("Enter");
  await expect(page).toHaveURL(/\/busca\?q=topo/);
  await expect(page.locator("main article")).toHaveCount(1);
});

test("categoria lista os produtos dela; categoria inexistente dá 404", async ({ page }) => {
  await page.goto("/categoria/caixas-milk");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Caixas milk");
  await expect(page.locator("main article")).toHaveCount(1);
  expect((await page.goto("/categoria/nao-existe"))?.status()).toBe(404);
});

test("busca ignora acentos e ordena pela URL", async ({ page }) => {
  // Só o que está visível: enquanto a página carrega, o React pode deixar por instantes uma cópia escondida da listagem
  const cards = page.locator("main article:visible");
  await page.goto("/busca?q=CAFE");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Cesta de café da manhã");

  await page.goto("/busca?q=");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Todos os produtos");
  await page.getByLabel("Ordenar por").filter({ visible: true }).selectOption("novidades");
  await expect(page).toHaveURL(/ordem=novidades/);
  await expect(cards.first()).toContainText("Kit festa na caixa");
  await expect(cards.last()).toContainText("Tubete personalizado");
});

test("busca sem resultado reaproveita a 404 e mantém o termo", async ({ page }) => {
  await page.goto("/busca?q=unicornio%20azul");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nada encontrado para “unicornio azul”");
  await expect(page.locator("#busca-destaque:visible")).toHaveValue("unicornio azul");
  await expect(page.locator("#busca-header:visible")).toHaveValue("unicornio azul");
});

test("páginas de ajuda e legais", async ({ page }) => {
  for (const [path, title] of [
    ["/ajuda", "Como podemos ajudar?"],
    ["/ajuda/trocas", "Trocas e cancelamentos"],
    ["/privacidade", "Política de privacidade"],
    ["/termos", "Termos de uso"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  }
  await page.goto("/ajuda/perguntas-frequentes");
  const second = page.locator("details").nth(1);
  await second.locator("summary").click();
  await expect(second).toHaveAttribute("open", "");
  expect((await page.goto("/ajuda/nao-existe"))?.status()).toBe(404);
});

test("SEO: robots, sitemap e dados estruturados do produto", async ({ page, request }) => {
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /checkout/");
  expect(await (await request.get("/sitemap.xml")).text()).toContain("/produto/caixa-milk-personalizada");
  await page.goto("/produto/caixa-milk-personalizada");
  const jsonLd = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent()) ?? "[]");
  expect(jsonLd[0]["@type"]).toBe("Product");
  // O banco de testes tem preços: a oferta entra com o valor em reais
  expect(jsonLd[0].offers).toMatchObject({ priceCurrency: "BRL", price: "5.50" });
});

test("respostas trazem os cabeçalhos de segurança e escondem o X-Powered-By", async ({ request }) => {
  const response = await request.get("/");
  const h = response.headers();
  expect(h["strict-transport-security"]).toContain("max-age=31536000");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toContain("camera=()");
  expect(h["x-powered-by"]).toBeUndefined();
});

test("/admin sem sessão redireciona para /entrar no host público", async ({ request }) => {
  const response = await request.get("/admin", {
    headers: { "x-forwarded-host": "www.mimosdathaty.com.br", "x-forwarded-proto": "https" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(307);
  expect(response.headers()["location"]).toBe("https://www.mimosdathaty.com.br/entrar?voltar=%2Fadmin");
});

for (const rota of ["/", "/sacola", "/admin"]) {
  test(`Server Action inválida em ${rota} recebe 404, não erro 500`, async ({ request }) => {
    const response = await request.post(rota, {
      headers: { "next-action": "x", "content-type": "application/x-www-form-urlencoded" },
      data: "a=b",
      maxRedirects: 0,
    });
    expect(response.status()).toBe(404);
    expect(await response.text()).toBe("Server action not found.");
  });
}
