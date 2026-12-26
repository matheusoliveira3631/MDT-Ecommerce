"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signUp, type AccountFormState } from "@/app/conta/actions";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { withReturn } from "@/lib/redirect";
import { FormError } from "./FormError";

export function SignUpForm({ voltar, minSenha }: { voltar?: string; minSenha: number }) {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(signUp, {});

  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="voltar" value={voltar ?? ""} />
      <TextField label="Nome completo" name="nome" autoComplete="name" required defaultValue={state.nome} error={state.fields?.nome} />
      <TextField label="E-mail" name="email" type="email" autoComplete="email" required defaultValue={state.email} error={state.fields?.email} />
      <TextField
        label="Senha"
        name="senha"
        type="password"
        autoComplete="new-password"
        required
        hint={`Pelo menos ${minSenha} caracteres.`}
        error={state.fields?.senha}
      />
      <FormError>{state.error}</FormError>
      {state.jaExiste && (
        <p role="alert" className="m-0 text-sm font-bold text-error">
          Este e-mail já tem uma conta. <Link className="underline" href={withReturn("/entrar", voltar)}>Entre</Link> ou{" "}
          <Link className="underline" href="/esqueci-a-senha">crie uma nova senha</Link>.
        </p>
      )}
      <Button type="submit" size="lg" fullWidth loading={pending}>
        Criar conta
      </Button>
      <p className="m-0 text-sm text-ink-muted">
        Usamos os seus dados como explica a <Link className="underline" href="/privacidade">Política de privacidade</Link>.
      </p>
      <p className="m-0 text-body">
        Já tem conta? <Link className="underline" href={withReturn("/entrar", voltar)}>Entrar</Link>
      </p>
    </form>
  );
}
