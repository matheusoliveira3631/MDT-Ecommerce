import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3200);
const baseURL = `http://localhost:${PORT}`;
export const TEST_DATA = "./data/test";
/** Servidor SMTP de mentira (tests/smtp-de-teste.ts): nenhum e-mail sai de verdade. */
const SMTP_PORT = PORT + 25;
export const TEST_EMAILS = `${TEST_DATA}/emails`;
/** Asaas de mentira (tests/asaas-de-teste.ts): nenhuma cobrança sai de verdade. */
const ASAAS_PORT = PORT + 26;
export const TEST_ASAAS_URL = `http://127.0.0.1:${ASAAS_PORT}`;
export const TEST_WEBHOOK_TOKEN = "token-do-webhook-de-teste-com-32-caracteres";
/** Usuários criados no banco de testes antes de subir o servidor. */
export const TEST_USERS = {
  admin: { email: "admin@teste.com", senha: "senha-do-admin-123" },
  cliente: { email: "cliente@teste.com", senha: "senha-da-cliente-123" },
};

/**
 * Testes unitários (sem navegador) e ponta a ponta no build de produção.
 * `npm test` gera o build e sobe o servidor; com um servidor já rodando na
 * porta, ele é reaproveitado fora do CI.
 */
export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    locale: "pt-BR",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "unit", testDir: "tests/unit" },
    {
      name: "desktop",
      testDir: "tests/e2e",
      testIgnore: /mobile\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      testDir: "tests/e2e",
      testMatch: /mobile\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, isMobile: false, hasTouch: true },
    },
  ],
  webServer: [
    {
      // Banco e uploads só dos testes, recriados a cada execução a partir do catálogo inicial
      command: [
        `rm -rf ${TEST_DATA}`,
        "npm run db:seed -- --precos-de-teste",
        `ADMIN_SENHA=${TEST_USERS.admin.senha} npm run admin:criar -- ${TEST_USERS.admin.email} "Admin Teste"`,
        `ADMIN_SENHA=${TEST_USERS.cliente.senha} npm run admin:criar -- --cliente ${TEST_USERS.cliente.email} "Cliente Teste"`,
        "npm run build",
        `npm run start -- --port ${PORT}`,
      ].join(" && "),
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: {
        DATABASE_PATH: `${TEST_DATA}/loja.db`,
        UPLOADS_DIR: `${TEST_DATA}/uploads`,
        // Sem S3 nos testes: as fotos vão para a pasta local
        S3_BUCKET: "",
        // Integrações simuladas com valores, para o pedido poder ser fechado
        FRETE_SIMULADO: "PAC:2590:8,SEDEX:4590:3",
        ASAAS_API_KEY: "aact_hmlg_teste",
        ASAAS_AMBIENTE: "sandbox",
        ASAAS_API_URL: TEST_ASAAS_URL,
        ASAAS_WEBHOOK_TOKEN: TEST_WEBHOOK_TOKEN,
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(SMTP_PORT),
        SMTP_USER: "loja@teste.com",
        SMTP_PASS: "senha-de-teste",
        SMTP_FROM: "Mimos da Tati <loja@teste.com>",
      },
    },
    {
      command: `npx tsx tests/smtp-de-teste.ts ${SMTP_PORT} ${TEST_EMAILS}`,
      port: SMTP_PORT,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: `npx tsx tests/asaas-de-teste.ts ${ASAAS_PORT}`,
      url: TEST_ASAAS_URL,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
