import { expect, test } from "@playwright/test";
import { NextRequest } from "next/server";
import { middleware } from "../../src/middleware";
import { publicOrigin } from "../../src/lib/public-url";

const INTERNO = "https://localhost:3000/admin/pedidos";

function headers(h: Record<string, string>) {
  return new Headers(h);
}

test("origem pública vem do Host e do X-Forwarded-Proto do Nginx", () => {
  expect(publicOrigin(headers({ host: "www.mimosdathaty.com.br", "x-forwarded-proto": "https" }), INTERNO)).toBe(
    "https://www.mimosdathaty.com.br",
  );
});

test("X-Forwarded-Host tem prioridade sobre Host e listas usam o primeiro valor", () => {
  const h = headers({
    host: "127.0.0.1:3000",
    "x-forwarded-host": "www.mimosdathaty.com.br, proxy.interno",
    "x-forwarded-proto": "https, http",
  });
  expect(publicOrigin(h, INTERNO)).toBe("https://www.mimosdathaty.com.br");
});

test("sem cabeçalhos ou com valores inválidos, cai para a URL da requisição", () => {
  expect(publicOrigin(headers({}), "http://localhost:3200/admin")).toBe("http://localhost:3200");
  expect(publicOrigin(headers({ host: "evil.com/caminho", "x-forwarded-proto": "javascript" }), INTERNO)).toBe(
    "https://localhost:3000",
  );
});

test("middleware manda para /entrar no domínio público, não no localhost", () => {
  const request = new NextRequest(INTERNO, {
    headers: { host: "www.mimosdathaty.com.br", "x-forwarded-proto": "https" },
  });
  const response = middleware(request);
  expect(response.status).toBe(307);
  const destino = new URL(response.headers.get("location")!);
  expect(destino.origin).toBe("https://www.mimosdathaty.com.br");
  expect(destino.pathname).toBe("/entrar");
  expect(destino.searchParams.get("voltar")).toBe("/admin/pedidos");
});

test("middleware deixa passar quem tem o cookie de sessão", () => {
  const request = new NextRequest(INTERNO, { headers: { cookie: "mt_sessao=abc" } });
  const response = middleware(request);
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("x-middleware-next")).toBe("1");
});

test("middleware só exige sessão no /admin", () => {
  const request = new NextRequest("https://localhost:3000/sacola", { method: "POST", headers: { "next-action": "abc" } });
  const response = middleware(request);
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("x-middleware-next")).toBe("1");
});
