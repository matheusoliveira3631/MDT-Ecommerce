import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { simpleParser, type ParsedMail } from "mailparser";
import { SMTPServer, type SMTPServerOptions } from "smtp-server";
import { getOrderAdmin, updateOrderStatus } from "../../src/server/admin-orders";
import { createDatabase, type Database } from "../../src/server/db/connect";
import { pedidos, produtos } from "../../src/server/db/schema";
import { seedCatalog } from "../../src/server/db/seed";
import { greeting, orderReceivedEmail, orderShippedEmail, passwordResetEmail, type OrderEmailData } from "../../src/server/email-templates";
import { createSender, smtpConfig, type EmailMessage } from "../../src/server/mailer";
import { sendOrderEmail, type OrderEvent } from "../../src/server/order-emails";
import { applyPaymentUpdate, createOrder, type OrderDeps } from "../../src/server/orders";
import { RETIRADA_SERVICO } from "../../src/server/pickup";

let db: Database;
let avisos: Array<[OrderEvent, number]>;
let chargeCount = 0;
const notify = (evento: OrderEvent, pedidoId: number) => void avisos.push([evento, pedidoId]);

const deps = (overrides: Partial<OrderDeps> = {}): OrderDeps => ({
  quoteShipping: async () => [{ servico: "PAC", prazo: "8 dias úteis", valorCentavos: 2590 }],
  createCharge: async () => ({ id: `cob_${++chargeCount}`, status: "pendente", instrucoes: {} }),
  notify,
  ...overrides,
});

const input = () => ({
  chaveIdempotencia: crypto.randomUUID(),
  itens: [
    { produtoSlug: "caixa-milk-personalizada", quantidade: 20, personalizacao: { tema: "Safari", nome: "Helena", cor: "Lilás" } },
  ],
  cliente: { nome: "Maria Souza", email: "maria@email.com", cpf: "529.982.247-25", whatsapp: "(35) 99999-8888" },
  endereco: { cep: "37200-000", rua: "Rua A", numero: "10", bairro: "Centro", cidade: "Lavras", uf: "MG" },
  freteServico: "PAC",
  pagamento: "pix",
});

async function novoPedido(overrides: Partial<OrderDeps> = {}) {
  const result = await createOrder(db, input(), deps(overrides));
  if (!result.ok) throw new Error(result.error);
  return db.select().from(pedidos).where(eq(pedidos.numero, result.numero)).get()!;
}

const exemplo: OrderEmailData = {
  numero: "MT00042",
  token: "tok_en-1",
  clienteNome: "Maria Souza",
  pagamentoMetodo: "pix",
  pago: false,
  itens: [{ nome: "Caixa <milk>", quantidade: 20, precoUnitarioCentavos: 500 }],
  subtotalCentavos: 10000,
  freteServico: "PAC",
  fretePrazo: "8 dias úteis",
  freteCentavos: 2590,
  descontoCentavos: 1000,
  descontoDescricao: "Cupom MIMO10",
  totalCentavos: 11590,
  rastreio: null,
};

test.beforeEach(() => {
  avisos = [];
  db = createDatabase(":memory:");
  seedCatalog(db);
  db.update(produtos)
    .set({ precoBaseCentavos: 550, precoPixCentavos: 500, estoque: 100 })
    .where(eq(produtos.slug, "caixa-milk-personalizada"))
    .run();
});

test("cada etapa avisa uma vez, mesmo com envio e webhook repetidos", async () => {
  const body = input();
  await createOrder(db, body, deps());
  await createOrder(db, body, deps());
  const { id, numero, pagamentoId } = db.select().from(pedidos).get()!;
  expect(avisos).toEqual([["pedido_recebido", id]]);

  applyPaymentUpdate(db, pagamentoId!, "aprovado", notify);
  applyPaymentUpdate(db, pagamentoId!, "aprovado", notify);
  expect(avisos.slice(1)).toEqual([["pagamento_confirmado", id]]);

  const mudar = (status: string, extra = {}) => updateOrderStatus(db, { numero, status, ...extra }, "Tati", notify);
  mudar("arte_enviada");
  mudar("arte_enviada", { nota: "Ajuste no nome" });
  mudar("aprovada");
  mudar("em_producao");
  expect(avisos.slice(2)).toEqual([["arte_enviada", id]]);

  // Enviado sem código; depois o código chega (avisa de novo) e uma nota não reenvia
  mudar("enviado");
  mudar("enviado", { rastreio: "QB123456789BR" });
  mudar("enviado", { nota: "Cliente avisada" });
  expect(avisos.slice(3)).toEqual([
    ["pedido_enviado", id],
    ["pedido_enviado", id],
  ]);
});

test("cobrança que falha ou expira e pagamento após o cancelamento não avisam nada", async () => {
  await createOrder(db, input(), deps({ createCharge: async () => Promise.reject(new Error("fora do ar")) }));
  expect(avisos).toEqual([]);
  const pedido = await novoPedido();
  applyPaymentUpdate(db, pedido.pagamentoId!, "expirado", notify);
  applyPaymentUpdate(db, pedido.pagamentoId!, "aprovado", notify);
  expect(avisos).toEqual([["pedido_recebido", pedido.id]]);
});

test("erro ao avisar não derruba o pedido, o pagamento nem o painel", async () => {
  const quebrado = () => {
    throw new Error("sem agendador");
  };
  const pedido = await novoPedido({ notify: quebrado });
  expect(applyPaymentUpdate(db, pedido.pagamentoId!, "aprovado", quebrado)).toBe("ok");
  expect(updateOrderStatus(db, { numero: pedido.numero, status: "arte_enviada" }, "Tati", quebrado)).toEqual({ ok: true });
  expect(db.select().from(pedidos).get()!.status).toBe("arte_enviada");
});

test("o e-mail vai para a cliente com o link da confirmação; se falhar, fica no histórico", async () => {
  const pedido = await novoPedido();
  const enviados: EmailMessage[] = [];
  expect(await sendOrderEmail(db, "pedido_recebido", pedido.id, async (m) => void enviados.push(m))).toBe(true);
  expect(enviados[0].to).toBe("maria@email.com");
  expect(enviados[0].text).toContain(`/checkout/confirmacao?pedido=${pedido.numero}&token=${pedido.tokenAcesso}`);
  expect(getOrderAdmin(db, pedido.numero)!.historico).toHaveLength(1);

  expect(await sendOrderEmail(db, "pedido_recebido", pedido.id, async () => Promise.reject(new Error("SMTP fora")))).toBe(false);
  expect(getOrderAdmin(db, pedido.numero)!.historico[0]).toMatchObject({
    status: "aguardando_pagamento",
    autor: "E-mail",
    nota: 'O e-mail "Pedido recebido" não foi enviado. Avise a cliente pelo WhatsApp.',
  });
});

test("pedido recebido: itens, desconto e total, com o HTML escapado", () => {
  const { subject, html, text } = orderReceivedEmail(exemplo);
  expect(subject).toBe("Pedido MT00042 recebido");
  expect(html).toContain("20 × Caixa &lt;milk&gt;");
  expect(html).not.toContain("<milk>");
  expect(text).toMatch(/Cupom MIMO10: −R\$\s10,00/);
  expect(text).toMatch(/Total no Pix: R\$\s115,90/);
  expect(text).toContain("os dados do Pix estão na página do pedido");
  expect(orderReceivedEmail({ ...exemplo, pago: true }).text).toContain("O pagamento já está confirmado.");
});

test("pedido enviado: rastreio dos Correios, de outra transportadora, sem código e retirada", () => {
  const correios = orderShippedEmail({ ...exemplo, rastreio: "QB123456789BR" });
  expect(correios.text).toContain("Código de rastreio: QB123456789BR");
  expect(correios.html).toContain("https://rastreamento.correios.com.br/");
  const outra = orderShippedEmail({ ...exemplo, freteServico: "Jadlog Package", rastreio: "12345678901234" });
  expect(outra.text).toContain("Código de rastreio: 12345678901234");
  expect(outra.text).not.toContain("Correios");
  expect(orderShippedEmail(exemplo).text).not.toContain("rastreio");
  const retirada = orderShippedEmail({ ...exemplo, freteServico: RETIRADA_SERVICO });
  expect(retirada.subject).toBe("Pedido MT00042 pronto para retirada");
  expect(retirada.text).not.toContain("a caminho");
});

test("a saudação só usa um primeiro nome de verdade", () => {
  expect(greeting("  Maria Souza")).toBe("Oi, Maria!");
  expect(greeting("Ana-Lívia")).toBe("Oi, Ana-Lívia!");
  expect(greeting("https://golpe.com Ganhe um prêmio")).toBe("Oi!");
  expect(greeting("golpe.com")).toBe("Oi!");
  expect(greeting("")).toBe("Oi!");
});

test("recuperação de senha: link, validade e aviso para quem não pediu", () => {
  const { text, html } = passwordResetEmail({ nome: "Maria", url: "https://loja.com/nova-senha?token=a&x=1", validadeMinutos: 60 });
  expect(text).toContain("Criar nova senha: https://loja.com/nova-senha?token=a&x=1");
  expect(html).toContain('href="https://loja.com/nova-senha?token=a&amp;x=1"');
  expect(text).toContain("vale por 60 minutos e só pode ser usado uma vez");
  expect(text).toContain("Se não foi você, ignore este e-mail");
});

test("sem servidor, usuário ou senha, o SMTP fica desligado", () => {
  expect(smtpConfig({})).toBeNull();
  expect(smtpConfig({ SMTP_HOST: "smtp.gmail.com", SMTP_USER: "loja@gmail.com", SMTP_PASS: " " })).toBeNull();
  expect(smtpConfig({ SMTP_HOST: "smtp.gmail.com", SMTP_USER: "loja@gmail.com", SMTP_PASS: "abc" })).toEqual({
    host: "smtp.gmail.com",
    port: 465,
    user: "loja@gmail.com",
    pass: "abc",
    from: "Mimos da Tati <loja@gmail.com>",
  });
});

/** Sobe um SMTP local só durante `fn`. */
async function withSmtp(options: SMTPServerOptions, fn: (port: number) => Promise<void>) {
  const server = new SMTPServer({ disabledCommands: ["STARTTLS"], allowInsecureAuth: true, ...options });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await fn((server.server.address() as AddressInfo).port);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const smtp = (port: number) => ({ host: "127.0.0.1", port, user: "loja", pass: "certa", from: "Mimos da Tati <loja@teste.com>" });
const mensagem = { to: "maria@email.com", subject: "Olá, João", html: "<p>Oi</p>", text: "Oi" };

test("SMTP: falha passageira tenta de novo e a mensagem chega inteira", async () => {
  let conexoes = 0;
  const recebidos: ParsedMail[] = [];
  await withSmtp(
    {
      onAuth: (_auth, _session, cb) => cb(null, { user: "loja" }),
      onMailFrom: (_address, _session, cb) =>
        ++conexoes === 1 ? cb(Object.assign(new Error("Tente mais tarde"), { responseCode: 451 })) : cb(),
      onData: (stream, _session, cb) => void simpleParser(stream).then((mail) => (recebidos.push(mail), cb()), cb),
    },
    async (port) => createSender(smtp(port), [0, 0])(mensagem),
  );
  expect(conexoes).toBe(2);
  expect(recebidos).toHaveLength(1);
  expect(recebidos[0]).toMatchObject({ subject: "Olá, João", text: expect.stringContaining("Oi") });
  expect(recebidos[0].from?.text).toContain("loja@teste.com");
  expect(recebidos[0].replyTo?.text).toBe("mimosdatatimococa@gmail.com");
});

test("SMTP: senha recusada não insiste", async () => {
  let logins = 0;
  await withSmtp(
    {
      onAuth: (_auth, _session, cb) => {
        logins++;
        cb(Object.assign(new Error("Senha errada"), { responseCode: 535 }));
      },
    },
    async (port) => {
      await expect(createSender(smtp(port), [0, 0])(mensagem)).rejects.toMatchObject({ code: "EAUTH" });
    },
  );
  expect(logins).toBe(1);
});
