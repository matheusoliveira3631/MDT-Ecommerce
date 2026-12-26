/** Só caminhos internos: evita redirecionar para outro site depois do login. */
export function safeRedirect(target: unknown, fallback = "/conta"): string {
  if (typeof target !== "string" || !target.startsWith("/")) return fallback;
  try {
    // O navegador ignora tabs e troca "\" por "/": decide pelo endereço já interpretado
    const base = "http://interno.invalid";
    const url = new URL(target, base);
    if (url.origin !== base || url.pathname.startsWith("//")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

/** Link entre as telas de acesso, sem perder para onde a cliente ia. */
export function withReturn(path: string, voltar?: string): string {
  const target = safeRedirect(voltar, "");
  return target ? `${path}?voltar=${encodeURIComponent(target)}` : path;
}
