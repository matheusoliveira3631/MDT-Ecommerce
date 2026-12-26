import { expect, test } from "@playwright/test";
import { helpPages, legalPages } from "../../src/data/content";
import { store } from "../../src/data/mock";
import { productionLabel } from "../../src/lib/format";

const pages = [...helpPages(store), ...legalPages(store)];

test("nenhum texto de ajuda ou legal tem placeholder entre colchetes", () => {
  expect(JSON.stringify(store)).not.toMatch(/\[[^\]"]*[\p{L}][^\]"]*\]/u);
  for (const page of pages) {
    const textos = [page.titulo, page.resumo, page.atualizadoEm ?? "", ...(page.secoes ?? []).flatMap((s) => [s.titulo, ...s.paragrafos]), ...(page.perguntas ?? []).flatMap((q) => [q.pergunta, q.resposta])];
    for (const texto of textos) expect(texto, page.slug).not.toMatch(/[[\]]|undefined/);
  }
});

test("privacidade identifica a controladora e o contato", () => {
  const texto = JSON.stringify(pages.find((p) => p.slug === "privacidade"));
  expect(texto).toContain("54.179.951/0001-07");
  expect(texto).toContain("mimosdatatimococa@gmail.com");
  expect(texto).toContain("Asaas");
});

test("termos trazem razão social, CNPJ e endereço", () => {
  const texto = JSON.stringify(pages.find((p) => p.slug === "termos"));
  expect(texto).toContain("54.179.951 MATHEUS HENRIQUE DE OLIVEIRA, CNPJ 54.179.951/0001-07");
  expect(texto).toContain("Vicente Soares, 442, Mococa/SP, CEP 13732-418");
});

test("prazo de produção: singular, plural e sem cadastro", () => {
  expect(productionLabel(1)).toBe("Produção em 1 dia útil");
  expect(productionLabel(5)).toBe("Produção em 5 dias úteis");
  expect(productionLabel(null)).toBe("Prazo de produção combinado pelo WhatsApp");
});
