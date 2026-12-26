"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeRedirect } from "@/lib/redirect";
import { absoluteUrl } from "@/lib/site";
import {
  accountOfToken,
  cadastroSchema,
  confirmEmail,
  emailSchema,
  findAccount,
  issueToken,
  registerAccount,
  resetPassword,
  senhaSchema,
  TOKEN_MINUTOS,
  type AccountRef,
} from "@/server/accounts";
import { checkCredentials, getCurrentUser, startSession } from "@/server/auth";
import { db } from "@/server/db";
import { confirmAccountEmail, passwordResetEmail } from "@/server/email-templates";
import { emailEnabled, notifyAccount } from "@/server/notify";
import { clientIp, limitMessage } from "@/server/rate-limit";

export interface AccountFormState {
  error?: string;
  /** Erros por campo. */
  fields?: Partial<Record<"nome" | "email" | "senha", string>>;
  /** O que foi digitado, para não perder no erro (nunca a senha). */
  nome?: string;
  email?: string;
  /** O e-mail já tem conta: a tela mostra os links para entrar e recuperar a senha. */
  jaExiste?: boolean;
  enviado?: boolean;
}

const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;
const LINK_INVALIDO = "Este link venceu ou já foi usado.";

const field = (formData: FormData, name: string) => String(formData.get(name) ?? "");

function sendConfirmation(account: AccountRef) {
  if (!emailEnabled()) return;
  const token = issueToken(db, account.id, "confirmar_email");
  notifyAccount(
    account.email,
    confirmAccountEmail({
      nome: account.nome,
      url: absoluteUrl(`/confirmar-email?token=${token}`),
      validadeHoras: TOKEN_MINUTOS.confirmar_email / 60,
    }),
  );
}

export async function signUp(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const typed = { nome: field(formData, "nome"), email: field(formData, "email") };
  const parsed = cadastroSchema.safeParse({ ...typed, senha: field(formData, "senha") });
  if (!parsed.success) {
    const fields: AccountFormState["fields"] = {};
    for (const issue of parsed.error.issues) fields[issue.path[0] as "nome" | "email" | "senha"] ??= issue.message;
    return { ...typed, fields };
  }
  const blocked = limitMessage([`cadastro:${clientIp(await headers())}`, 10, HORA]);
  if (blocked) return { ...typed, error: blocked };

  const account = await registerAccount(db, parsed.data);
  if (!account) return { ...typed, jaExiste: true };

  sendConfirmation(account);
  await startSession(account.id);
  redirect(safeRedirect(formData.get("voltar")));
}

/** Pede o link de nova senha. A resposta é a mesma com ou sem conta. */
export async function requestPasswordReset(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const typed = field(formData, "email");
  const parsed = emailSchema.safeParse(typed);
  if (!parsed.success) return { email: typed, fields: { email: parsed.error.issues[0].message } };
  if (!emailEnabled()) return { email: typed, error: "A recuperação por e-mail está fora do ar. Fale com a gente pelo WhatsApp." };

  const email = parsed.data;
  const blocked = limitMessage([`recuperar:${clientIp(await headers())}`, 10, HORA], [`recuperar:${email}`, 3, HORA]);
  if (blocked) return { email: typed, error: blocked };

  const account = findAccount(db, email);
  if (account) {
    const token = issueToken(db, account.id, "nova_senha");
    notifyAccount(
      account.email,
      passwordResetEmail({
        nome: account.nome,
        url: absoluteUrl(`/nova-senha?token=${token}`),
        validadeMinutos: TOKEN_MINUTOS.nova_senha,
      }),
    );
  }
  return { email, enviado: true };
}

export async function setNewPassword(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const parsed = senhaSchema.safeParse(field(formData, "senha"));
  if (!parsed.success) return { fields: { senha: parsed.error.issues[0].message } };
  const blocked = limitMessage([`nova-senha:${clientIp(await headers())}`, 10, 15 * MINUTO]);
  if (blocked) return { error: blocked };

  const usuarioId = await resetPassword(db, field(formData, "token"), parsed.data);
  if (!usuarioId) return { error: `${LINK_INVALIDO} Peça um novo em “Esqueci a senha”.` };
  await startSession(usuarioId);
  redirect("/conta?aviso=senha-trocada");
}

/** Confirma o e-mail; quem não está logada na conta do link informa a senha dela. */
export async function confirmEmailAction(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const token = field(formData, "token");
  const account = accountOfToken(db, token, "confirmar_email");
  if (!account) return { error: LINK_INVALIDO };

  if ((await getCurrentUser())?.id !== account.id) {
    const blocked = limitMessage([`confirmar:${clientIp(await headers())}:${account.id}`, 5, 15 * MINUTO]);
    if (blocked) return { error: blocked };
    if (!(await checkCredentials(account.email, field(formData, "senha")))) return { fields: { senha: "Senha incorreta." } };
    await startSession(account.id);
  }
  if (!confirmEmail(db, token, account.id)) return { error: LINK_INVALIDO };
  redirect("/conta?aviso=email-confirmado");
}

export async function resendConfirmation(): Promise<AccountFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar");
  if (user.emailConfirmado) return { enviado: true };
  if (!emailEnabled()) return { error: "O envio de e-mails está fora do ar. Tente mais tarde." };
  const blocked = limitMessage([`reenviar:${user.id}`, 3, HORA]);
  if (blocked) return { error: blocked };
  sendConfirmation(user);
  return { enviado: true };
}
