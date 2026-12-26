"use client";

import { useActionState } from "react";
import { confirmEmailAction, requestPasswordReset, setNewPassword, type AccountFormState } from "@/app/conta/actions";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { FormError } from "./FormError";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(requestPasswordReset, {});

  if (state.enviado) {
    return (
      <p role="status" className="m-0 text-body">
        Se {state.email} tiver uma conta, o link chega em alguns minutos. Confira também o spam.
      </p>
    );
  }
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <TextField label="E-mail" name="email" type="email" autoComplete="email" required defaultValue={state.email} error={state.fields?.email} />
      <FormError>{state.error}</FormError>
      <Button type="submit" size="lg" fullWidth loading={pending}>
        Enviar o link
      </Button>
    </form>
  );
}

export function NewPasswordForm({ token, email, minSenha }: { token: string; email: string; minSenha: number }) {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(setNewPassword, {});

  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      {/* Para o gerenciador de senhas saber de qual conta é */}
      <input type="hidden" name="username" autoComplete="username" value={email} />
      <TextField
        label="Nova senha"
        name="senha"
        type="password"
        autoComplete="new-password"
        required
        hint={`Pelo menos ${minSenha} caracteres.`}
        error={state.fields?.senha}
      />
      <FormError>{state.error}</FormError>
      <Button type="submit" size="lg" fullWidth loading={pending}>
        Salvar nova senha
      </Button>
    </form>
  );
}

export function ConfirmEmailForm({ token, pedirSenha }: { token: string; pedirSenha: boolean }) {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(confirmEmailAction, {});

  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      {pedirSenha && (
        <TextField
          label="Senha"
          name="senha"
          type="password"
          autoComplete="current-password"
          required
          hint="A senha que você criou no cadastro."
          error={state.fields?.senha}
        />
      )}
      <FormError>{state.error}</FormError>
      <Button type="submit" size="lg" fullWidth loading={pending}>
        Confirmar meu e-mail
      </Button>
    </form>
  );
}
