import "./env";
import { createSender, smtpConfig } from "../src/server/mailer";

/*
 * Confere o SMTP: npm run email:testar -- voce@email.com
 * Usa as variáveis SMTP_* do .env e envia uma mensagem curta, sem novas tentativas.
 */

async function main() {
  const to = process.argv[2];
  if (!to?.includes("@")) {
    console.error("Uso: npm run email:testar -- voce@email.com");
    process.exit(1);
  }
  const config = smtpConfig();
  if (!config) {
    console.error("Preencha SMTP_HOST, SMTP_USER e SMTP_PASS no .env.production (ou .env.local).");
    process.exit(1);
  }
  console.log(`Enviando por ${config.host}:${config.port} como ${config.from}...`);
  try {
    const text = "Se você recebeu esta mensagem, a loja já consegue enviar e-mails.";
    await createSender(config, [])({ to, subject: "Teste de e-mail da loja", text, html: `<p>${text}</p>` });
    console.log(`Enviado para ${to}. Se não aparecer, veja a caixa de spam.`);
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    console.error(`Não foi enviado: ${message}`);
    if (code === "EAUTH") console.error("Usuário ou senha recusados. No Gmail, use uma senha de app, não a senha da conta.");
    process.exit(1);
  }
}

void main();
