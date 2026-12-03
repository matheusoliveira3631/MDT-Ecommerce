import { expect, test } from "@playwright/test";
import { emptySearchState, productsHref } from "../../src/lib/storefront";

test("'Ver produtos' do topo cai para /categorias com a vitrine vazia", () => {
  expect(productsHref(true)).toBe("#mais-vendidos");
  expect(productsHref(false)).toBe("/categorias");
});

test("busca vazia sem produtos: os produtos estão chegando", () => {
  expect(emptySearchState("", 0).title).toBe("Os produtos estão chegando");
});

test("busca com termo sem resultado continua 'Nada encontrado'", () => {
  expect(emptySearchState("unicornio", 0).title).toBe("Nada encontrado para “unicornio”");
  expect(emptySearchState("unicornio", 12).title).toBe("Nada encontrado para “unicornio”");
  expect(emptySearchState("", 12).title).not.toContain("“”");
});
