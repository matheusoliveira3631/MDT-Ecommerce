import "server-only";
import { after } from "next/server";
import { db } from "./db";
import type { EmailContent } from "./email-templates";
import { createSender, smtpConfig, type SendEmail } from "./mailer";
import { sendOrderEmail, type NotifyOrder } from "./order-emails";

/** `undefined`: ainda não lido; `null`: SMTP não configurado. */
let sender: SendEmail | null | undefined;

function getSender(): SendEmail | null {
  if (sender === undefined) {
    const config = smtpConfig();
    sender = config ? createSender(config) : null;
    if (!sender) console.warn("SMTP_HOST, SMTP_USER ou SMTP_PASS sem valor: a loja não envia e-mails.");
  }
  return sender;
}

/** Envia o e-mail do pedido depois da resposta: a cliente não espera o SMTP. */
export const notifyOrder: NotifyOrder = (evento, pedidoId) => {
  const send = getSender();
  if (send) after(() => sendOrderEmail(db, evento, pedidoId, send));
};

/** Sem SMTP, a loja não oferece confirmação de e-mail nem recuperação de senha. */
export const emailEnabled = (): boolean => getSender() !== null;

/** Envia um e-mail da conta (confirmação, nova senha) depois da resposta. Nunca lança erro. */
export function notifyAccount(to: string, content: EmailContent) {
  const send = getSender();
  if (!send) return;
  after(async () => {
    try {
      await send({ to, ...content });
    } catch (error) {
      // Só o código: o erro completo pode trazer o e-mail da cliente
      const { code, responseCode } = error as { code?: string; responseCode?: number };
      console.error(`E-mail "${content.subject}" não enviado (${[code, responseCode].filter(Boolean).join(" ") || "erro"})`);
    }
  });
}
