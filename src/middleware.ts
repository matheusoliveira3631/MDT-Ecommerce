import { NextResponse, type NextRequest } from "next/server";
import { publicUrl } from "@/lib/public-url";

/**
 * Primeira barreira do /admin: sem cookie de sessão, vai direto para o login.
 * A checagem de verdade (sessão válida e papel admin) fica no layout do admin
 * e em cada ação que grava, porque o middleware não acessa o banco.
 *
 * O redirect usa o host e o protocolo públicos (cabeçalhos do Nginx), não
 * `request.url`, que atrás do proxy vira https://localhost:3000.
 */
export function middleware(request: NextRequest) {
  if (!request.cookies.has("mt_sessao")) {
    const url = publicUrl("/entrar", request.headers, request.url);
    url.searchParams.set("voltar", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
