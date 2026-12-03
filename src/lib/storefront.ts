/**
 * Regras da vitrine para quando a loja ainda não tem produtos à venda
 * (loja recém-aberta ou tudo sem estoque).
 */

/** Destino do botão "Ver produtos" do topo da página inicial. */
export function productsHref(temProdutos: boolean): string {
  return temProdutos ? "#mais-vendidos" : "/categorias";
}

export interface EmptySearchState {
  kicker: string;
  title: string;
  text: string;
}

/** Texto da busca sem resultados: catálogo vazio não é "nada encontrado". */
export function emptySearchState(q: string, totalProdutos: number): EmptySearchState {
  if (!q && totalProdutos === 0) {
    return {
      kicker: "Já já",
      title: "Os produtos estão chegando",
      text: "Estamos preparando a vitrine com muito carinho. Enquanto isso, chame a gente no WhatsApp para encomendar.",
    };
  }
  return {
    kicker: "Hum…",
    title: q ? `Nada encontrado para “${q}”` : "Nada encontrado",
    text: "Confira se a palavra está certa ou tente um termo mais simples, como “caixa” ou “topo”.",
  };
}
