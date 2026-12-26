"use client";

import { useActionState } from "react";
import { resendConfirmation, type AccountFormState } from "@/app/conta/actions";
import { Button } from "@/components/ui/Button";
import { FormError } from "./FormError";

/** Aviso na conta enquanto o e-mail não foi confirmado. */
export function ConfirmEmailNotice({ email }: { email: string }) {
  const [state, action, pending] = useActionState<AccountFormState>(resendConfirmation, {});

  return (
    <section aria-labelledby="confirmar-title" className="flex flex-col gap-3 rounded-lg bg-rose-50 p-6">
      <h2 id="confirmar-title" className="m-0 text-[19px] font-bold">
        Confirme o seu e-mail
      </h2>
      <p className="m-0 text-body text-ink-muted">
        Abra o link que mandamos para {email}. Depois disso, os pedidos que você fez sem entrar, com este e-mail, também aparecem aqui. Não achou? Peça outro.
      </p>
      {state.enviado ? (
        <p role="status" className="m-0 text-body font-bold">
          Link enviado. Confira também o spam.
        </p>
      ) : (
        <form action={action} className="flex flex-col items-start gap-3">
          <FormError>{state.error}</FormError>
          <Button type="submit" variant="secondary" loading={pending}>
            Enviar outro link
          </Button>
        </form>
      )}
    </section>
  );
}
