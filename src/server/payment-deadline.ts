import type { PaymentMethod } from "@/lib/checkout";

/*
 * Prazo para pagar e a folga antes de cancelar. O prazo é o que a cliente vê
 * no gateway; a folga cobre a demora da confirmação de quem pagou no fim.
 */

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;
/** Brasília: UTC-3 o ano todo (sem horário de verão desde 2019). */
const FUSO = -3 * HORA;

const BOLETO_DIAS = 3;
const BOLETO_FOLGA_DIAS_UTEIS = 3;

/** 23:59:59.999 em Brasília, `dias` depois do dia de `data`. */
function fimDoDia(data: Date, dias = 0): Date {
  const dia = Math.floor((data.getTime() + FUSO) / DIA);
  return new Date((dia + dias + 1) * DIA - FUSO - 1);
}

/** Pix e cartão: 24 horas. Boleto: até o fim do terceiro dia. */
export function paymentDeadline(metodo: PaymentMethod, criadoEm: Date): Date {
  return metodo === "boleto" ? fimDoDia(criadoEm, BOLETO_DIAS) : new Date(criadoEm.getTime() + 24 * HORA);
}

/** A partir de quando o pedido não pago pode ser cancelado. O boleto pago no último dia só compensa nos dias úteis seguintes. */
export function cancelableFrom(metodo: PaymentMethod, expiraEm: Date): Date {
  if (metodo !== "boleto") return new Date(expiraEm.getTime() + HORA);
  let data = fimDoDia(expiraEm);
  for (let uteis = 0; uteis < BOLETO_FOLGA_DIAS_UTEIS; ) {
    data = new Date(data.getTime() + DIA);
    const diaDaSemana = new Date(data.getTime() + FUSO).getUTCDay();
    if (diaDaSemana !== 0 && diaDaSemana !== 6) uteis++;
  }
  return data;
}
