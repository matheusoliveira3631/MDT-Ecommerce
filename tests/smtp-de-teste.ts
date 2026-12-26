import fs from "node:fs";
import path from "node:path";
import { simpleParser } from "mailparser";
import { SMTPServer } from "smtp-server";

/*
 * Servidor SMTP dos testes: aceita qualquer login e grava cada e-mail em um
 * arquivo JSON. Uso: tsx tests/smtp-de-teste.ts <porta> <pasta>
 */

const [porta, pasta] = process.argv.slice(2);
let recebidos = 0;

new SMTPServer({
  disabledCommands: ["STARTTLS"],
  allowInsecureAuth: true,
  onAuth: (auth, _session, callback) => callback(null, { user: auth.username }),
  onData(stream, session, callback) {
    simpleParser(stream).then(
      (mail) => {
        // A pasta é recriada a cada execução, junto com o banco de testes
        fs.mkdirSync(pasta, { recursive: true });
        const email = {
          para: session.envelope.rcptTo.map((r) => r.address),
          de: mail.from?.text,
          assunto: mail.subject,
          texto: mail.text,
          html: mail.html,
        };
        // Grava com outro nome e renomeia: o teste nunca lê um arquivo pela metade
        const arquivo = path.join(pasta, `${Date.now()}-${++recebidos}.json`);
        fs.writeFileSync(`${arquivo}.tmp`, JSON.stringify(email));
        fs.renameSync(`${arquivo}.tmp`, arquivo);
        callback();
      },
      (error) => callback(error),
    );
  },
}).listen(Number(porta), "127.0.0.1");
