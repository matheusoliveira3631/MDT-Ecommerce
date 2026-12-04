/**
 * Origem pública (protocolo + host) de uma requisição que chega pelo Nginx.
 *
 * Atrás do proxy, `request.url` aponta para o endereço interno do app
 * (ex.: https://localhost:3000). O Nginx repassa o host e o protocolo
 * originais em `Host`/`X-Forwarded-Host` e `X-Forwarded-Proto`, e é com
 * eles que montamos redirects. Valores estranhos caem para a URL interna.
 */
const HOST_VALIDO = /^[a-z0-9.-]+(:\d{1,5})?$/i;

/** Primeiro valor de um cabeçalho que pode vir como lista ("a, b"). */
function primeiro(valor: string | null): string | undefined {
  const v = valor?.split(",")[0]?.trim();
  return v || undefined;
}

export function publicOrigin(headers: Headers, fallbackUrl: string): string {
  const fallback = new URL(fallbackUrl);

  const hostCandidato = primeiro(headers.get("x-forwarded-host")) ?? primeiro(headers.get("host"));
  const host = hostCandidato && HOST_VALIDO.test(hostCandidato) ? hostCandidato : fallback.host;

  const protoCandidato = primeiro(headers.get("x-forwarded-proto"))?.toLowerCase();
  const proto = protoCandidato === "http" || protoCandidato === "https" ? protoCandidato : fallback.protocol.replace(":", "");

  return `${proto}://${host}`;
}

/** URL absoluta de `path` na origem pública da requisição. */
export function publicUrl(path: string, headers: Headers, fallbackUrl: string): URL {
  return new URL(path, publicOrigin(headers, fallbackUrl));
}
