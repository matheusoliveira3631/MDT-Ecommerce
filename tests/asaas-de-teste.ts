import { createServer } from "node:http";

/*
 * Asaas dos testes: responde como a API para criar, consultar e apagar
 * cobranças, em memória. Uso: tsx tests/asaas-de-teste.ts <porta>
 */

const [porta] = process.argv.slice(2);
// PNG 1×1
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

interface Cobranca {
  id: string;
  status: string;
  deleted: boolean;
  [campo: string]: unknown;
}

const clientes: Array<Record<string, unknown>> = [];
const cobrancas = new Map<string, Cobranca>();
let proximo = 0;

createServer((req, res) => {
  let corpo = "";
  req.on("data", (parte) => (corpo += parte));
  req.on("end", () => {
    const responder = (status: number, json: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(json));
    };
    const url = new URL(req.url!, "http://asaas");
    const [recurso, id, detalhe] = url.pathname.split("/").filter(Boolean);
    const rota = `${req.method} ${recurso}`;
    // Usado pelo Playwright para saber que o servidor subiu
    if (!recurso) return responder(200, {});
    if (req.headers.access_token !== "$aact_hmlg_teste") return responder(401, { errors: [{ description: "Chave inválida." }] });

    const dados = corpo ? (JSON.parse(corpo) as Record<string, unknown>) : {};
    if (rota === "GET customers") return responder(200, { data: clientes.filter((c) => c.cpfCnpj === url.searchParams.get("cpfCnpj")) });
    if (rota === "POST customers") {
      const cliente = { id: `cus_${++proximo}`, ...dados };
      clientes.push(cliente);
      return responder(200, cliente);
    }
    if (rota === "PUT customers") return responder(200, Object.assign(clientes.find((c) => c.id === id)!, dados));
    if (rota === "POST payments") {
      const novo = `pay_teste${++proximo}`;
      const cobranca = {
        ...dados,
        id: novo,
        status: "PENDING",
        deleted: false,
        invoiceUrl: `https://sandbox.asaas.com/i/${novo}`,
        bankSlipUrl: dados.billingType === "BOLETO" ? `https://sandbox.asaas.com/b/pdf/${novo}` : null,
      };
      cobrancas.set(novo, cobranca);
      return responder(200, cobranca);
    }
    const cobranca = cobrancas.get(id);
    if (recurso !== "payments" || !cobranca) return responder(404, { errors: [] });
    if (req.method === "DELETE") {
      cobranca.deleted = true;
      return responder(200, { deleted: true, id });
    }
    if (detalhe === "pixQrCode") return responder(200, { encodedImage: PIXEL, payload: `00020126pix-${id}`, expirationDate: "2099-12-31 23:59:59" });
    if (detalhe === "identificationField") return responder(200, { identificationField: "00190000090275928800021932978170187890000005000" });
    return responder(200, cobranca);
  });
}).listen(Number(porta), "127.0.0.1");
