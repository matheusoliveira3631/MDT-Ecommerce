# Mimos da Tati

Loja virtual completa, feita sob medida para um negócio real: a [Mimos da Tati](https://www.mimosdathaty.com.br), papelaria personalizada de Mococa/SP. A cliente escolhe o tema, o nome e as cores de cada peça, calcula o frete e fecha o pedido; a loja cuida do catálogo, das promoções e da produção num painel próprio.

**[Ver a loja no ar →](https://www.mimosdathaty.com.br)**

`Next.js 15` · `React 19` · `TypeScript` · `Tailwind CSS v4` · `SQLite + Drizzle` · `S3` · `EC2` · `Playwright`

![Página inicial da loja](docs/img/inicio.webp)

> **In English:** a custom e-commerce for a small personalized stationery shop, live in production. Storefront, checkout, customer accounts and admin panel in a single Next.js app, with SQLite, S3 uploads, continuous database backups and automated deploys to one EC2 instance.

## O que tem

**Para a cliente**

- Personalização por produto: tema, nome, idade, cores, observações e envio de uma imagem de referência.
- Sacola, favoritos, busca, cupom e desconto progressivo.
- Frete dos Correios e da Jadlog cotado no Melhor Envio, com retirada gratuita para a região.
- Compra sem cadastro ou com conta, que reúne os pedidos num lugar só.

**Para a loja**

- Pedidos do pagamento ao envio, com histórico de quem mudou o quê.
- Produtos, fotos, estoque, categorias, cupons, promoções com data e coleções sazonais, sem mexer em código.
- Pedido não pago é cancelado sozinho no fim do prazo, e o estoque volta.

| Produto | Pagamento |
| --- | --- |
| ![Página do produto com a personalização](docs/img/produto.webp) | ![Etapa de pagamento do checkout](docs/img/pagamento.webp) |
| **Painel: pedidos** | **Painel: detalhe do pedido** |
| ![Lista de pedidos no painel](docs/img/painel-pedidos.webp) | ![Pedido com a personalização, os valores e a troca de status](docs/img/painel-pedido.webp) |

![Loja no celular: início, listagem e produto](docs/img/celular.webp)

<sub>Capturas do app rodando localmente, com clientes, pedidos e preços fictícios e ilustrações no lugar das fotos.</sub>

## Arquitetura

Um servidor só, de propósito: o volume da loja cabe nele com folga, e há menos peças para pagar e manter.

```mermaid
flowchart LR
    cliente(["Navegador"])

    subgraph ec2["EC2 · Ubuntu + systemd"]
        nginx["Nginx<br/>HTTPS"]
        app["Next.js<br/>loja, checkout e painel"]
        db[("SQLite")]
        litestream["Litestream"]
        timers["Timers<br/>expirar pedidos, listar fotos sem uso"]
    end

    s3[("S3<br/>fotos e backups")]
    apis["Melhor Envio · Asaas<br/>SMTP · Instagram"]
    actions["GitHub Actions"]

    cliente --> nginx --> app --> db
    cliente -- "fotos (URL pré-assinada)" --> s3
    app --> apis
    timers --> db
    timers --> s3
    db --> litestream -- "réplica contínua" --> s3
    actions -- "push na main: tipos, lint e deploy por SSH" --> ec2
```

### O caminho de um pedido

```mermaid
sequenceDiagram
    actor C as Cliente
    participant L as Loja (servidor)
    participant B as SQLite
    participant A as Asaas

    C->>L: itens, endereço, frete e forma de pagamento (sem preços)
    L->>B: lê preços, estoque e cupom
    L->>L: recalcula frete, desconto e total em centavos
    L->>B: grava o pedido e reserva o estoque (uma transação)
    L->>A: cria a cobrança com o total calculado
    alt cobrança criada
        L-->>C: Pix, boleto ou página segura do cartão
        A->>L: webhook autenticado: pagamento confirmado
        L->>B: libera o pedido para a arte
    else falhou
        L->>B: cancela e devolve o estoque
        L-->>C: pede para tentar de novo
    end
```

## Decisões técnicas

| Decisão | Por quê | O que custa |
| --- | --- | --- |
| **SQLite no disco do servidor**, com Litestream | Nenhum banco para administrar ou pagar à parte, e backup contínuo no S3 com 30 dias de histórico | Prende a loja a uma instância; escalar para várias exigiria trocar o banco |
| **O navegador manda intenções, não valores** | Preço, frete, cupom e total são recalculados no servidor, então mexer na requisição não muda o que é cobrado | Cada regra de preço precisa valer na tela e no servidor; por isso as duas usam a mesma função pura, em centavos inteiros |
| **Chave de idempotência e reserva de estoque na transação** | Duplo clique não gera dois pedidos, e dois pedidos simultâneos não vendem a mesma peça | O estoque fica preso até o pagamento ou o fim do prazo |
| **Upload direto para o S3** por URL pré-assinada | A foto não passa pelo servidor, e nenhuma chave da AWS fica nele: o acesso vem do papel IAM | Exige configurar CORS e política do bucket |
| **Cartão só na página do gateway** | Nenhum dado de cartão passa pela loja | A cliente sai do site para pagar |
| **Sessão própria**: argon2 e cookie `httpOnly` | No banco fica só o hash do token, e dá para derrubar sessões na hora | Mais código de segurança para manter e testar |
| **E-mail sem fila** | Envio depois da resposta, com até 3 tentativas; falhar nunca derruba o pedido e vira aviso no painel | Um reinício no meio das tentativas perde aquele e-mail |

## Qualidade

Mais de 180 testes com Playwright: regras de negócio em banco na memória, fluxos ponta a ponta no build de produção e acessibilidade com axe (WCAG 2.1 AA). Eles sobem um servidor SMTP e um Asaas simulados, então nenhum teste manda e-mail ou cria cobrança de verdade. A suíte roda antes de cada push; o deploy confere tipos e lint, e só termina bem quando a loja responde.

## Situação das integrações

A loja, o painel, o frete e o backup estão em produção. O Asaas está implementado e testado contra o servidor simulado, mas **ainda sem chave**: por enquanto, o pagamento é combinado pelo WhatsApp. Os e-mails dependem de configurar um SMTP.

### Asaas

Pix, boleto, cartão e webhook. O passo a passo para ligar, com o endereço do webhook e os eventos, está em **[docs/funcionamento.md → Asaas](docs/funcionamento.md#asaas)**.

## Rodando localmente

Precisa do Node 22.

```bash
npm install
cp .env.example .env.local        # sem S3_BUCKET, as fotos ficam em ./data/uploads
npm run db:seed                   # cria o banco e importa o catálogo inicial
npm run admin:criar -- voce@email.com "Seu Nome"   # pede a senha no terminal
npm run dev                       # http://localhost:3000  (painel em /admin)
```

As migrações do banco rodam sozinhas na primeira conexão. Ao mudar `src/server/db/schema.ts`, gere uma nova com `npm run db:generate` e faça commit da pasta `drizzle/`.

### Testes

```bash
npx playwright install chromium   # só na primeira vez, numa máquina nova
npm test                          # recria o banco de testes, gera o build, sobe o servidor e roda tudo
npm run test:unit                 # só os testes unitários
```

- `tests/unit`: preços, cupons e promoções, fechamento do pedido, pagamentos, contas, expiração, e-mails e regras do painel.
- `tests/e2e`: navegação, produto, sacola, checkout, conta, favoritos, celular (390 px), painel e acessibilidade. Usam um banco próprio em `data/test`, com um admin e uma cliente de teste; cada compra simula um IP diferente, por causa do limite de pedidos por IP. Os e-mails recebidos ficam em `data/test/emails`.

## Documentação

- **[Como a loja funciona](docs/funcionamento.md)**: pedido, Asaas, e-mails, contas, promoções, frete, painel e estrutura do código.
- **[Implantação no EC2](docs/implantacao.md)**: AWS, servidor, backup e restauração, tarefas agendadas e deploy.

## Licença

Código sob a licença [MIT](LICENSE). O nome, a marca e as fotos da Mimos da Tati são da loja e não entram nela; as fontes em `src/app/fonts` seguem as licenças delas.
