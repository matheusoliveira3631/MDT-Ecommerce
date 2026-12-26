import type { Metadata } from "next";
import Link from "next/link";
import { AuthPage } from "@/components/auth/AuthPage";
import { ConfirmEmailForm } from "@/components/auth/PasswordForms";
import { buttonClasses } from "@/components/ui/Button";
import { accountOfToken } from "@/server/accounts";
import { getCurrentUser } from "@/server/auth";
import { db } from "@/server/db";

export const metadata: Metadata = {
  title: "Confirmar e-mail",
  robots: { index: false },
  referrer: "no-referrer",
};

interface PageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

export default async function ConfirmEmailPage({ searchParams }: PageProps) {
  const { token } = await searchParams;
  const account = typeof token === "string" ? accountOfToken(db, token, "confirmar_email") : null;

  if (!account) {
    return (
      <AuthPage titulo="Link vencido" descricao="Este link venceu ou já foi usado. Você pode pedir outro na sua conta.">
        <Link href="/conta" className={buttonClasses({ size: "lg", fullWidth: true })}>
          Ir para a minha conta
        </Link>
      </AuthPage>
    );
  }
  const logada = (await getCurrentUser())?.id === account.id;
  return (
    <AuthPage titulo="Confirmar e-mail" descricao={`Confirme que ${account.email} é seu.`}>
      <ConfirmEmailForm token={token as string} pedirSenha={!logada} />
      {!logada && (
        <p className="m-0 text-body text-ink-muted">
          Não lembra a senha ou não criou esta conta? <Link className="underline" href="/esqueci-a-senha">Crie uma nova senha</Link>: isso também confirma o e-mail.
        </p>
      )}
    </AuthPage>
  );
}
