// ============================================================
// Frontend do PWA: login, leitura do QR Code, lista e push
// ============================================================

// atalho pra pegar elementos da página
const $ = id => document.getElementById(id);

let leitor = null;          // objeto da biblioteca html5-qrcode
let lendo = false;          // true enquanto a câmera está ligada
let enviando = false;       // evita mandar o mesmo código várias vezes

// ---------- falar com o backend ----------
async function api(url, metodo = 'GET', corpo) {
  const opcoes = { method: metodo, headers: {} };

  const token = localStorage.getItem('token');
  if (token) opcoes.headers['Authorization'] = 'Bearer ' + token;

  if (corpo) {
    opcoes.headers['Content-Type'] = 'application/json';
    opcoes.body = JSON.stringify(corpo);
  }

  const resposta = await fetch(url, opcoes);
  const dados = await resposta.json().catch(() => ({}));

  // token vencido/inválido: volta pra tela de login
  if (resposta.status === 401 && token) {
    sairLocal();
  }

  if (!resposta.ok) {
    throw new Error(dados.erro || 'Erro na requisição');
  }
  return dados;
}

// ---------- telas ----------
function mostrarTelaApp(usuario) {
  $('telaLogin').classList.add('escondido');
  $('telaApp').classList.remove('escondido');
  $('usuarioLogado').classList.remove('escondido');
  $('nomeUsuario').textContent = usuario;
  carregarLista();
  verificarPush();
}

function mostrarTelaLogin() {
  $('telaApp').classList.add('escondido');
  $('usuarioLogado').classList.add('escondido');
  $('telaLogin').classList.remove('escondido');
}

function mostrarMensagem(texto, tipo) {
  const el = $('mensagem');
  el.textContent = texto;
  el.className = tipo; // "ok" ou "erro"
}

// ---------- conta ----------
async function entrar(rota) {
  const usuario = $('inputUsuario').value;
  const senha = $('inputSenha').value;
  try {
    const dados = await api(rota, 'POST', { usuario, senha });
    localStorage.setItem('token', dados.token);
    localStorage.setItem('usuario', dados.usuario);
    $('inputSenha').value = '';
    mostrarTelaApp(dados.usuario);
  } catch (erro) {
    alert(erro.message);
  }
}

$('formLogin').addEventListener('submit', evento => {
  evento.preventDefault(); // não deixa a página recarregar
  entrar('/api/login');
});

$('btnCriarConta').addEventListener('click', () => {
  // o form valida os campos (required/minlength) antes
  if ($('formLogin').reportValidity()) entrar('/api/cadastro');
});

// limpa os dados locais e volta pro login
function sairLocal() {
  pararCamera();
  localStorage.removeItem('token');
  localStorage.removeItem('usuario');
  mostrarTelaLogin();
}

$('btnSair').addEventListener('click', async () => {
  try { await api('/api/logout', 'POST'); } catch (e) { /* tanto faz */ }
  sairLocal();
});

// ---------- QR Codes ----------
async function cadastrarCodigo(codigo) {
  if (enviando) return;
  enviando = true;
  try {
    // manda o código lido pro backend
    const dados = await api('/api/qrcodes', 'POST', { codigo });
    mostrarMensagem(dados.mensagem + ' (' + codigo + ')', 'ok');
    carregarLista();
  } catch (erro) {
    mostrarMensagem(erro.message, 'erro');
  } finally {
    enviando = false;
  }
}

async function carregarLista() {
  try {
    const lista = await api('/api/qrcodes');
    const ul = $('listaCodigos');
    ul.innerHTML = '';

    lista.forEach(item => {
      const li = document.createElement('li');
      const codigo = document.createElement('span');
      codigo.textContent = item.codigo;       // textContent: o QR pode ter qualquer texto
      const data = document.createElement('span');
      data.className = 'data';
      data.textContent = new Date(item.data).toLocaleString('pt-BR');
      li.appendChild(codigo);
      li.appendChild(data);
      ul.appendChild(li);
    });

    $('total').textContent = lista.length;
    $('listaVazia').classList.toggle('escondido', lista.length > 0);
  } catch (erro) {
    console.log('Erro ao carregar lista:', erro.message);
  }
}

// ---------- câmera ----------
async function iniciarCamera() {
  if (lendo) return;
  mostrarMensagem('', '');
  leitor = new Html5Qrcode('leitor');

  try {
    await leitor.start(
      { facingMode: 'environment' },       // câmera traseira
      { fps: 10, qrbox: { width: 220, height: 220 } },
      codigoLido => {
        // leu um QR Code: desliga a câmera e cadastra
        pararCamera();
        cadastrarCodigo(codigoLido);
      },
      () => { /* chamado a cada quadro sem QR, ignoro */ }
    );
    lendo = true;
    $('btnCamera').classList.add('escondido');
    $('btnPararCamera').classList.remove('escondido');
  } catch (erro) {
    mostrarMensagem('Não consegui abrir a câmera: ' + erro, 'erro');
  }
}

async function pararCamera() {
  if (!leitor || !lendo) return;
  lendo = false;
  try {
    await leitor.stop();
    leitor.clear();
  } catch (e) { /* já estava parada */ }
  $('btnCamera').classList.remove('escondido');
  $('btnPararCamera').classList.add('escondido');
}

$('btnCamera').addEventListener('click', iniciarCamera);
$('btnPararCamera').addEventListener('click', pararCamera);

// cadastro digitando o código (alternativa pra quando a câmera não funciona)
$('formManual').addEventListener('submit', evento => {
  evento.preventDefault();
  const codigo = $('inputCodigo').value.trim();
  if (codigo) {
    cadastrarCodigo(codigo);
    $('inputCodigo').value = '';
  }
});

// ---------- notificações push ----------
// a chave pública vem em base64 e o navegador quer um Uint8Array
function base64ParaUint8Array(base64) {
  const preenchimento = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + preenchimento).replace(/-/g, '+').replace(/_/g, '/');
  const bruto = atob(b64);
  const saida = new Uint8Array(bruto.length);
  for (let i = 0; i < bruto.length; i++) {
    saida[i] = bruto.charCodeAt(i);
  }
  return saida;
}

function suportaPush() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

// cria (ou reaproveita) a inscrição do aparelho e salva na conta do cliente
async function registrarPush() {
  const reg = await navigator.serviceWorker.ready;

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { chave } = await api('/api/chave-publica');
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64ParaUint8Array(chave)
    });
  }

  // manda pro backend guardar no MongoDB, ligado ao usuário logado
  await api('/api/subscribe', 'POST', { subscription: sub });
}

async function ativarPush() {
  if (!suportaPush()) {
    $('statusPush').textContent = 'Este navegador não suporta notificações push.';
    return;
  }

  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') {
    $('statusPush').textContent = 'Permissão negada. Libere as notificações nas configurações do navegador.';
    return;
  }

  try {
    await registrarPush();
    $('statusPush').textContent = '✅ Notificações ativadas neste aparelho.';
    $('btnPush').classList.add('escondido');
  } catch (erro) {
    $('statusPush').textContent = 'Erro ao ativar: ' + erro.message;
  }
}

// ao entrar: se já tinha permissão, só atualiza a inscrição na conta
// (importante se outra pessoa usar o mesmo aparelho com outra conta)
async function verificarPush() {
  if (!suportaPush()) {
    $('statusPush').textContent = 'Este navegador não suporta notificações push.';
    $('btnPush').classList.add('escondido');
    return;
  }
  if (Notification.permission === 'granted') {
    try {
      await registrarPush();
      $('statusPush').textContent = '✅ Notificações ativadas neste aparelho.';
      $('btnPush').classList.add('escondido');
    } catch (erro) {
      $('statusPush').textContent = 'Erro ao ativar: ' + erro.message;
    }
  } else {
    $('statusPush').textContent = 'Ative para ser avisado se você for sorteado.';
    $('btnPush').classList.remove('escondido');
  }
}

$('btnPush').addEventListener('click', ativarPush);

// ---------- início ----------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(erro => {
    console.log('Service worker não registrou:', erro);
  });
}

// se já tem login salvo, vai direto pra tela principal
if (localStorage.getItem('token')) {
  mostrarTelaApp(localStorage.getItem('usuario'));
}
