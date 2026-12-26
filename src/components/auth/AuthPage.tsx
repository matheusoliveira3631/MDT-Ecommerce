import type { ReactNode } from "react";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { helpLinks, store } from "@/data/mock";
import { listarCategorias } from "@/server/catalog";

/** Moldura das telas de acesso (entrar, criar conta, recuperar a senha, confirmar o e-mail). */
export async function AuthPage({ titulo, descricao, children }: { titulo: string; descricao: string; children: ReactNode }) {
  const categories = await listarCategorias();
  return (
    <>
      <Header categories={categories} />
      <main className="bg-rose-50">
        <div className="container-page flex justify-center py-section-sm md:py-section">
          <section aria-labelledby="acesso-title" className="flex w-full max-w-md flex-col gap-6 rounded-lg bg-white p-6 md:p-8">
            <div className="flex flex-col gap-1">
              <h1 id="acesso-title" className="m-0 text-h2-sm">
                {titulo}
              </h1>
              <p className="m-0 text-body text-ink-muted">{descricao}</p>
            </div>
            {children}
          </section>
        </div>
      </main>
      <Footer store={store} categories={categories} helpLinks={helpLinks} />
    </>
  );
}
