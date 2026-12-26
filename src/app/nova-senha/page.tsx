import type { Metadata } from "next";
import Link from "next/link";
import { AuthPage } from "@/components/auth/AuthPage";
import { NewPasswordForm } from "@/components/auth/PasswordForms";
import { buttonClasses } from "@/components/ui/Button";
import { accountOfToken } from "@/server/accounts";
import { db } from "@/server/db";
import { MIN_PASSWORD_LENGTH } from "@/server/password";

export const metadata: Metadata = {
  title: "Criar nova senha",
  robots: { index: false },
  // O token da URL troca a senha: não repassar como referer
  referrer: "no-referrer",
};

interface PageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

export default async function NewPasswordPage({ searchParams }: PageProps) {
  const { token } = await searchParams;
  const account = typeof token === "string" ? accountOfToken(db, token, "nova_senha") : null;

  if (!account) {
    return (
      <AuthPage titulo="Link vencido" descricao="Este link venceu ou já foi usado.">
        <Link href="/esqueci-a-senha" className={buttonClasses({ size: "lg", fullWidth: true })}>
          Pedir um novo link
        </Link>
      </AuthPage>
    );
  }
  return (
    <AuthPage titulo="Criar nova senha" descricao={`Para a conta ${account.email}.`}>
      <NewPasswordForm token={token as string} email={account.email} minSenha={MIN_PASSWORD_LENGTH} />
    </AuthPage>
  );
}
