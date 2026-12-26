import "server-only";

/**
 * Limite simples em memória (um único servidor no EC2). Com mais de uma
 * instância, troque por um contador compartilhado (ex.: no próprio banco).
 */
const hits = new Map<string, { count: number; resetAt: number }>();
/** Acima disto, descarta as janelas vencidas: as chaves levam IP e e-mail, então não podem acumular para sempre. */
const MAX_KEYS = 5000;

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterMs: number } {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    if (hits.size >= MAX_KEYS) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterMs: 0 };
  }
  entry.count += 1;
  return entry.count > limit ? { ok: false, retryAfterMs: entry.resetAt - now } : { ok: true, retryAfterMs: 0 };
}

export function resetRateLimit(key: string) {
  hits.delete(key);
}

/** Aplica vários limites de uma vez; se algum estourou, devolve o aviso para a cliente. */
export function limitMessage(...limits: Array<[key: string, limit: number, windowMs: number]>): string | null {
  const blocked = limits.map((l) => rateLimit(...l)).filter((r) => !r.ok);
  if (blocked.length === 0) return null;
  return `Muitas tentativas. Tente de novo em ${Math.ceil(Math.max(...blocked.map((r) => r.retryAfterMs)) / 60000)} min.`;
}

/** IP de quem chama; o Nginx sempre reescreve este cabeçalho com o endereço real. */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
