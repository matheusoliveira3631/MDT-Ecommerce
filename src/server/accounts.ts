import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "./db/connect";
import { sessoes, tokensConta, usuarios } from "./db/schema";
import { hashPassword, MIN_PASSWORD_LENGTH } from "./password";

/*
 * Conta da cliente: cadastro e os links de uso único (confirmar e-mail e nova
 * senha). Cookies e e-mail ficam nas ações; aqui só o banco, que entra como
 * parâmetro para os testes usarem um em memória.
 */

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

export type TokenTipo = "confirmar_email" | "nova_senha";

const MINUTO = 60 * 1000;
export const TOKEN_MINUTOS: Record<TokenTipo, number> = { confirmar_email: 48 * 60, nova_senha: 60 };

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(200, "Informe um e-mail válido, ex.: maria@email.com.")
  .email("Informe um e-mail válido, ex.: maria@email.com.");

export const senhaSchema = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`)
  .max(200, "Use no máximo 200 caracteres.");

export const cadastroSchema = z.object({
  nome: z.string().trim().min(2, "Informe seu nome completo.").max(120, "Use no máximo 120 caracteres."),
  email: emailSchema,
  senha: senhaSchema,
});

export interface AccountRef {
  id: number;
  nome: string;
  email: string;
}

/** Cria a conta de cliente, com o e-mail ainda por confirmar; `null` se o e-mail já tem conta. */
export async function registerAccount(db: Database, input: z.infer<typeof cadastroSchema>): Promise<AccountRef | null> {
  const { nome, email, senha } = input;
  if (findAccount(db, email)) return null;
  const senhaHash = await hashPassword(senha);
  // Dois cadastros ao mesmo tempo: só um grava
  const created = db
    .insert(usuarios)
    .values({ nome, email, senhaHash, papel: "cliente" })
    .onConflictDoNothing({ target: usuarios.email })
    .returning({ id: usuarios.id })
    .get();
  return created ? { id: created.id, nome, email } : null;
}

export function findAccount(db: Database, email: string): AccountRef | null {
  return db.select({ id: usuarios.id, nome: usuarios.nome, email: usuarios.email }).from(usuarios).where(eq(usuarios.email, email)).get() ?? null;
}

/** Gera o token do link; no banco fica só o SHA-256. */
export function issueToken(db: Database, usuarioId: number, tipo: TokenTipo): string {
  const now = Date.now();
  // Aproveita para limpar os vencidos
  db.delete(tokensConta).where(lt(tokensConta.expiraEm, new Date(now))).run();
  const token = randomBytes(32).toString("base64url");
  db.insert(tokensConta)
    .values({ id: sha256(token), usuarioId, tipo, expiraEm: new Date(now + TOKEN_MINUTOS[tipo] * MINUTO) })
    .run();
  return token;
}

const valido = (token: string, tipo: TokenTipo) =>
  and(eq(tokensConta.id, sha256(token)), eq(tokensConta.tipo, tipo), gt(tokensConta.expiraEm, new Date()));

/** De quem é o link, se ainda vale. Não gasta o token: programas de e-mail abrem links sozinhos. */
export function accountOfToken(db: Database, token: string, tipo: TokenTipo): AccountRef | null {
  return (
    db
      .select({ id: usuarios.id, nome: usuarios.nome, email: usuarios.email })
      .from(tokensConta)
      .innerJoin(usuarios, eq(tokensConta.usuarioId, usuarios.id))
      .where(valido(token, tipo))
      .get() ?? null
  );
}

/**
 * Troca a senha com o link e devolve o id da conta (`null` se o link não vale
 * mais). Derruba as sessões abertas e anula os outros links. Quem abriu o link
 * lê a caixa de entrada, então o e-mail também fica confirmado.
 */
export async function resetPassword(db: Database, token: string, senha: string): Promise<number | null> {
  if (!accountOfToken(db, token, "nova_senha")) return null;
  const senhaHash = await hashPassword(senha);
  return db.transaction((tx) => {
    // Apagar é o que garante o uso único, mesmo com dois envios ao mesmo tempo
    const used = tx.delete(tokensConta).where(valido(token, "nova_senha")).returning({ usuarioId: tokensConta.usuarioId }).get();
    if (!used) return null;
    const { usuarioId } = used;
    tx.update(usuarios).set({ senhaHash, emailConfirmadoEm: new Date() }).where(eq(usuarios.id, usuarioId)).run();
    tx.delete(sessoes).where(eq(sessoes.usuarioId, usuarioId)).run();
    tx.delete(tokensConta).where(eq(tokensConta.usuarioId, usuarioId)).run();
    return usuarioId;
  });
}

/**
 * Confirma o e-mail com o link. Quem chama precisa antes ter provado que é a
 * dona da conta (`usuarioId` vem da sessão ou da senha): sem isso, alguém
 * criaria a conta com o e-mail de outra pessoa e esperaria ela clicar.
 */
export function confirmEmail(db: Database, token: string, usuarioId: number): boolean {
  return db.transaction((tx) => {
    const used = tx
      .delete(tokensConta)
      .where(and(valido(token, "confirmar_email"), eq(tokensConta.usuarioId, usuarioId)))
      .returning({ id: tokensConta.id })
      .get();
    if (!used) return false;
    tx.update(usuarios).set({ emailConfirmadoEm: new Date() }).where(eq(usuarios.id, usuarioId)).run();
    tx.delete(tokensConta).where(and(eq(tokensConta.usuarioId, usuarioId), eq(tokensConta.tipo, "confirmar_email"))).run();
    return true;
  });
}
