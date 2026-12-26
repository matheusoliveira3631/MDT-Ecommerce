import type { StoreConfig } from "@/lib/types";

/*
 * Conteúdo das páginas de ajuda e legais (no lugar de um CMS).
 * As políticas de troca, privacidade e termos seguem o padrão do nicho e pedem revisão jurídica.
 * Mudou o que a loja coleta ou com quem compartilha? Atualize a privacidade e LEGAL_ATUALIZADO_EM.
 */

const LEGAL_ATUALIZADO_EM = "26 de dezembro de 2026";

export interface ContentSection {
  titulo: string;
  paragrafos: string[];
}

export interface ContentPage {
  slug: string;
  titulo: string;
  resumo: string;
  secoes?: ContentSection[];
  /** Perguntas frequentes: viram um acordeão. */
  perguntas?: Array<{ pergunta: string; resposta: string }>;
  atualizadoEm?: string;
}

export function helpPages(store: StoreConfig): ContentPage[] {
  return [
    {
      slug: "prazos",
      titulo: "Prazos de produção",
      resumo: "Cada peça é feita à mão depois que você aprova a arte. Veja como o prazo é contado.",
      secoes: [
        {
          titulo: "Quando o prazo começa",
          paragrafos: [
            "Depois do pagamento, enviamos a arte pelo WhatsApp para você aprovar. O prazo de produção começa a contar a partir da aprovação, não da data da compra.",
            "O prazo de cada produto aparece na página dele, em dias úteis. Se o produto ainda não mostra o prazo, combinamos pelo WhatsApp antes de começar.",
          ],
        },
        {
          titulo: "Ajustes na arte",
          paragrafos: [
            "Você tem até 3 rodadas de ajuste na arte sem custo. Para aproveitar bem cada rodada, mande todos os ajustes de uma vez.",
            "Precisou de mais do que isso? Fale com a gente pelo WhatsApp e combinamos antes de continuar.",
          ],
        },
        {
          titulo: "Datas comemorativas",
          paragrafos: [
            "Em datas como Natal, Páscoa e Dia das Mães a procura aumenta. Quando houver data limite para encomendas, ela aparece no banner da loja e no selo do produto.",
          ],
        },
      ],
    },
    {
      slug: "frete",
      titulo: "Frete e entrega",
      resumo: "Enviamos para todo o Brasil, com embalagem protegida.",
      secoes: [
        {
          titulo: "Como calcular",
          paragrafos: [
            "Informe o CEP na página do produto ou na sacola para ver as opções, prazos e valores. O prazo de entrega começa a contar depois da produção.",
          ],
        },
        {
          titulo: "Opções de envio",
          paragrafos: [
            "Enviamos de Mococa/SP pelos Correios e transportadoras parceiras. O valor e o prazo de cada opção aparecem quando você informa o CEP, na página do produto, na sacola ou no checkout.",
            `Para Mococa e região, você também pode retirar sem custo: escolha "Retirada em Mococa/SP" no frete e combinamos dia e horário pelo WhatsApp ${store.whatsapp.exibicao}.`,
          ],
        },
        {
          titulo: "Rastreamento",
          paragrafos: ["Quando o pedido sair para entrega, enviamos o código de rastreamento por e-mail e WhatsApp."],
        },
      ],
    },
    {
      slug: "trocas",
      titulo: "Trocas e cancelamentos",
      resumo: "Como funcionam trocas, cancelamentos e devoluções de produtos personalizados.",
      secoes: [
        {
          titulo: "Desistência antes da aprovação da arte",
          paragrafos: [
            "Você pode desistir da compra em até 7 dias, sem precisar explicar o motivo, como prevê o art. 49 do Código de Defesa do Consumidor, desde que ainda não tenha aprovado a arte. Devolvemos tudo o que você pagou, inclusive o frete.",
            `Para cancelar, mande o número do pedido pelo WhatsApp ${store.whatsapp.exibicao} ou pelo e-mail ${store.email}. Respondemos confirmando que recebemos o pedido de cancelamento.`,
          ],
        },
        {
          titulo: "Depois da aprovação da arte",
          paragrafos: [
            "Cada peça é feita sob medida, com o nome, o tema e as cores que você escolheu, e não pode ser vendida para outra pessoa. Por isso, depois que você aprova a arte, não fazemos cancelamento nem troca por desistência, só por defeito ou erro nosso.",
            "Confira com calma nomes, datas, idade e cores antes de aprovar: a peça sai exatamente como está na arte aprovada. Pequenas diferenças de tom entre a tela e o papel impresso são normais e não contam como defeito.",
          ],
        },
        {
          titulo: "Defeito, erro nosso ou dano no transporte",
          paragrafos: [
            `Confira o pedido assim que ele chegar. Se vier com defeito, danificado, faltando peças ou diferente da arte aprovada, avise em até 7 dias depois do recebimento pelo WhatsApp ${store.whatsapp.exibicao}, com o número do pedido e fotos das peças e da embalagem. Avisar logo ajuda a resolver a tempo da sua festa, mas não tira os prazos de garantia que a lei dá (art. 26 do Código de Defesa do Consumidor).`,
            "Confirmado o problema, você escolhe entre receber as peças refeitas, sem custo e com o frete por nossa conta, ou o dinheiro de volta. Se precisarmos das peças de volta, o frete da devolução também é nosso.",
          ],
        },
        {
          titulo: "Como o estorno é feito",
          paragrafos: [
            "O valor volta pela mesma forma de pagamento. No Pix e no boleto, devolvemos em até 5 dias úteis depois de confirmar o cancelamento; no boleto, pedimos os dados de uma conta no nome de quem comprou.",
            "No cartão de crédito, pedimos o estorno à operadora no mesmo prazo. Ele costuma aparecer em uma das duas faturas seguintes, conforme a data de fechamento do seu cartão.",
          ],
        },
      ],
    },
    {
      slug: "perguntas-frequentes",
      titulo: "Perguntas frequentes",
      resumo: "Respostas rápidas sobre personalização, pagamento e entrega.",
      perguntas: [
        {
          pergunta: "Como funciona a personalização?",
          resposta:
            "Na página do produto você escolhe o tema, informa o nome, a idade ou ocasião e as cores. Também pode enviar uma imagem de referência, como o convite da festa.",
        },
        {
          pergunta: "Vou ver a arte antes da produção?",
          resposta:
            "Sim. Depois do pagamento enviamos a arte pelo WhatsApp e só começamos a produzir com o seu ok.",
        },
        {
          pergunta: "Existe pedido mínimo?",
          resposta: "Alguns produtos têm quantidade mínima. Quando houver, ela aparece na página do produto e a quantidade já começa nela.",
        },
        {
          pergunta: "Quais são as formas de pagamento?",
          resposta: "Pix, cartão de crédito e boleto. O preço no Pix aparece na página de cada produto.",
        },
        {
          pergunta: "Vocês enviam para todo o Brasil?",
          resposta: "Sim. Calcule o frete com o seu CEP na página do produto ou na sacola.",
        },
        {
          pergunta: "Posso mudar a personalização depois de colocar na sacola?",
          resposta: "Pode. Na sacola, use “Editar personalização” no item. Depois do pagamento, fale com a gente pelo WhatsApp.",
        },
      ],
    },
  ];
}

export function legalPages(store: StoreConfig): ContentPage[] {
  return [
    {
      slug: "privacidade",
      titulo: "Política de privacidade",
      resumo: `Como a ${store.nome} coleta, usa e protege os seus dados, de acordo com a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).`,
      atualizadoEm: LEGAL_ATUALIZADO_EM,
      secoes: [
        {
          titulo: "Quem é responsável pelos seus dados",
          paragrafos: [
            `A ${store.nome}, CNPJ ${store.cnpj}, é a controladora dos dados pessoais tratados neste site. Para qualquer assunto sobre privacidade, escreva para ${store.email}.`,
          ],
        },
        {
          titulo: "Dados que coletamos",
          paragrafos: [
            "Para fechar e entregar o pedido: nome, e-mail, CPF, WhatsApp e endereço.",
            "Se você criar uma conta: nome, e-mail e senha. A senha é guardada embaralhada (hash), e nem a loja consegue lê-la. A conta é opcional: dá para comprar sem ela.",
            "Para produzir a arte: a personalização que você informa (tema, nome, idade ou ocasião, cores e observações) e as imagens de referência que você enviar. Se a arte levar o nome ou a idade de uma criança, usamos esses dados só para produzir a peça; quem informa deve ser o responsável por ela ou ter a autorização dele.",
            "Para a segurança do site: o endereço IP, usado por um tempo curto para limitar tentativas em excesso, como de entrar na conta, pedidos ou envios de imagem repetidos.",
          ],
        },
        {
          titulo: "Para que usamos e com qual base legal",
          paragrafos: [
            "Execução do contrato (art. 7º, V, da LGPD): manter a sua conta, processar o pagamento, enviar a arte para aprovação, produzir, entregar, dar suporte e fazer trocas e estornos.",
            "Obrigação legal (art. 7º, II): emitir nota fiscal e guardar os registros que a legislação exige.",
            "Legítimo interesse (art. 7º, IX): evitar fraudes e manter o site seguro.",
            "Não vendemos os seus dados e não os usamos para enviar propaganda.",
          ],
        },
        {
          titulo: "Com quem compartilhamos",
          paragrafos: [
            "Só com quem participa do pedido, e só o necessário: o Asaas, que processa os pagamentos, para cobrar e estornar (nome, CPF, e-mail, número e valor do pedido); o Melhor Envio, os Correios e as transportadoras, para calcular o frete e entregar; o Gmail, do Google, por onde trocamos e-mails com você sobre o pedido (nome, número, itens, valores e rastreio) e sobre a sua conta (confirmação do e-mail e nova senha); e o WhatsApp, por onde enviamos a arte e falamos com você.",
            "O site, o banco de dados e as imagens ficam em servidores da Amazon Web Services (AWS) na Suécia, então os seus dados são armazenados fora do Brasil. Também podemos compartilhar dados com autoridades, quando a lei obrigar.",
          ],
        },
        {
          titulo: "Por quanto tempo guardamos",
          paragrafos: [
            "Guardamos os dados do pedido enquanto forem necessários para atender você e pelos prazos que a legislação fiscal e de defesa do consumidor exige. Depois disso, eles são excluídos ou anonimizados.",
            "Guardamos a conta enquanto você quiser usá-la. Para excluir, é só pedir pelo e-mail abaixo; os pedidos já feitos seguem os prazos acima.",
            "Você pode pedir a exclusão das imagens de referência a qualquer momento depois da entrega.",
          ],
        },
        {
          titulo: "Como protegemos",
          paragrafos: [
            "Os dados do cartão são digitados na página segura do Asaas e nunca passam pela loja.",
            "A conexão com o site é criptografada (HTTPS), as imagens de referência ficam em área privada, abertas só por links temporários, e o acesso aos pedidos é restrito a quem cuida deles na loja.",
          ],
        },
        {
          titulo: "Seus direitos",
          paragrafos: [
            "Você pode pedir a confirmação de que tratamos os seus dados, o acesso, a correção, a portabilidade, a anonimização ou a exclusão deles, saber com quem compartilhamos e se opor a um uso (art. 18 da LGPD). Alguns dados precisam ser mantidos quando a lei obriga, como os da nota fiscal.",
            `Faça o pedido pelo e-mail ${store.email}. Podemos confirmar a sua identidade antes de responder. Se não ficar satisfeita ou satisfeito com a resposta, você pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).`,
          ],
        },
        {
          titulo: "Cookies e armazenamento no navegador",
          paragrafos: [
            "Não usamos cookies de análise nem de publicidade. O único cookie é o de sessão, criado quando você entra na sua conta e necessário para manter o acesso.",
            "A sacola, o cupom e os favoritos ficam salvos no seu navegador, e os dados do checkout ficam nele até você fechar a aba. Você pode apagar tudo isso nas configurações do navegador.",
          ],
        },
        {
          titulo: "Mudanças nesta política",
          paragrafos: ["Se esta política mudar, publicamos a nova versão aqui, com a data da atualização."],
        },
      ],
    },
    {
      slug: "termos",
      titulo: "Termos de uso",
      resumo: `Regras de uso do site e de compra na ${store.nome}.`,
      atualizadoEm: LEGAL_ATUALIZADO_EM,
      secoes: [
        {
          titulo: "Sobre a loja",
          paragrafos: [
            `${store.nomeFantasia} é o nome fantasia de ${store.razaoSocial}, CNPJ ${store.cnpj}. Endereço: ${store.endereco}.`,
            `Atendimento pelo WhatsApp ${store.whatsapp.exibicao} e pelo e-mail ${store.email}.`,
          ],
        },
        {
          titulo: "Pedidos e personalização",
          paragrafos: [
            "Você é responsável por conferir nomes, datas e cores na arte antes de aprovar. Depois da aprovação, a peça é produzida exatamente como aprovada.",
          ],
        },
        {
          titulo: "Imagens de referência",
          paragrafos: ["Ao enviar uma imagem de referência, você declara ter o direito de usá-la."],
        },
        {
          titulo: "Preços e pagamento",
          paragrafos: [
            "Os preços estão em reais e podem mudar sem aviso, mas vale para o seu pedido o preço mostrado quando você o finaliza. O preço no Pix aparece na página de cada produto. O frete é calculado à parte, pelo CEP.",
            "Os pagamentos são processados pelo Asaas. O Pix e o cartão precisam ser pagos em até 24 horas, e o boleto, em até 3 dias. Depois do prazo, o pedido pode ser cancelado e as peças voltam para o estoque.",
            "Cada cupom tem as próprias regras de validade, compra mínima e limite de usos. Cupom e desconto progressivo não somam: aplicamos o que der o maior desconto.",
          ],
        },
        {
          titulo: "Cancelamentos e trocas",
          paragrafos: ["As regras estão em Ajuda, na página “Trocas e cancelamentos”, e fazem parte destes termos."],
        },
      ],
    },
  ];
}
