import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { safeRedirect, withReturn } from "../../src/lib/redirect";
import {
  accountOfToken,
  cadastroSchema,
  confirmEmail,
  issueToken,
  registerAccount,
  resetPassword,
  TOKEN_MINUTOS,
} from "../../src/server/accounts";
import { createDatabase, type Database } from "../../src/server/db/connect";
import { pedidos, sessoes, tokensConta, usuarios } from "../../src/server/db/schema";
import { listOrdersOfUser } from "../../src/server/orders";
import { verifyPassword } from "../../src/server/password";

let db: Database;
const maria = { nome: "Maria Souza", email: "maria@email.com", senha: "uma-senha-boa" };

test.beforeEach(() => {
  db = createDatabase(":memory:");
});

const usuario = (id: number) => db.select().from(usuarios).where(eq(usuarios.id, id)).get()!;

async function novaConta(dados = maria) {
  const conta = await registerAccount(db, dados);
  if (!conta) throw new Error("conta não criada");
  return conta;
}

function pedido(numero: string, clienteEmail: string, usuarioId: number | null) {
  db.insert(pedidos)
    .values({
      numero,
      tokenAcesso: `token-${numero}`,
      chaveIdempotencia: numero,
      usuarioId,
      clienteNome: "Maria",
      clienteEmail,
      clienteCpf: "52998224725",
      clienteWhatsapp: "35999998888",
      endereco: { cep: "37200-000", rua: "Rua A", numero: "10", bairro: "Centro", cidade: "Lavras", uf: "MG" },
      freteServico: "PAC",
      fretePrazo: "8 dias úteis",
      freteCentavos: 0,
      subtotalCentavos: 1000,
      totalCentavos: 1000,
      pagamentoMetodo: "pix",
    })
    .run();
}

test("cadastro: senha em argon2, papel cliente e e-mail por confirmar", async () => {
  const { id } = await novaConta();
  const salvo = usuario(id);
  expect(salvo).toMatchObject({ papel: "cliente", emailConfirmadoEm: null });
  expect(salvo.senhaHash).toMatch(/^\$argon2id\$/);
  expect(await verifyPassword(salvo.senhaHash, maria.senha)).toBe(true);
});

test("cadastro repetido não cria outra conta nem troca a senha, mesmo ao mesmo tempo", async () => {
  const [a, b] = await Promise.all([registerAccount(db, maria), registerAccount(db, { ...maria, senha: "outra-senha-boa" })]);
  expect([a, b].filter(Boolean)).toHaveLength(1);
  const antes = db.select().from(usuarios).get()!.senhaHash;
  expect(await registerAccount(db, { ...maria, senha: "senha-do-invasor" })).toBeNull();
  expect(db.select().from(usuarios).all().map((u) => u.senhaHash)).toEqual([antes]);
});

test("cadastro: normaliza o e-mail e recusa nome, e-mail e senha ruins", () => {
  expect(cadastroSchema.parse({ ...maria, email: "  Maria@Email.com " }).email).toBe("maria@email.com");
  const ruim = cadastroSchema.safeParse({ nome: " ", email: "maria@", senha: "curta" });
  expect(new Set(ruim.error!.issues.map((i) => i.path[0]))).toEqual(new Set(["nome", "email", "senha"]));
});

test("link: no banco só o hash; vale para o tipo certo e até vencer", async () => {
  const { id } = await novaConta();
  const token = issueToken(db, id, "nova_senha");
  expect(db.select().from(tokensConta).get()!.id).not.toContain(token);
  expect(accountOfToken(db, token, "nova_senha")?.id).toBe(id);
  // Abrir a página não gasta o link
  expect(accountOfToken(db, token, "nova_senha")?.id).toBe(id);
  expect(accountOfToken(db, token, "confirmar_email")).toBeNull();
  expect(confirmEmail(db, token, id)).toBe(false);

  const { expiraEm } = db.select().from(tokensConta).get()!;
  expect(Math.abs(expiraEm.getTime() - Date.now() - TOKEN_MINUTOS.nova_senha * 60_000)).toBeLessThan(10_000);
  db.update(tokensConta).set({ expiraEm: new Date(Date.now() - 1) }).run();
  expect(accountOfToken(db, token, "nova_senha")).toBeNull();
  expect(await resetPassword(db, token, "senha-nova-123")).toBeNull();
  // O próximo link limpa os vencidos
  issueToken(db, id, "nova_senha");
  expect(db.select().from(tokensConta).all()).toHaveLength(1);
});

test("nova senha: uso único, derruba sessões e outros links e confirma o e-mail", async () => {
  const { id } = await novaConta();
  const outra = await novaConta({ ...maria, email: "ana@email.com" });
  for (const usuarioId of [id, outra.id]) {
    db.insert(sessoes).values({ id: `sessao-${usuarioId}`, usuarioId, expiraEm: new Date(Date.now() + 60_000) }).run();
  }
  const antigo = issueToken(db, id, "nova_senha");
  const token = issueToken(db, id, "nova_senha");

  const usos = await Promise.all([resetPassword(db, token, "senha-nova-123"), resetPassword(db, token, "senha-nova-456")]);
  expect(usos.filter((r) => r === id)).toHaveLength(1);
  expect(await resetPassword(db, token, "senha-nova-789")).toBeNull();
  expect(await resetPassword(db, antigo, "senha-nova-789")).toBeNull();

  const salvo = usuario(id);
  expect(await verifyPassword(salvo.senhaHash, usos[0] ? "senha-nova-123" : "senha-nova-456")).toBe(true);
  expect(salvo.emailConfirmadoEm).not.toBeNull();
  expect(db.select().from(sessoes).all().map((s) => s.usuarioId)).toEqual([outra.id]);
});

test("confirmar e-mail: só a dona da conta, uma vez", async () => {
  const { id } = await novaConta();
  const outra = await novaConta({ ...maria, email: "ana@email.com" });
  const token = issueToken(db, id, "confirmar_email");
  expect(confirmEmail(db, token, outra.id)).toBe(false);
  expect(usuario(outra.id).emailConfirmadoEm).toBeNull();
  expect(confirmEmail(db, token, id)).toBe(true);
  expect(usuario(id).emailConfirmadoEm).not.toBeNull();
  expect(confirmEmail(db, token, id)).toBe(false);
});

test("meus pedidos: os feitos sem login entram só com o e-mail confirmado", async () => {
  const { id, email } = await novaConta();
  const outra = await novaConta({ ...maria, email: "ana@email.com" });
  pedido("MT1", email, null);
  pedido("MT2", "presente@email.com", id);
  pedido("MT3", email, outra.id);
  pedido("MT4", "ana@email.com", null);
  const numeros = (emailConfirmado: boolean) => listOrdersOfUser(db, { id, email, emailConfirmado }).map((p) => p.numero);
  expect(numeros(false)).toEqual(["MT2"]);
  expect(numeros(true)).toEqual(["MT2", "MT1"]);
});

test("voltar depois do login: só caminhos da loja", () => {
  expect(safeRedirect("/admin/pedidos?status=enviado")).toBe("/admin/pedidos?status=enviado");
  for (const ruim of ["https://golpe.com", "//golpe.com", "/\\golpe.com", "/\t/golpe.com", "/.//golpe.com", "javascript:alert(1)", "", null]) {
    expect(safeRedirect(ruim), String(ruim)).toBe("/conta");
  }
  expect(withReturn("/criar-conta", "/sacola")).toBe("/criar-conta?voltar=%2Fsacola");
  expect(withReturn("/criar-conta", "//golpe.com")).toBe("/criar-conta");
});
