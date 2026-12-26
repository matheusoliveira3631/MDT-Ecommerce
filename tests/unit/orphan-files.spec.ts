import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import { createDatabase, type Database } from "../../src/server/db/connect";
import { categorias, configuracoes, pedidoItens, pedidos, produtoFotos } from "../../src/server/db/schema";
import { seedCatalog } from "../../src/server/db/seed";
import { findOrphans, usedKeys } from "../../src/server/orphan-files";

const DIA = 24 * 60 * 60 * 1000;
const chave = (pasta: string) => `${pasta}/${crypto.randomUUID()}.jpg`;
const arquivo = (c: string, dias: number) => ({ chave: c, bytes: 1000, modificadoEm: new Date(Date.now() - dias * DIA) });

/** Um arquivo em uso de cada tipo. */
function emUso(db: Database) {
  const usados = { produto: chave("produtos"), categoria: chave("categorias"), hero: chave("loja"), colecao: chave("loja"), referencia: chave("referencias") };
  const categoria = db.select().from(categorias).limit(1).get()!;
  db.update(categorias).set({ fotoChave: usados.categoria }).where(eq(categorias.id, categoria.id)).run();
  db.insert(produtoFotos).values({ produtoId: 1, chave: usados.produto }).run();
  db.insert(configuracoes)
    .values([
      { chave: "inicio", valor: { heroFotoChave: usados.hero, heroFotoAlt: "" } },
      { chave: "colecoes", valor: [{ titulo: "Natal", fotoChave: usados.colecao }] },
    ])
    .run();
  const pedidoId = db
    .insert(pedidos)
    .values({
      numero: "MT00001",
      tokenAcesso: "t",
      chaveIdempotencia: "c",
      // Cancelado também conta: o painel ainda mostra a imagem
      status: "cancelado",
      clienteNome: "Maria",
      clienteEmail: "maria@email.com",
      clienteCpf: "52998224725",
      clienteWhatsapp: "35999998888",
      endereco: { cep: "37200-000", rua: "A", numero: "1", bairro: "B", cidade: "Lavras", uf: "MG" },
      freteServico: "PAC",
      fretePrazo: "8 dias",
      freteCentavos: 0,
      subtotalCentavos: 100,
      totalCentavos: 100,
      pagamentoMetodo: "pix",
    })
    .returning({ id: pedidos.id })
    .get().id;
  db.insert(pedidoItens)
    .values({
      pedidoId,
      produtoSlug: "x",
      produtoNome: "X",
      precoUnitarioCentavos: 100,
      quantidade: 1,
      personalizacao: { tema: "Safari", nome: "Helena", cor: "Lilás", referenciaChave: usados.referencia },
    })
    .run();
  return Object.values(usados);
}

test("arquivo citado em qualquer lugar da loja nunca é órfão", () => {
  const db = createDatabase(":memory:");
  seedCatalog(db);
  const usados = emUso(db);
  const used = usedKeys(db);
  for (const c of usados) expect(used.has(c), c).toBe(true);
  expect(findOrphans(usados.map((c) => arquivo(c, 400)), used)).toEqual([]);
});

test("espera 7 dias nas fotos e 30 nas referências", () => {
  const novas = [arquivo(chave("produtos"), 6), arquivo(chave("referencias"), 29)];
  const velhas = [arquivo(chave("produtos"), 8), arquivo(chave("categorias"), 8), arquivo(chave("loja"), 8), arquivo(chave("referencias"), 31)];
  expect(findOrphans([...novas, ...velhas], new Set())).toEqual(velhas);
});

test("nada fora das chaves da loja entra na lista", () => {
  const outros = ["backups/loja.db/0000/a.ltx", "produtos/", "produtos/logo.png", `outros/${crypto.randomUUID()}.jpg`];
  expect(findOrphans(outros.map((c) => arquivo(c, 400)), new Set())).toEqual([]);
});

test.describe("script", () => {
  let dir: string;
  const run = (...args: string[]) => {
    try {
      return execFileSync("npx", ["tsx", "scripts/limpar-arquivos.ts", ...args], {
        encoding: "utf8",
        stdio: "pipe",
        env: { ...process.env, S3_BUCKET: "", DATABASE_PATH: path.join(dir, "loja.db"), UPLOADS_DIR: path.join(dir, "uploads") },
      });
    } catch (error) {
      return `ERRO ${(error as { stderr: string }).stderr}`;
    }
  };
  const grava = (c: string, dias: number) => {
    const file = path.join(dir, "uploads", c);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "x");
    const data = new Date(Date.now() - dias * DIA);
    fs.utimesSync(file, data, data);
    return () => fs.existsSync(file);
  };

  test.beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "limpeza-"));
  });
  test.afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test("sem --apagar só lista; com --apagar, só os sem uso saem", () => {
    const db = createDatabase(path.join(dir, "loja.db"));
    seedCatalog(db);
    const usados = emUso(db).map((c) => grava(c, 400));
    const orfa = chave("produtos");
    const existe = grava(orfa, 10);

    const lista = run();
    expect(lista).toContain("1 sem uso");
    expect(lista).toContain(orfa);
    expect(lista).toContain("Nada foi apagado");
    expect(existe()).toBe(true);

    expect(run("--apagar")).toContain("1 arquivos apagados");
    expect(existe()).toBe(false);
    expect(usados.every((f) => f())).toBe(true);
  });

  test("banco errado não apaga nada", () => {
    const existe = grava(chave("produtos"), 10);
    expect(run("--apagar")).toContain("Banco não encontrado");
    expect(fs.existsSync(path.join(dir, "loja.db"))).toBe(false);

    seedCatalog(createDatabase(path.join(dir, "loja.db")));
    expect(run("--apagar")).toContain("não cita nenhuma foto");
    expect(existe()).toBe(true);
  });
});
