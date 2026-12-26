import "server-only";
import { after } from "next/server";
import { db } from "./db";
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
