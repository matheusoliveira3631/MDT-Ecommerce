import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPage } from "@/components/auth/AuthPage";
import { LoginForm } from "@/components/auth/LoginForm";
import { store } from "@/data/mock";
import { getCurrentUser } from "@/server/auth";

export const metadata: Metadata = {
  title: "Entrar",
  robots: { index: false },
};

interface PageProps {
  searchParams: Promise<{ voltar?: string }>;
}

export default async function LoginPage({ searchParams }: PageProps) {
  const { voltar } = await searchParams;
  if (await getCurrentUser()) redirect("/conta");

  return (
    <AuthPage titulo="Entrar" descricao={`Acesse sua conta na ${store.nome}.`}>
      <LoginForm voltar={voltar} />
    </AuthPage>
  );
}
