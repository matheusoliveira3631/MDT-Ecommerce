import { createTransport } from "nodemailer";
import { store } from "@/data/mock";

/*
 * Envio de e-mail por SMTP. Começa com o Gmail da loja e uma senha de app;
 * trocar de provedor é só trocar as variáveis SMTP_*. Sem elas, a loja
 * funciona normalmente e nenhum e-mail sai.
 */

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export type SendEmail = (message: EmailMessage) => Promise<void>;

/** Configuração do ambiente, ou `null` se faltar servidor, usuário ou senha. */
export function smtpConfig(env: Record<string, string | undefined> = process.env): SmtpConfig | null {
  const host = env.SMTP_HOST?.trim();
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASS?.trim();
  if (!host || !user || !pass) return null;
  return {
    host,
    port: Number(env.SMTP_PORT?.trim() || 465),
    user,
    pass,
    from: env.SMTP_FROM?.trim() || `${store.nome} <${user}>`,
  };
}

/** Espera antes de cada nova tentativa, quando a falha pode ser passageira. */
const RETRY_DELAYS_MS = [5_000, 30_000];

/** Senha errada ou endereço recusado (5xx) não melhora tentando de novo; rede e 4xx, sim. */
function isPermanent(error: unknown): boolean {
  const { code, responseCode } = error as { code?: string; responseCode?: number };
  if (responseCode) return responseCode >= 500;
  return code === "EENVELOPE" || code === "EAUTH";
}

/** Envia pelo SMTP configurado, com novas tentativas. Lança o último erro se não conseguir. */
export function createSender(config: SmtpConfig, retryDelaysMs: readonly number[] = RETRY_DELAYS_MS): SendEmail {
  const local = config.host === "localhost" || config.host === "127.0.0.1";
  const transport = createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    // Fora da 465, a senha só vai depois do STARTTLS (menos no servidor local dos testes)
    requireTLS: config.port !== 465 && !local,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  return async (message) => {
    for (let attempt = 0; ; attempt++) {
      try {
        await transport.sendMail({ ...message, from: config.from, replyTo: store.email });
        return;
      } catch (error) {
        if (isPermanent(error) || attempt >= retryDelaysMs.length) throw error;
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
      }
    }
  };
}
