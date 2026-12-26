# Como a loja funciona

O detalhe de cada parte e como ligar as integrações. Os caminhos partem da raiz do repositório. Servidor, backup e tarefas agendadas estão em [implantacao.md](implantacao.md).

## Pedido e pagamento

O navegador manda só intenções (produtos, quantidades, personalização, endereço, serviço de frete, cupom e forma de pagamento). O servidor (`src/server/orders.ts`, chamado por `src/app/checkout/actions.ts`):

1. confere cada produto no banco (ativo, preço cadastrado, pedido mínimo, tema e cor válidos, estoque);
2. recalcula frete e cupom e calcula o total em centavos com a mesma função da sacola (`src/lib/pricing.ts`);
3. grava o pedido, com cópia de nome e preço de cada item, e reserva o estoque numa transação;
4. cria a cobrança no Asaas com o valor calculado aqui. Se a cobrança falhar, o pedido é cancelado e o estoque volta.

Uma chave de idempotência por tentativa evita pedido duplicado (duplo clique, rede instável). A confirmação (`/checkout/confirmacao?pedido=…&token=…`) é montada no servidor e exige o token do pedido. O Asaas avisa o resultado em `POST /api/pagamentos/webhook`.

### Asaas

`src/server/asaas.ts` fala com a API; `src/server/payments.ts` liga o pedido a ela.

- Pix: QR Code e copia e cola na página do pedido, válidos por 24 horas. Boleto: linha digitável e PDF, com vencimento em 3 dias. Cartão: botão para a página do Asaas (`invoiceUrl`); nenhum dado de cartão passa pela loja.
- A cliente é procurada pelo CPF e criada ou atualizada, com os avisos do Asaas desligados, porque os e-mails saem da loja.
- Webhook: exige `ASAAS_WEBHOOK_TOKEN` no cabeçalho `asaas-access-token`. `PAYMENT_CONFIRMED` e `PAYMENT_RECEIVED` liberam a arte; `PAYMENT_OVERDUE` cancela Pix e cartão e devolve o estoque; `PAYMENT_REFUNDED` marca o estorno e cancela o que ainda não foi enviado. Boleto vencido não é cancelado pelo webhook: quem paga no último dia só é confirmado depois do vencimento.
- Cancelar um pedido não pago encerra a cobrança no Asaas. O reembolso de um pedido pago é feito no painel do Asaas.
- Sem `ASAAS_API_KEY`, o pedido é aceito e a página dele pede para combinar o pagamento pelo WhatsApp.

Para ligar (primeiro no sandbox, https://sandbox.asaas.com), no servidor, em `/srv/mimos`:

1. Crie a chave em Integrações → Chaves de API e preencha `ASAAS_API_KEY` no `.env.production` **sem os cifrões** (`$aact_hmlg_…::$aach_…` vira `aact_hmlg_…::aach_…`). O Next troca `$nome` por variável; a loja recoloca os cifrões.
2. Gere o token do webhook com `openssl rand -hex 32` e preencha `ASAAS_WEBHOOK_TOKEN`.
3. No Asaas, em Integrações → Webhooks, cadastre `https://www.mimosdathaty.com.br/api/pagamentos/webhook` (com www: o Asaas não segue redirecionamento), o mesmo token, envio sequencial e os eventos `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_OVERDUE` e `PAYMENT_REFUNDED`.
4. `sudo systemctl restart mimos` e `npm run asaas:testar`, que confere a chave, a chave Pix e o webhook sem criar cobrança.

No sandbox, a página do pedido avisa que a cobrança é de teste, e o pagamento é simulado pelo painel do Asaas. Para cobrar de verdade, troque a chave, `ASAAS_AMBIENTE=producao` e o webhook da conta de produção.

### Prazo para pagar

Pix e cartão, 24 horas; boleto, até o fim do terceiro dia (`src/server/payment-deadline.ts`). O vencimento fica no pedido (`pagamento_expira_em`), e o timer só cancela depois de uma folga para a confirmação chegar: 1 hora no Pix e no cartão, 3 dias úteis no boleto. Antes de cancelar, a cobrança é encerrada no Asaas; se ela já tiver sido paga, o pedido é confirmado, e se o Asaas não responder, fica para a próxima rodada. Pedido sem vencimento não expira sozinho: é o caso dos feitos sem `ASAAS_API_KEY`.

### Fotos sem uso

A limpeza (`src/server/orphan-files.ts`) compara o armazenamento com o banco. Conta como sem uso a foto do painel com mais de 7 dias que nenhum produto, categoria ou ajuste da loja cita, e a referência de cliente com mais de 30 dias que não está em nenhum pedido (a sacola fica no navegador e pode virar pedido semanas depois). Arquivos fora do formato das chaves da loja, como os backups, nunca entram.

### E-mails

Por SMTP, com nodemailer (`src/server/mailer.ts`); os textos ficam em `src/server/email-templates.ts`. A cliente recebe: pedido recebido (com o link da confirmação), pagamento confirmado, arte enviada e pedido enviado (com o rastreio, e de novo se o código for preenchido ou trocado depois). Na retirada em Mococa, o último vira "pronto para retirada". Os e-mails da conta estão em "Conta da cliente".

O envio acontece depois da resposta, com até 3 tentativas, e nunca derruba o pedido, o webhook nem o painel. O que não sair aparece no histórico do pedido, para avisar a cliente pelo WhatsApp. Se a loja reiniciar no meio das tentativas, aquele e-mail se perde. Cada link usa `NEXT_PUBLIC_SITE_URL`.

Para ligar com o Gmail: ative a verificação em duas etapas na conta da loja, crie uma senha de app em https://myaccount.google.com/apppasswords e preencha no `.env.production` do servidor `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER` e `SMTP_PASS`. Depois, `npm run email:testar -- voce@email.com` envia um e-mail de teste, e `sudo systemctl restart mimos` liga os envios.

### Conta da cliente

Opcional: dá para comprar sem ela. As telas são `/criar-conta`, `/entrar`, `/esqueci-a-senha`, `/nova-senha`, `/confirmar-email` e `/conta` (Meus pedidos); as regras ficam em `src/server/accounts.ts` e as ações em `src/app/conta/actions.ts`.

- **Confirmação do e-mail**: a conta funciona logo depois do cadastro, mas os pedidos feitos sem login com o mesmo e-mail só aparecem depois da confirmação. O link exige estar logada na conta ou informar a senha dela: assim, ninguém cria uma conta com o e-mail de outra pessoa e espera ela clicar.
- **Links por e-mail**: de uso único; o de confirmar vale 48 horas e o de nova senha, 60 minutos. No banco fica só o SHA-256 do token. Abrir a página não gasta o link, só o botão.
- **Nova senha**: derruba as sessões abertas, anula os outros links e confirma o e-mail. Vale também para as contas do painel.
- **Limites** (em memória, por IP): cadastro, 10 por hora; login, 5 a cada 15 minutos por e-mail e 50 no total; recuperação, 10 por hora, e 3 por hora para o mesmo e-mail.
- **Sem SMTP**: cadastro e login funcionam; a confirmação não aparece e "Esqueci a senha" manda para o WhatsApp. Quem se cadastrou nesse período confirma depois, em `/conta`.

### Imagem de referência

Na página do produto, a cliente pode enviar uma imagem do convite ou da decoração (JPG, PNG ou WebP, até 8 MB, 20 envios por hora por IP). Ela vai direto para a pasta privada `referencias/` do S3 e o pedido guarda só a chave. A imagem aparece na confirmação do pedido (para quem tem o link com o token) e no detalhe do pedido no painel, sempre por links temporários de 1 hora. Precisa da regra "ReferenciasDasClientes" de `deploy/iam-policy.json` no papel da instância; a política pública do bucket não inclui essa pasta.

### Promoções

- **Por produto ("de/por")**: no cadastro do produto, "Preço promocional" com início e fim opcionais. Durante o período, a loja mostra o preço normal riscado, o promocional e o selo com a porcentagem; o Pix mantém o mesmo desconto do Pix sobre o promocional. O pedido cobra o promocional (`src/lib/promo.ts`, a mesma conta na vitrine e no servidor).
- **Por carrinho (desconto progressivo)**: em Painel → Promoções, até 5 faixas "compras a partir de R$ X, Y% de desconto", automáticas, sem código. A sacola avisa quanto falta para a próxima faixa.
- **Regra de soma**: a promoção do produto sempre vale. Desconto progressivo e cupom não somam: a loja aplica o que der mais desconto, e o cupom que perdeu não conta como usado.

### Cupons

Em Painel → Cupons: código, desconto em % ou em R$, compra mínima, período de validade (dias inteiros, horário de Brasília), limite total de usos, "uma vez por cliente" (pelo CPF) e ativo/pausado. A sacola explica por que um cupom não vale (expirado, compra mínima...), e o fechamento do pedido confere tudo de novo, com o limite de usos dentro da transação. O uso conta pelos pedidos não cancelados; cupom já usado não pode ser excluído nem trocar de código, só pausado.

### Coleções sazonais

Em Painel → Página inicial → Coleções sazonais: até 6 faixas (Natal, Páscoa, Dia das Mães...), cada uma com destaque, título, texto, foto, categoria do botão e a opção "Ativa". As ativas aparecem na página inicial na ordem da lista; desmarcar "Ativa" esconde a faixa sem perder o texto.

### Instagram na página inicial

Os 6 posts mais recentes vêm da API oficial do Instagram (`src/server/instagram.ts`), com `INSTAGRAM_TOKEN` no `.env.production`. A conta precisa ser Comercial ou de Criador de conteúdo. Para gerar o token: em developers.facebook.com, crie um app do tipo "Empresa", adicione o produto "Instagram" (API com login do Instagram), em "Gerar tokens de acesso" adicione a conta da loja e copie o token. Ele dura 60 dias, mas a loja renova sozinha a cada 7 e guarda o novo no banco. Os posts ficam 1 hora em memória. Sem token, ou com a API fora do ar, a seção some da página.

### No painel (`/admin/pedidos`)

Lista com filtro por status, busca por número, nome ou e-mail e um contador de pedidos pagos esperando arte no menu. No detalhe ficam os itens com toda a personalização, o contato da cliente (botão que abre o WhatsApp dela já com o número do pedido), a entrega e o histórico de quem mudou o quê.

- O status só avança depois do pagamento confirmado: Pagamento confirmado → Arte enviada → Arte aprovada → Em produção → Enviado (com código de rastreio, que aparece para a cliente). Se marcar errado, é só escolher o status certo.
- Cancelar pede um motivo e devolve o estoque. Se o pagamento já tinha sido aprovado, o reembolso é feito no painel do Asaas; se ele chegar depois do cancelamento, o pedido continua cancelado e o histórico avisa para reembolsar.

### Frete

Sai sempre do CEP da loja (`CEP_ORIGEM`, 13732-000). Com `MELHOR_ENVIO_TOKEN` no `.env.production`, a cotação é real no Melhor Envio (Correios PAC e SEDEX e Jadlog; `MELHOR_ENVIO_SERVICOS` troca a lista), com o peso e as medidas de uma unidade embalada que você informa em cada produto no painel (vazio usa 200 g e 16 × 11 × 2 cm). A mesma cotação vale por 10 minutos, então a sacola, o checkout e o pedido mostram o mesmo valor. Para gerar o token: no Melhor Envio, Configurações → Permissões de acesso → Gerar novo token, marcando o cálculo de frete.

Para CEPs de Mococa e região (prefixos de `RETIRADA_CEPS`, padrão `137`), aparece também "Retirada em Mococa/SP", sem custo, combinada pelo WhatsApp. Ela entra por último, para nunca ser escolhida sem querer, e continua disponível se a transportadora estiver fora do ar.

Sem token, o frete vem de `FRETE_SIMULADO`. Nesse caso, o pedido só fecha com essa variável definida e com produtos que tenham preço: o servidor não cobra valor indefinido.

## Estrutura

- `src/server/db`: schema, conexão (aplica as migrações) e o catálogo inicial (`seed.ts`).
- `src/server/catalog.ts`: leitura do catálogo para a loja. Ler daqui torna a página dinâmica, então o que o admin salva aparece na hora, sem novo build.
- `src/server/admin-catalog.ts`: escrita do catálogo, com validação (zod).
- `src/server/auth.ts`: login, sessão (cookie httpOnly; no banco só o SHA-256 do token) e `requireAdmin`/`requireAdminPage`.
- `src/server/accounts.ts`: cadastro, confirmação do e-mail e nova senha.
- `src/server/storage.ts`: fotos no S3 (URL pré-assinada) ou numa pasta local, servida por `/arquivos/...`.
- `src/server/admin-orders.ts`: pedidos no painel (lista, detalhe, regras de status e cancelamento).
- `src/server/shipping.ts` e `melhor-envio.ts`: cotação de frete.
- `src/server/settings.ts`: ajustes da loja editáveis no painel (foto principal da página inicial).
- `src/app/admin`: painel (pedidos, produtos, categorias e página inicial). Toda gravação passa por `requireAdmin()` nas Server Actions de `src/app/admin/actions.ts`.
- `src/app/api/produtos`: `GET /api/produtos?slugs=a,b`, dados públicos para sacola, checkout e favoritos (hook `useProducts`).
- `src/app/globals.css`: tokens de design (`@theme`); `src/app/fonts.ts`: Dancing Script, Quicksand e Nunito, hospedadas em `src/app/fonts` (o build não baixa nada do Google).
- `src/components`: `ui` (botões, campos, toast, gaveta), `layout`, `product`, `cart`, `checkout`, `favorites`, `admin`.
- `src/data/mock.ts`: configuração da loja (contatos, CNPJ, links de ajuda). Prazo de produção e informações de entrega são de cada produto, no cadastro.
- `src/data/content.ts`: textos das páginas de ajuda e legais (as legais pedem revisão jurídica).

## Ainda simulado

Frete sem `MELHOR_ENVIO_TOKEN` (`FRETE_SIMULADO`). A sacola fica no `localStorage` e os dados do checkout no `sessionStorage`; o pedido em si fica no banco.
