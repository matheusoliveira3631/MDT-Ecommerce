import { NextResponse, type NextRequest } from "next/server";
import { publicUrl } from "@/lib/public-url";

/**
 * Server Action com corpo de formulário simples (urlencoded). O Next nunca
 * envia isso (usa texto ou multipart); quem manda são robôs.
 */
function isInvalidAction(request: NextRequest) {
  return (
    request.method === "POST" &&
    request.headers.has("next-action") &&
    (request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/x-www-form-urlencoded")
  );
}

/**
 * Ações inválidas recebem um 404 simples. Sem isso, o Next monta a página 404
 * sem o layout raiz, os componentes ficam sem os providers (favoritos, sacola)
 * e a resposta vira um erro 500.
 *
 * Primeira barreira do /admin: sem cookie de sessão, vai direto para o login.
 * A checagem de verdade (sessão válida e papel admin) fica no layout do admin
 * e em cada ação que grava, porque o middleware não acessa o banco.
 *
 * O redirect usa o host e o protocolo públicos (cabeçalhos do Nginx), não
 * `request.url`, que atrás do proxy vira https://localhost:3000.
 */
export function middleware(request: NextRequest) {
  if (isInvalidAction(request)) {
    return new NextResponse("Server action not found.", { status: 404 });
  }
  // As outras rotas só chegam aqui pelo filtro de ações do matcher
  if (!/^\/admin(\/|$)/.test(request.nextUrl.pathname)) return NextResponse.next();

  if (!request.cookies.has("mt_sessao")) {
    const url = publicUrl("/entrar", request.headers, request.url);
    url.searchParams.set("voltar", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", { source: "/:path*", has: [{ type: "header", key: "next-action" }] }],
};
