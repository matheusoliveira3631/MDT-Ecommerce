/** Tipos de dados que o design pressupõe. */

export type BadgeVariant = "customizable" | "bestseller" | "new" | "soldout" | "deadline" | "sale";

export interface ProductBadge {
  tipo: BadgeVariant;
  /** Obrigatório para `deadline` (ex.: "Encomenda até [data]"). */
  label?: string;
}

export interface ProductColor {
  nome: string;
  hex: string;
}

export interface Product {
  id: number;
  slug: string;
  nome: string;
  /** Nome da categoria. */
  categoria: string;
  categoriaSlug: string;
  /** Texto curto abaixo do título. */
  resumo: string;
  /** Texto completo do acordeão "Descrição". */
  descricao: string;
  medidas: string;
  /** Sem `src`, a foto vira o placeholder de pontos. */
  fotos: ProductPhoto[];
  /** `null` enquanto o preço não estiver cadastrado. */
  precoBase: number | null;
  precoPix: number | null;
  /** Em promoção: o preço normal, que aparece riscado ("de"). `null` fora de promoção. */
  precoDe: number | null;
  /** Fim da promoção (ISO), quando tem data. */
  promoFim: string | null;
  /** Mostra "a partir de" quando o preço varia por quantidade ou opção. */
  precoVaria: boolean;
  pedidoMinimo: number;
  /** `null` enquanto não cadastrado (a página diz que o prazo é combinado pelo WhatsApp). */
  prazoProducaoDias: number | null;
  /** Informações de entrega deste produto; vazio mostra só o prazo e os links de ajuda. */
  infoEntrega: string;
  temas: string[];
  cores: ProductColor[];
  aceitaReferencia: boolean;
  selos: ProductBadge[];
  estoque: number;
  ativo: boolean;
  /** Aparece na vitrine "Mais vendidos" da página inicial. */
  destaque: boolean;
}

export interface ProductPhoto {
  src?: string;
  alt: string;
  /** Chave no armazenamento (para o admin reordenar e remover). */
  chave?: string;
}

export interface ShippingOption {
  servico: string;
  prazo: string;
  /** `null` enquanto o valor não vem da transportadora. */
  valor: number | null;
}

/** Resposta da cotação: as opções ou a mensagem para mostrar no campo de CEP. */
export type ShippingResult = { ok: true; opcoes: ShippingOption[] } | { ok: false; erro: string };

export interface Category {
  slug: string;
  nome: string;
  foto?: string;
}

export interface NavLink {
  label: string;
  href: string;
}

export interface StoreConfig {
  nome: string;
  descricao: string;
  whatsapp: {
    /** Número em formato internacional, só dígitos (ex.: 5535999999999). */
    numero: string;
    exibicao: string;
    mensagemPadrao: string;
  };
  email: string;
  instagram: string;
  cnpj: string;
  /** Nome fantasia, razão social e endereço, exigidos no site pelo Decreto 7.962/2013 (página de termos). */
  nomeFantasia: string;
  razaoSocial: string;
  endereco: string;
  meiosPagamento: string[];
  /** Limite das imagens de referência; `null` enquanto não definido (não valida o tamanho). */
  referenciaMaxMB: number | null;
}

export interface SeasonalBanner {
  destaque: string;
  titulo: string;
  texto: string;
  /** Sem categoria escolhida no painel, a faixa fica sem botão. */
  cta?: NavLink;
  imagem?: string;
}

export interface Step {
  titulo: string;
  texto: string;
}

export interface InstagramPost {
  href: string;
  foto?: string;
  alt?: string;
}
