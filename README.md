# Promoção Biscoitos X — PWA (Trabalho 3 de Programação WEB)

Aplicativo PWA onde o cliente cria uma conta, lê o QR Code das embalagens com a câmera e
cadastra o código. Quando um código é sorteado, a empresa manda uma notificação push pro
cliente dono dele usando uma ferramenta de linha de comando.

## O que tem no projeto

| Arquivo | Para que serve |
|---|---|
| `server.js` | Servidor Express: serve o PWA e tem a API (conta, login, QR Codes, push) |
| `config.js` | Conexão com o MongoDB e chaves VAPID do web-push (usado pelo servidor e pela CLI) |
| `manda_msg.js` | Ferramenta de linha de comando que envia a notificação |
| `gerar_qr.js` | Gera QR Codes de teste em SVG (exemplo da aula, `qrcode-svg`) |
| `public/index.html`, `app.js`, `style.css` | Interface do app |
| `public/sw.js` | Service worker (cache + recebe os pushes) |
| `public/manifest.json` | Manifesto do PWA (nome, ícones, cores) |

### Banco de dados (MongoDB, banco `promocao`)

- `usuarios`: `{ usuario, salt, hash, subscription, criadoEm }` — `subscription` guarda os dados do push do aparelho
- `qrcodes`: `{ codigo, usuarioId, data }` — índice único em `codigo`, porque cada embalagem tem um código exclusivo
- `sessoes`: `{ token, usuarioId, criadoEm }` — tokens de login

## Como rodar

1. Ter o MongoDB rodando (porta 27017). Se não tiver instalado, dá pra subir com Docker:
   `docker run -d -p 27017:27017 --name mongo mongo` — ou usar o MongoDB Atlas e passar a
   URL em `PROMOCAO_MONGODB_URI`.
2. Instalar as dependências e iniciar:
   ```
   npm install
   npm start
   ```
   Abrir `http://localhost:3000`. Na primeira execução o arquivo `chaves.json` (chaves VAPID)
   é criado sozinho. **Não apague** esse arquivo depois, senão as inscrições de push já salvas
   deixam de funcionar.
3. Gerar QR Codes de teste: `node gerar_qr.js` (cria `qrs/qr_1001.svg` ... `qr_1005.svg`).
   Abrir a imagem no computador e apontar a câmera do celular pra tela.

### Usando no celular (HTTPS)

Câmera, service worker e push só funcionam em **HTTPS** (ou `localhost`). Duas formas de testar:

- **Túnel HTTPS:** `ngrok http 3000` (ou cloudflared) e abrir o endereço `https://...` no celular.
- **Celular Android por USB:** em `chrome://inspect` no computador, ativar o *port forwarding*
  `3000 → localhost:3000`; no celular o `localhost:3000` passa a ser o do computador.

No celular dá pra instalar o app pelo menu do Chrome ("Adicionar à tela inicial"). No iPhone
o push só funciona com o app instalado na tela inicial.

## Roteiro da demonstração

1. Abrir o app, criar uma conta (ex.: `maria` / `1234`).
2. Tocar em **Ativar notificações** e permitir → a inscrição é salva na conta (`usuarios.subscription`).
3. **Ler QR Code com a câmera** apontando pra um QR gerado → o código aparece em *Meus QR Codes*.
4. No terminal do servidor:
   ```
   node manda_msg.js 1001 "Parabéns, você foi sorteado na promoção dos produtos X! Entre em contato para receber seu prêmio."
   ```
   O terminal mostra qual cliente cadastrou o código `1001` e a notificação chega no celular.

(O enunciado usa `nodejs manda_msg`; aqui é `node manda_msg.js`, o mesmo programa.)

## Como funciona o fluxo do push

1. O app registra o service worker e pede permissão de notificação.
2. O navegador cria uma *subscription* (endpoint + chaves) usando a chave pública VAPID do servidor.
3. O app envia a subscription pro backend, que guarda na conta do usuário.
4. A CLI (`manda_msg.js`) acha o QR Code → o usuário dono → a subscription dele, e chama
   `webpush.sendNotification(...)`.
5. O serviço de push do navegador entrega ao aparelho, e o evento `push` do `sw.js` mostra a notificação.

## Observações / limitações

- Cada conta guarda **uma** inscrição de push (a do último aparelho em que entrou).
- Cada QR Code só pode ser cadastrado uma vez no sistema (por qualquer cliente).
- Também deixei um campo pra digitar o código, só como alternativa quando a câmera não está disponível.
