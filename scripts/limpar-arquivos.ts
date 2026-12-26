/**
 * Arquivos do armazenamento que nada na loja usa mais (S3 ou, sem S3_BUCKET, a pasta local):
 *   npm run s3:limpar                (só lista; não apaga nada)
 *   npm run s3:limpar -- --apagar    (apaga, sem volta)
 * No EC2, o papel da instância precisa da regra "ListarBackupsEArquivos" de deploy/iam-policy.json.
 */
import "./env";
import fs from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, paginateListObjectsV2, S3Client } from "@aws-sdk/client-s3";
import { findOrphans, PASTAS, usedKeys, type StoredFile } from "../src/server/orphan-files";
import { openDatabase } from "./banco";

interface Storage {
  nome: string;
  list: (pasta: string) => Promise<StoredFile[]>;
  remove: (chave: string) => Promise<unknown>;
}

function s3Storage(bucket: string): Storage {
  const s3 = new S3Client({ region: process.env.S3_REGION ?? "us-east-1" });
  return {
    nome: `bucket ${bucket}`,
    async list(pasta) {
      const files: StoredFile[] = [];
      for await (const page of paginateListObjectsV2({ client: s3 }, { Bucket: bucket, Prefix: pasta })) {
        for (const o of page.Contents ?? []) {
          // Sem data não dá para saber a idade: fica de fora
          if (o.Key && o.LastModified) files.push({ chave: o.Key, modificadoEm: o.LastModified, bytes: o.Size ?? 0 });
        }
      }
      return files;
    },
    remove: (chave) => s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: chave })),
  };
}

function localStorage(dir: string): Storage {
  return {
    nome: `pasta ${dir}`,
    async list(pasta) {
      const nomes = await fs.readdir(path.join(dir, pasta)).catch(() => []);
      return Promise.all(
        nomes.map(async (nome) => {
          const { mtime, size } = await fs.stat(path.join(dir, pasta, nome));
          return { chave: `${pasta}${nome}`, modificadoEm: mtime, bytes: size };
        }),
      );
    },
    remove: (chave) => fs.rm(path.join(dir, chave)),
  };
}

const mb = (files: StoredFile[]) => `${(files.reduce((t, f) => t + f.bytes, 0) / 1024 / 1024).toFixed(1)} MB`;

async function main() {
  const apagar = process.argv.includes("--apagar");
  const db = openDatabase();
  const bucket = process.env.S3_BUCKET;
  const storage = bucket ? s3Storage(bucket) : localStorage(path.resolve(process.env.UPLOADS_DIR ?? "./data/uploads"));

  let files: StoredFile[];
  try {
    files = (await Promise.all(PASTAS.map(storage.list))).flat();
  } catch (error) {
    console.error(`Não foi possível listar o ${storage.nome}: ${error instanceof Error ? error.message : error}`);
    if (error instanceof Error && error.name === "AccessDenied") {
      console.error('Atualize a política do papel IAM da instância com a regra "ListarBackupsEArquivos" de deploy/iam-policy.json.');
    }
    process.exit(1);
  }

  // Lido depois da listagem: o que foi salvo nesse meio-tempo conta como usado
  const used = usedKeys(db);
  const orphans = findOrphans(files, used);
  console.log(`${storage.nome}: ${files.length} arquivos (${mb(files)}), ${orphans.length} sem uso (${mb(orphans)}).`);
  for (const f of orphans) console.log(`  ${f.modificadoEm.toISOString().slice(0, 10)}  ${f.chave}`);
  if (orphans.length === 0) return;
  if (!apagar) {
    console.log("Nada foi apagado. Para apagar: npm run s3:limpar -- --apagar");
    return;
  }
  // Banco que não cita nenhum arquivo parece o banco errado, não uma loja sem fotos
  if (used.size === 0) {
    console.error("O banco não cita nenhuma foto. Confira DATABASE_PATH: nada foi apagado.");
    process.exit(1);
  }
  let apagados = 0;
  for (const f of orphans) {
    try {
      await storage.remove(f.chave);
      apagados++;
    } catch (error) {
      console.error(`Não apagou ${f.chave}: ${error instanceof Error ? error.message : error}`);
      process.exitCode = 1;
    }
  }
  console.log(`${apagados} arquivos apagados.`);
}

void main();
