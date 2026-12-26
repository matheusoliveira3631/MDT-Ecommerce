import type { Metadata } from "next";
import Link from "next/link";
import { AuthPage } from "@/components/auth/AuthPage";
import { ForgotPasswordForm } from "@/components/auth/PasswordForms";
import { store } from "@/data/mock";
import { whatsappHref } from "@/lib/whatsapp";
import { emailEnabled } from "@/server/notify";

export const metadata: Metadata = {
  title: "Esqueci a senha",
  robots: { index: false },
};

// Depende do SMTP do servidor, que pode ser ligado depois do build
export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  const enabled = emailEnabled();
  return (
    <AuthPage
      titulo="Esqueci a senha"
      descricao={enabled ? "Enviamos um link para você criar uma nova senha." : "A recuperação por e-mail ainda não está disponível."}
    >
      {enabled ? (
        <ForgotPasswordForm />
      ) : (
        <p className="m-0 text-body">
          Fale com a gente pelo <a className="underline" href={whatsappHref(store.whatsapp.numero)}>WhatsApp {store.whatsapp.exibicao}</a>.
        </p>
      )}
      <p className="m-0 text-body">
        <Link href="/entrar">Voltar para entrar</Link>
      </p>
    </AuthPage>
  );
}
