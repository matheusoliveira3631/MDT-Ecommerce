"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeRedirect } from "@/lib/redirect";
import { checkCredentials, endSession, startSession } from "@/server/auth";
import { clientIp, limitMessage, resetRateLimit } from "@/server/rate-limit";

export interface LoginState {
  error?: string;
  email?: string;
}

const JANELA = 15 * 60 * 1000;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const senha = String(formData.get("senha") ?? "");
  if (!email || !senha) return { error: "Informe e-mail e senha.", email };

  const ip = clientIp(await headers());
  const key = `login:${ip}:${email}`;
  // A cada 15 minutos: 5 tentativas por IP + e-mail e 50 por IP, para não testarem uma lista de contas
  const blocked = limitMessage([key, 5, JANELA], [`login:${ip}`, 50, JANELA]);
  if (blocked) return { error: blocked, email };

  const user = await checkCredentials(email, senha);
  if (!user) return { error: "E-mail ou senha incorretos.", email };

  resetRateLimit(key);
  await startSession(user.id);
  redirect(safeRedirect(formData.get("voltar")));
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/");
}
