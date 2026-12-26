import type { NavLink, Step, StoreConfig } from "@/lib/types";

/*
 * Configuração da loja. Frete, cupom e pagamento ficam em src/server; produtos e
 * categorias vêm do banco (src/server/catalog.ts), com prazo e entrega por produto.
 */

export const store: StoreConfig = {
  nome: "Mimos da Tati",
  descricao: "Papelaria personalizada para festas, presentes e datas especiais.",
  whatsapp: {
    numero: "5519995939494",
    exibicao: "(19) 99593-9494",
    mensagemPadrao: "Olá! Vim pelo site da Mimos da Tati.",
  },
  email: "mimosdatatimococa@gmail.com",
  instagram: "mimosdatatimococa",
  cnpj: "54.179.951/0001-07",
  nomeFantasia: "Mimos da Tati Papelaria Personalizada",
  razaoSocial: "54.179.951 MATHEUS HENRIQUE DE OLIVEIRA",
  endereco: "Vicente Soares, 442, Mococa/SP, CEP 13732-418",
  meiosPagamento: ["Pix", "Cartão de crédito", "Boleto"],
  referenciaMaxMB: 8,
};

export const helpLinks: NavLink[] = [
  { label: "Prazos de produção", href: "/ajuda/prazos" },
  { label: "Frete e entrega", href: "/ajuda/frete" },
  { label: "Trocas e cancelamentos", href: "/ajuda/trocas" },
  { label: "Perguntas frequentes", href: "/ajuda/perguntas-frequentes" },
];

export const steps: Step[] = [
  { titulo: "Escolha o produto", texto: "Navegue pelas categorias e escolha a peça e a quantidade." },
  { titulo: "Conte o seu tema", texto: "Informe tema, nome, idade e cores. Pode enviar uma referência." },
  { titulo: "Aprove a arte", texto: "Enviamos a arte pelo WhatsApp. São até 3 rodadas de ajuste sem custo." },
  { titulo: "Receba em casa", texto: "Produzimos com carinho e enviamos para todo o Brasil." },
];

