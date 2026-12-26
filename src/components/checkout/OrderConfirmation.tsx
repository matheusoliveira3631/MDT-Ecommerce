"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { orderStatusAction } from "@/app/checkout/actions";
import { buttonClasses } from "@/components/ui/Button";
import { ChatIcon, CheckIcon, LockIcon } from "@/components/ui/icons";
import { ORDER_STATUS, PAYMENT_LABELS, type OrderView } from "@/lib/checkout";
import { cn, formatDateTime, formatPrice } from "@/lib/format";
import { whatsappHref } from "@/lib/whatsapp";

const reais = (cents: number) => formatPrice(cents / 100);

/** Campo com um código para copiar (Pix copia e cola, linha digitável). */
function CopyField({ id, label, value }: { id: string; label: string; value: string }) {
  const [copyStatus, setCopyStatus] = useState<string>();
  return (
    <div className="flex w-full flex-col gap-2">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          readOnly
          value={value}
          className="h-[46px] min-w-0 flex-1 rounded-pill border border-border-input bg-rose-50 px-4 text-sm text-ink"
        />
        <button
          type="button"
          onClick={async (e) => {
            const input = e.currentTarget.parentElement?.querySelector("input");
            try {
              await navigator.clipboard.writeText(value);
              setCopyStatus("Código copiado");
            } catch {
              // Sem permissão de área de transferência: seleciona o código para copiar à mão
              input?.select();
              setCopyStatus("Código selecionado: use Ctrl+C ou Copiar do seu celular");
            }
          }}
          className={buttonClasses({ variant: "soft", size: "field" })}
        >
          Copiar
        </button>
      </div>
      <span role="status" className="text-sm font-bold text-primary">
        {copyStatus}
      </span>
    </div>
  );
}

/** Bloco do pagamento pendente: os dados (Pix, boleto, página do cartão) vêm do Asaas. */
function PaymentInstructions({ order }: { order: OrderView }) {
  const { metodo, status, instrucoes, expiraEm, vencido } = order.pagamento;
  const total = reais(order.totalCentavos);

  if (order.status === "cancelado") {
    const devolucao =
      status === "aprovado"
        ? " O valor pago é devolvido pela mesma forma de pagamento."
        : status === "estornado"
          ? " O valor pago foi estornado."
          : "";
    return <p className="m-0 text-body font-bold text-error">Este pedido foi cancelado.{devolucao}</p>;
  }
  if (status === "aprovado") return <p className="m-0 text-body">Pagamento confirmado. Obrigada!</p>;
  if (status === "estornado") return <p className="m-0 text-body">O valor pago foi estornado.</p>;

  const { pixCopiaECola, pixQrCode, linhaDigitavel, boletoUrl, faturaUrl } = instrucoes;
  if (!pixCopiaECola && !linhaDigitavel && !boletoUrl && !faturaUrl) {
    return (
      <p className="m-0 text-body">
        Total: {total}. Chame a gente no WhatsApp, no botão no fim desta página, para combinar o pagamento.
      </p>
    );
  }
  // O boleto que vence no fim de semana ainda pode ser pago no próximo dia útil
  if (vencido && metodo !== "boleto") {
    return (
      <p className="m-0 text-body">
        O prazo para pagar este pedido acabou. Se você já pagou, é só aguardar a confirmação. Se não, faça um novo pedido ou
        fale com a gente pelo WhatsApp.
      </p>
    );
  }

  const prazo = expiraEm && <strong>{formatDateTime(new Date(expiraEm))}</strong>;

  if (metodo === "cartao") {
    return (
      <div className="flex flex-col items-start gap-3 text-body">
        <span>
          Pague {total} na página segura do Asaas, que processa os nossos pagamentos{prazo && <> até {prazo}</>}. Os dados do
          cartão não passam pela loja.
        </span>
        <a href={faturaUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses({ size: "lg" })}>
          <LockIcon size={18} strokeWidth={1.8} />
          Pagar com cartão
        </a>
        <span className="text-sm text-ink-muted">A página abre em outra aba. Esta aqui se atualiza quando o pagamento for aprovado.</span>
      </div>
    );
  }

  if (metodo === "boleto") {
    return (
      <div className="flex flex-col items-start gap-3 text-body">
        <span>
          Total: {total}
          {expiraEm && (
            <>
              . Vence em <strong>{new Date(expiraEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}</strong>
            </>
          )}
          . A confirmação pode levar até 1 dia útil depois do pagamento.
        </span>
        {linhaDigitavel && <CopyField id="linha-digitavel" label="Linha digitável" value={linhaDigitavel} />}
        {boletoUrl && (
          <a href={boletoUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: "secondary" })}>
            Abrir o boleto
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-4 sm:flex-row">
      {pixQrCode && (
        // eslint-disable-next-line @next/next/no-img-element -- imagem embutida (base64), sem otimização
        <img
          src={`data:image/png;base64,${pixQrCode}`}
          alt="QR Code do Pix"
          width={192}
          height={192}
          className="size-48 shrink-0 self-center rounded-md border border-border bg-white sm:self-start"
        />
      )}
      <div className="flex w-full min-w-0 flex-1 flex-col gap-2">
        <span className="text-body">
          Pague {total} no app do seu banco: aponte a câmera para o QR Code ou use o código abaixo.
          {prazo && <> O código vale até {prazo}.</>}
        </span>
        <CopyField id="pix-copia-e-cola" label="Pix copia e cola" value={pixCopiaECola ?? ""} />
        <span className="text-sm text-ink-muted">Esta página se atualiza sozinha quando o pagamento cair.</span>
      </div>
    </div>
  );
}

/** Enquanto o Pix ou o cartão está pendente, confere a cada 10 s se o pagamento caiu (só com a aba visível). */
function usePaymentRefresh(order: OrderView, token: string) {
  const router = useRouter();
  const { metodo, status, vencido, instrucoes } = order.pagamento;
  const current = `${order.status}:${status}`;
  const waiting =
    order.status === "aguardando_pagamento" && status === "pendente" && !vencido && Boolean(metodo === "pix" ? instrucoes.pixCopiaECola : instrucoes.faturaUrl);
  const { numero } = order;
  useEffect(() => {
    if (!waiting) return;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      // Rede instável: tenta de novo no próximo ciclo
      const latest = await orderStatusAction(numero, token).catch(() => null);
      if (latest && latest !== current) router.refresh();
    };
    const timer = setInterval(check, 10_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [waiting, numero, token, current, router]);
}

export function OrderConfirmation({ order, token, whatsapp }: { order: OrderView; token: string; whatsapp: string }) {
  usePaymentRefresh(order, token);
  const cancelled = order.status === "cancelado";
  const currentIndex = ORDER_STATUS.findIndex((s) => s.value === order.status);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <section className="flex flex-col items-center gap-3 rounded-lg bg-white px-6 py-10 text-center">
        <span className="flex size-[72px] items-center justify-center rounded-pill bg-rose-100 text-primary">
          <CheckIcon size={34} />
        </span>
        <span className="font-script text-[44px] leading-none text-primary">obrigada!</span>
        <h1 className="m-0 text-h2-sm md:text-h2">Pedido {order.numero} recebido</h1>
        <p className="m-0 max-w-lg text-body-lg text-ink-muted">
          Enviamos a confirmação para {order.cliente.email}. A arte chega no seu WhatsApp {order.cliente.whatsapp} para
          você aprovar antes da produção.
        </p>
      </section>

      <section aria-labelledby="pagamento-title" className="flex flex-col gap-4 rounded-lg bg-white p-6 md:p-7">
        <h2 id="pagamento-title" className="m-0 text-[19px] font-bold">
          Pagamento · {PAYMENT_LABELS[order.pagamento.metodo]}
        </h2>
        {order.pagamento.instrucoes.teste && (
          <p className="m-0 rounded-md bg-rose-50 px-4 py-3 text-sm font-bold">
            Loja em modo de teste: esta cobrança não é de verdade.
          </p>
        )}
        <PaymentInstructions order={order} />
      </section>

      {!cancelled && (
        <section aria-labelledby="proximos-title" className="flex flex-col gap-4 rounded-lg bg-white p-6 md:p-7">
          <h2 id="proximos-title" className="m-0 text-[19px] font-bold">
            Próximos passos
          </h2>
          <ol className="m-0 flex list-none flex-col p-0">
            {ORDER_STATUS.map((status, i) => {
              const done = i < currentIndex;
              const current = i === currentIndex;
              return (
                <li key={status.value} aria-current={current ? "step" : undefined} className="relative flex gap-4 pb-5 last:pb-0">
                  {i < ORDER_STATUS.length - 1 && (
                    <span aria-hidden="true" className="absolute top-8 bottom-0 left-[15px] w-0.5 bg-border" />
                  )}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative flex size-8 shrink-0 items-center justify-center rounded-pill text-sm font-bold",
                      current || done ? "bg-primary text-white" : "border border-border-input bg-white text-ink-muted",
                    )}
                  >
                    {done ? <CheckIcon size={16} /> : i + 1}
                  </span>
                  <span className="flex flex-col pt-1">
                    <strong className={cn("text-body", !current && !done && "text-ink-muted")}>{status.label}</strong>
                    <span className="text-sm text-ink-muted">{status.text}</span>
                    {status.value === "enviado" && order.rastreio && (
                      <span className="text-sm">
                        Código de rastreio: <strong>{order.rastreio}</strong>{" "}
                        <a href="https://rastreamento.correios.com.br/" target="_blank" rel="noopener noreferrer">
                          (acompanhe nos Correios)
                        </a>
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section aria-labelledby="itens-title" className="flex flex-col gap-3 rounded-lg bg-white p-6 md:p-7">
        <h2 id="itens-title" className="m-0 text-[19px] font-bold">
          Itens do pedido
        </h2>
        <ul className="m-0 flex list-none flex-col gap-3 p-0 text-body">
          {order.itens.map((item, i) => (
            <li key={i} className="flex flex-col gap-2">
              <span className="flex justify-between gap-3">
                <span>
                  {item.nome}
                  <span className="text-ink-muted">
                    {" "}
                    · {item.tema} · {item.nomeNaArte} · {item.quantidade} un.
                  </span>
                </span>
                <span className="whitespace-nowrap">{reais(item.precoUnitarioCentavos * item.quantidade)}</span>
              </span>
              {item.referenciaUrl && (
                <a
                  href={item.referenciaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 self-start rounded-sm border border-border p-2 pr-3 text-sm no-underline hover:border-rose-300"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- link temporário e privado, sem otimização */}
                  <img src={item.referenciaUrl} alt="" className="size-14 shrink-0 rounded-sm bg-rose-50 object-cover" />
                  <span className="flex flex-col">
                    <strong className="text-ink">Sua referência</strong>
                    <span className="text-primary underline">Ver imagem{item.referenciaNome ? ` (${item.referenciaNome})` : ""}</span>
                  </span>
                </a>
              )}
            </li>
          ))}
        </ul>
        <dl className="m-0 grid grid-cols-[1fr_auto] gap-2 border-t border-border pt-3 text-body">
          <dt className="text-ink-muted">Subtotal</dt>
          <dd className="m-0 text-right">{reais(order.subtotalCentavos)}</dd>
          <dt className="text-ink-muted">Frete ({order.freteServico})</dt>
          <dd className="m-0 text-right">{reais(order.freteCentavos)}</dd>
          {order.descontoCentavos > 0 && (
            <>
              <dt className="text-ink-muted">{order.descontoDescricao ?? `Desconto${order.cupom ? ` (${order.cupom})` : ""}`}</dt>
              <dd className="m-0 text-right">−{reais(order.descontoCentavos)}</dd>
            </>
          )}
          <dt className="pt-1 text-lg font-extrabold">Total</dt>
          <dd className="m-0 pt-1 text-right text-lg font-extrabold">{reais(order.totalCentavos)}</dd>
        </dl>
      </section>

      <div className="flex flex-wrap justify-center gap-3">
        <a
          href={whatsappHref(whatsapp, `Olá! Fiz o pedido ${order.numero} no site.`)}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClasses({ variant: "secondary", size: "lg" })}
        >
          <ChatIcon size={20} strokeWidth={1.8} />
          Falar no WhatsApp
        </a>
        <Link href="/" className={buttonClasses({ size: "lg" })}>
          Voltar para a loja
        </Link>
      </div>
    </div>
  );
}
