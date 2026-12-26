/**
 * Cancela os pedidos que passaram do prazo sem pagamento e devolve o estoque:
 *   npm run pedidos:expirar                 (deploy/mimos-expirar-pedidos.timer, de hora em hora)
 *   npm run pedidos:expirar -- --simular    (só mostra quais seriam cancelados)
 */
import "./env";
import { expireOrders } from "../src/server/expire-orders";
import { createSender, smtpConfig } from "../src/server/mailer";
import { sendOrderEmail, type NotifyOrder } from "../src/server/order-emails";
import { closeCharge } from "../src/server/payments";
import { openDatabase } from "./banco";

async function main() {
  const simular = process.argv.includes("--simular");
  const db = openDatabase();
  const smtp = smtpConfig();
  const send = smtp && createSender(smtp);
  const emails: Promise<unknown>[] = [];
  const notify: NotifyOrder = (evento, pedidoId) => {
    if (send) emails.push(sendOrderEmail(db, evento, pedidoId, send));
  };

  const result = await expireOrders(db, { closeCharge, notify, simular });
  await Promise.all(emails);

  if (simular) {
    console.log(`Seriam cancelados: ${result.vencidos.join(", ") || "nenhum"}`);
    return;
  }
  console.log(`Vencidos: ${result.vencidos.length}. Cancelados: ${result.cancelados.join(", ") || "nenhum"}.`);
  if (result.pagos.length) console.log(`Já estavam pagos no gateway, confirmados agora: ${result.pagos.join(", ")}.`);
  if (result.falhas.length) {
    console.error(`Não deu para expirar, fica para a próxima rodada: ${result.falhas.join(", ")}.`);
    process.exitCode = 1;
  }
}

void main();
