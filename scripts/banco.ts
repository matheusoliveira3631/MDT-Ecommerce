import fs from "node:fs";
import { createDatabase } from "../src/server/db/connect";

/** Abre o banco da loja. Não cria um novo: num caminho errado, um banco vazio faria tudo parecer sem uso. */
export function openDatabase() {
  const file = process.env.DATABASE_PATH ?? "./data/loja.db";
  if (!fs.existsSync(file)) {
    console.error(`Banco não encontrado em ${file}. Confira DATABASE_PATH e rode na pasta da loja.`);
    process.exit(1);
  }
  return createDatabase(file);
}
