import { isNotNull } from "drizzle-orm";
import { KEY_PATTERN, REFERENCE_PATTERN } from "@/lib/uploads";
import type { Database } from "./db/connect";
import { categorias, configuracoes, pedidoItens, produtoFotos } from "./db/schema";

/*
 * Arquivos do armazenamento que nada na loja usa mais: fotos enviadas no
 * painel e descartadas antes de salvar, e referências de clientes que não
 * fecharam o pedido. Só decide o que sobrou; quem lista e apaga é
 * scripts/limpar-arquivos.ts.
 */

export const PASTAS = ["produtos/", "categorias/", "loja/", "referencias/"] as const;

export interface StoredFile {
  chave: string;
  modificadoEm: Date;
  bytes: number;
}

const DIA = 24 * 60 * 60 * 1000;
/** Foto recém-enviada pode estar num cadastro ainda não salvo. */
const IDADE_FOTO_DIAS = 7;
/** A sacola fica no navegador da cliente: a referência pode virar pedido semanas depois. */
const IDADE_REFERENCIA_DIAS = 30;

/** Todas as chaves citadas no banco. */
export function usedKeys(db: Database): Set<string> {
  const keys = new Set<string>();
  for (const { chave } of db.select({ chave: produtoFotos.chave }).from(produtoFotos).all()) keys.add(chave);
  for (const { chave } of db.select({ chave: categorias.fotoChave }).from(categorias).where(isNotNull(categorias.fotoChave)).all()) {
    keys.add(chave!);
  }
  for (const { p } of db.select({ p: pedidoItens.personalizacao }).from(pedidoItens).all()) {
    if (p.referenciaChave) keys.add(p.referenciaChave);
  }
  // Ajustes do painel: qualquer chave dentro do JSON, para um ajuste novo com foto já ficar protegido
  const inJson = /(?:produtos|categorias|loja|referencias)\/[0-9a-f-]{36}\.(?:jpg|png|webp)/g;
  for (const { valor } of db.select({ valor: configuracoes.valor }).from(configuracoes).all()) {
    for (const [chave] of JSON.stringify(valor).matchAll(inJson)) keys.add(chave);
  }
  return keys;
}

/** Arquivos sem uso e antigos o bastante. O que não tem o formato das chaves da loja nunca entra. */
export function findOrphans(files: StoredFile[], used: Set<string>, agora = new Date()): StoredFile[] {
  return files.filter((f) => {
    const referencia = REFERENCE_PATTERN.test(f.chave);
    if (!referencia && !KEY_PATTERN.test(f.chave)) return false;
    if (used.has(f.chave)) return false;
    const dias = referencia ? IDADE_REFERENCIA_DIAS : IDADE_FOTO_DIAS;
    return agora.getTime() - f.modificadoEm.getTime() >= dias * DIA;
  });
}
