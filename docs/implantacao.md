# Implantação no EC2

Pensado para um único servidor: SQLite no disco da instância, fotos no S3 e backup contínuo do banco no S3 com o Litestream. Os arquivos de configuração estão em `deploy/` (troque `SEU-BUCKET` e a região; o `nginx.conf` já usa o domínio da loja).

## 1. AWS

1. **Bucket S3** (mesma região da instância). Em "Bloquear acesso público", desmarque só as opções de *políticas de bucket*, para a política abaixo valer.
2. **Política do bucket**: `deploy/s3-bucket-policy.json` (leitura pública só de `produtos/`, `categorias/` e `loja/`; os backups em `backups/` continuam privados).
3. **CORS do bucket**: `deploy/s3-cors.json` (o navegador do admin envia as fotos direto para o S3).
4. **Papel IAM da instância** com `deploy/iam-policy.json`. O app e o Litestream usam esse papel: nenhuma chave de acesso fica no servidor.
5. **Security group**: libere só 80 e 443 (e 22 para você). A porta 3000 fica fechada; o Nginx fala com o app por dentro.

## 2. Servidor (Ubuntu)

```bash
# Node 22, Nginx e certbot
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs nginx certbot python3-certbot-nginx build-essential

sudo mkdir -p /srv/mimos && sudo chown ubuntu: /srv/mimos
git clone <repositório> /srv/mimos && cd /srv/mimos
cp .env.example .env.production   # preencha NEXT_PUBLIC_SITE_URL, DATABASE_PATH=/srv/mimos/data/loja.db, S3_BUCKET e S3_REGION
npm ci
npm run build                     # o S3 precisa estar no .env.production já no build (libera as fotos no next/image)
npm run db:seed                   # só na primeira vez
npm run admin:criar -- tati@email.com "Tati"

sudo cp deploy/mimos.service /etc/systemd/system/
sudo systemctl enable --now mimos

# HTTPS (o cookie de sessão exige): um certificado para os dois nomes, antes de ativar o site
sudo certbot certonly --nginx -d mimosdathaty.com.br -d www.mimosdathaty.com.br
sudo cp deploy/nginx.conf /etc/nginx/sites-available/mimos   # sem www e HTTP: 301 para https://www
sudo ln -s /etc/nginx/sites-available/mimos /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

Para conferir o S3 (credencial, permissão de gravar, leitura pública e CORS), rode `npm run s3:testar` em `/srv/mimos`: ele envia uma imagem de teste, apaga em seguida e diz o que falta em cada etapa.

## 3. Backup do banco (Litestream)

Instale o Litestream 0.5.10 ou mais novo (pacote `.deb` em https://litestream.io/install/). Depois copie `deploy/litestream.yml` para `/etc/litestream.yml` e `deploy/litestream.service` para `/etc/systemd/system/`, e rode `sudo systemctl daemon-reload && sudo systemctl enable --now litestream`. O histórico no S3 é de 30 dias.

Para conferir o backup, restaure num arquivo separado (o banco em uso não é tocado) e apague depois:

```bash
systemctl status litestream
litestream restore -config /etc/litestream.yml -integrity-check full -o /tmp/loja-teste.db /srv/mimos/data/loja.db
rm /tmp/loja-teste.db
```

Para restaurar num servidor novo, antes de subir o app e o Litestream: `litestream restore -config /etc/litestream.yml /srv/mimos/data/loja.db`.

## 4. Tarefas agendadas

Dois timers do systemd, em `deploy/`:

- **`mimos-expirar-pedidos`**, de hora em hora: cancela os pedidos que passaram do prazo sem pagamento e devolve o estoque (`npm run pedidos:expirar`; com `-- --simular`, só mostra quais seriam).
- **`mimos-limpar-arquivos`**, aos domingos às 4h: lista as fotos do S3 que nada na loja usa mais (`npm run s3:limpar`). Só apaga com `LIMPEZA_OPCOES=--apagar` no `.env.production` ou, à mão, com `npm run s3:limpar -- --apagar`. Não tem volta: confira a lista antes. Precisa da regra "ListarBackupsEArquivos" de `deploy/iam-policy.json` no papel da instância.

```bash
sudo cp deploy/mimos-*.service deploy/mimos-*.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now mimos-expirar-pedidos.timer mimos-limpar-arquivos.timer
systemctl list-timers 'mimos-*'                   # próxima execução de cada um
journalctl -u mimos-limpar-arquivos -n 100        # a lista da última limpeza
```

O deploy não copia esses arquivos: se mudarem no repositório, repita os comandos.

## 5. Atualizações

Automáticas: cada push na `main` roda o workflow `.github/workflows/deploy.yml`, que confere tipos e lint, entra no servidor por SSH, atualiza o código, gera o build, reinicia a loja e confere se ela respondeu. Usa os segredos `EC2_HOST`, `EC2_USER` e `EC2_PRIVATE_KEY` do environment `EC2` (Settings → Environments). Também dá para rodar à mão em Actions → Deploy → Run workflow.

À mão, no servidor:

```bash
cd /srv/mimos && git pull && npm ci && npm run build && sudo systemctl restart mimos
```

As migrações novas rodam sozinhas quando o app sobe.
