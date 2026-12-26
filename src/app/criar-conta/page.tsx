import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPage } from "@/components/auth/AuthPage";
import { SignUpForm } from "@/components/auth/SignUpForm";
import { getCurrentUser } from "@/server/auth";
import { MIN_PASSWORD_LENGTH } from "@/server/password";

export const metadata: Metadata = {
  title: "Criar conta",
  robots: { index: false },
};

interface PageProps {
  searchParams: Promise<{ voltar?: string }>;
}

export default async function SignUpPage({ searchParams }: PageProps) {
  const { voltar } = await searchParams;
  if (await getCurrentUser()) redirect("/conta");

  return (
    <AuthPage titulo="Criar conta" descricao="Acompanhe os seus pedidos em um lugar só.">
      <SignUpForm voltar={voltar} minSenha={MIN_PASSWORD_LENGTH} />
    </AuthPage>
  );
}
