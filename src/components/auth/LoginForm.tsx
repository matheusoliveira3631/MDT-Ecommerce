"use client";

import Link from "next/link";
import { useActionState } from "react";
import { login, type LoginState } from "@/app/entrar/actions";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { withReturn } from "@/lib/redirect";
import { FormError } from "./FormError";

export function LoginForm({ voltar }: { voltar?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});

  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="voltar" value={voltar ?? ""} />
      <TextField label="E-mail" name="email" type="email" autoComplete="email" required defaultValue={state.email} />
      <TextField label="Senha" name="senha" type="password" autoComplete="current-password" required />
      <FormError>{state.error}</FormError>
      <Button type="submit" size="lg" fullWidth loading={pending}>
        Entrar
      </Button>
      <p className="m-0 flex flex-wrap justify-between gap-x-4 gap-y-2 text-body">
        <Link href="/esqueci-a-senha">Esqueci a senha</Link>
        <Link href={withReturn("/criar-conta", voltar)}>Criar conta</Link>
      </p>
    </form>
  );
}
