/**
 * Confere a integração com o Asaas, com as mesmas variáveis da loja:
 *   npm run asaas:testar
 * Rode no mesmo lugar onde a loja roda (no EC2: dentro de /srv/mimos).
 * Só lê: não cria cliente nem cobrança.
 */
import "./env";
import { z } from "zod";
import { asaasConfig, asaasRequest } from "../src/server/asaas";

const EVENTOS = ["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_REFUNDED"];

let falhas = 0;
const ok = (msg: string) => console.log(`  ✓ ${msg}`);
function falta(msg: string, dica: string) {
  falhas++;
  console.log(`  ✗ ${msg}\n    → ${dica}`);
}
const mensagem = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function main() {
  console.log("Asaas da loja\n");
  let config;
  try {
    config = asaasConfig();
  } catch (error) {
    return falta(mensagem(error), "No .env.production, a chave começa com aact_hmlg_ (sandbox) ou aact_prod_ (produção), sem $.");
  }
  if (!config) return falta("ASAAS_API_KEY está vazia.", "Sem ela, a loja combina o pagamento pelo WhatsApp.");
  ok(`ambiente: ${config.ambiente === "producao" ? "PRODUÇÃO (cobra de verdade)" : "sandbox"}`);

  const lista = <T>(item: z.ZodType<T>) => z.object({ data: z.array(item) });
  try {
    await asaasRequest(config, "GET", "/customers?limit=1", lista(z.unknown()));
    ok("chave aceita");
  } catch (error) {
    return falta(mensagem(error), "Gere outra chave em Integrações → Chaves de API, no mesmo ambiente.");
  }

  try {
    const chaves = await asaasRequest(config, "GET", "/pix/addressKeys?status=ACTIVE&limit=1", lista(z.unknown()));
    if (chaves.data.length > 0) ok("chave Pix ativa");
    else falta("Nenhuma chave Pix ativa.", "Cadastre uma no Asaas: sem ela, o QR Code só vale até o fim do dia, não 24 horas.");
  } catch (error) {
    falta(`Não deu para conferir a chave Pix: ${mensagem(error)}`, "Confira no painel do Asaas, em Pix → Minhas chaves.");
  }

  const token = process.env.ASAAS_WEBHOOK_TOKEN?.trim() ?? "";
  if (token.length >= 32) ok("ASAAS_WEBHOOK_TOKEN preenchido");
  else falta("ASAAS_WEBHOOK_TOKEN vazio ou com menos de 32 caracteres.", "Gere com: openssl rand -hex 32");

  const url = `${process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "")}/api/pagamentos/webhook`;
  try {
    const webhooks = await asaasRequest(
      config,
      "GET",
      "/webhooks",
      lista(z.object({ url: z.string(), enabled: z.boolean(), interrupted: z.boolean().nullish(), events: z.array(z.string()).nullish() })),
    );
    const webhook = webhooks.data.find((w) => w.url === url);
    const faltando = EVENTOS.filter((e) => !webhook?.events?.includes(e));
    if (!webhook) falta(`Nenhum webhook para ${url}.`, "Cadastre em Integrações → Webhooks, com o mesmo ASAAS_WEBHOOK_TOKEN.");
    else if (!webhook.enabled) falta("O webhook está desativado.", "Ative em Integrações → Webhooks.");
    else if (webhook.interrupted) falta("A fila do webhook está pausada.", "Reative em Integrações → Webhooks; os avisos guardados chegam em seguida.");
    else if (faltando.length > 0) falta(`Faltam eventos no webhook: ${faltando.join(", ")}.`, "Marque-os em Integrações → Webhooks.");
    else ok("webhook cadastrado, ativo e com os 4 eventos");
  } catch (error) {
    falta(`Não deu para conferir o webhook: ${mensagem(error)}`, "Confira no painel, em Integrações → Webhooks.");
  }
}

main().then(() => {
  console.log(falhas ? "\nFalta resolver o que está com ✗." : "\nTudo certo.");
  process.exitCode = falhas ? 1 : 0;
});
