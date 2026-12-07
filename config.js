// ============================================================
// Configurações que o servidor E a ferramenta de linha de comando
// (manda_msg.js) usam: conexão com o MongoDB e as chaves do push.
// ============================================================
const fs = require('fs');
const path = require('path');
const webpush = require('web-push');
const { MongoClient } = require('mongodb');

// ---- chaves VAPID (necessárias pro web-push) ----
// Na Vercel não dá pra gravar arquivo, então as chaves vêm de variáveis de ambiente
// (VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY). No computador local continua valendo o chaves.json.
// Importante: tem que ser SEMPRE as mesmas chaves, senão as inscrições
// que já estão no banco deixam de funcionar.
const ARQUIVO_CHAVES = path.join(__dirname, 'chaves.json');

function carregarChaves() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return {
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY
    };
  }
  if (process.env.VERCEL) {
    throw new Error('Defina VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY nas variáveis de ambiente da Vercel');
  }
  if (!fs.existsSync(ARQUIVO_CHAVES)) {
    const novas = webpush.generateVAPIDKeys();
    fs.writeFileSync(ARQUIVO_CHAVES, JSON.stringify(novas, null, 2));
    console.log('Chaves VAPID criadas em chaves.json');
  }
  return JSON.parse(fs.readFileSync(ARQUIVO_CHAVES, 'utf8'));
}

const chaves = carregarChaves();

webpush.setVapidDetails(
  'mailto:aluno@exemplo.com',
  chaves.publicKey,
  chaves.privateKey
);

// ---- MongoDB ----
const URL_MONGO = process.env.PROMOCAO_MONGODB_URI || 'mongodb://127.0.0.1:27017';
const cliente = new MongoClient(URL_MONGO);

// conecta e devolve o banco "promocao".
// Aproveito pra criar os índices únicos:
//  - não pode ter dois usuários com o mesmo nome
//  - não pode cadastrar o mesmo QR Code duas vezes (cada embalagem tem um código exclusivo)
let promessaDb = null;
function conectar() {
  if (!promessaDb) {
    promessaDb = (async () => {
      await cliente.connect();
      const db = cliente.db('promocao');
      await db.collection('usuarios').createIndex({ usuario: 1 }, { unique: true });
      await db.collection('qrcodes').createIndex({ codigo: 1 }, { unique: true });
      await db.collection('sessoes').createIndex({ token: 1 });
      return db;
    })().catch(erro => { promessaDb = null; throw erro; });
  }
  return promessaDb;
}

module.exports = { webpush, chaves, cliente, conectar };