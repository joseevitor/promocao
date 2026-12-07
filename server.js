// ============================================================
// Servidor (backend) da promoção.
// - serve o PWA (pasta public)
// - API: conta, login, QR Codes e inscrição de push
// ============================================================
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { conectar, chaves } = require('./config');

const PORTA = process.env.PORT || 3000;

// ---------- senha ----------
// não guardo a senha pura no banco, só o "hash" (scrypt já vem no node)
function gerarHash(senha, salt) {
  return crypto.scryptSync(senha, salt, 64).toString('hex');
}

function senhaConfere(senha, salt, hashGuardado) {
  const hash = Buffer.from(gerarHash(senha, salt), 'hex');
  const guardado = Buffer.from(hashGuardado, 'hex');
  return crypto.timingSafeEqual(hash, guardado);
}

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// as coleções são preenchidas na primeira requisição à API
// (na Vercel não existe "iniciar o servidor", cada função sobe quando é chamada)
let usuarios, qrcodes, sessoes;
app.use('/api', async (req, res, next) => {
  try {
    if (!usuarios) {
      const db = await conectar();
      usuarios = db.collection('usuarios');
      qrcodes = db.collection('qrcodes');
      sessoes = db.collection('sessoes');
    }
    next();
  } catch (erro) {
    console.error('Falha ao conectar no MongoDB:', erro.message);
    res.status(500).json({ erro: 'Erro ao conectar no banco de dados' });
  }
});

  // o express 4 não pega erro de função async sozinho,
  // então uso essa funçãozinha pra embrulhar as rotas
  function tratar(funcao) {
    return async (req, res) => {
      try {
        await funcao(req, res);
      } catch (erro) {
        console.error(erro);
        res.status(500).json({ erro: 'Erro interno no servidor' });
      }
    };
  }

  // cria um token novo pro usuário (é o "login" dele)
  async function criarSessao(usuarioId) {
    const token = crypto.randomBytes(32).toString('hex');
    await sessoes.insertOne({ token, usuarioId, criadoEm: new Date() });
    return token;
  }

  // middleware: só deixa passar quem mandou um token válido
  async function exigeLogin(req, res, next) {
    try {
      const token = (req.headers.authorization || '').replace('Bearer ', '');
      const sessao = token ? await sessoes.findOne({ token }) : null;
      if (!sessao) {
        return res.status(401).json({ erro: 'Faça login para continuar' });
      }
      req.usuarioId = sessao.usuarioId;
      next();
    } catch (erro) {
      console.error(erro);
      res.status(500).json({ erro: 'Erro interno no servidor' });
    }
  }

  // ---------- conta ----------
  app.post('/api/cadastro', tratar(async (req, res) => {
    const usuario = String(req.body.usuario || '').trim().toLowerCase();
    const senha = String(req.body.senha || '');

    if (usuario.length < 3 || senha.length < 4) {
      return res.status(400).json({ erro: 'Usuário (mín. 3 letras) e senha (mín. 4) são obrigatórios' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    try {
      const resultado = await usuarios.insertOne({
        usuario,
        salt,
        hash: gerarHash(senha, salt),
        subscription: null, // dados do push, preenchidos depois
        criadoEm: new Date()
      });
      const token = await criarSessao(resultado.insertedId);
      res.json({ token, usuario });
    } catch (erro) {
      if (erro.code === 11000) { // índice único violado
        return res.status(409).json({ erro: 'Esse usuário já existe' });
      }
      throw erro;
    }
  }));

  app.post('/api/login', tratar(async (req, res) => {
    const usuario = String(req.body.usuario || '').trim().toLowerCase();
    const senha = String(req.body.senha || '');

    const conta = await usuarios.findOne({ usuario });
    if (!conta || !senhaConfere(senha, conta.salt, conta.hash)) {
      return res.status(401).json({ erro: 'Usuário ou senha incorretos' });
    }
    const token = await criarSessao(conta._id);
    res.json({ token, usuario });
  }));

  app.post('/api/logout', exigeLogin, tratar(async (req, res) => {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    await sessoes.deleteOne({ token });
    res.json({ ok: true });
  }));

  // ---------- QR Codes ----------
  // cadastra o código lido pela câmera na conta do cliente
  app.post('/api/qrcodes', exigeLogin, tratar(async (req, res) => {
    const codigo = String(req.body.codigo || '').trim();
    if (!codigo || codigo.length > 200) {
      return res.status(400).json({ erro: 'Código inválido' });
    }

    try {
      await qrcodes.insertOne({ codigo, usuarioId: req.usuarioId, data: new Date() });
      res.json({ ok: true, mensagem: 'QR Code cadastrado!' });
    } catch (erro) {
      if (erro.code === 11000) {
        // já existe: vejo se foi a própria pessoa ou outra
        const existente = await qrcodes.findOne({ codigo });
        const mensagem = existente.usuarioId.equals(req.usuarioId)
          ? 'Você já cadastrou esse QR Code.'
          : 'Esse QR Code já foi cadastrado por outra pessoa.';
        return res.status(409).json({ erro: mensagem });
      }
      throw erro;
    }
  }));

  // lista os QR Codes da conta de quem está logado
  app.get('/api/qrcodes', exigeLogin, tratar(async (req, res) => {
    const lista = await qrcodes
      .find({ usuarioId: req.usuarioId })
      .sort({ data: -1 })
      .toArray();
    res.json(lista.map(q => ({ codigo: q.codigo, data: q.data })));
  }));

  // ---------- push ----------
  // o navegador precisa da chave pública pra se inscrever
  app.get('/api/chave-publica', (req, res) => {
    res.json({ chave: chaves.publicKey });
  });

  // guarda na conta os dados de push do aparelho (endpoint + chaves)
  app.post('/api/subscribe', exigeLogin, tratar(async (req, res) => {
    const sub = req.body.subscription;
    if (!sub || !sub.endpoint || !sub.keys) {
      return res.status(400).json({ erro: 'Inscrição de push inválida' });
    }
    await usuarios.updateOne({ _id: req.usuarioId }, { $set: { subscription: sub } });
    res.json({ ok: true });
  }));


// localmente: node server.js sobe o servidor. Na Vercel: só exporta o app.
if (require.main === module) {
  app.listen(PORTA, () => {
    console.log('Servidor rodando em http://localhost:' + PORTA);
  });
}

module.exports = app;