// ============================================================
// Service Worker: faz 2 coisas
//  1) guarda os arquivos do app em cache (pra abrir mais rápido / offline)
//  2) recebe as notificações push e mostra na tela
// ============================================================
const CACHE = 'promocao-v1';
const ARQUIVOS = ['/', '/index.html', '/app.js', '/style.css', '/manifest.json', '/icon-192.png', '/icon-512.png'];

// instalação: guarda os arquivos no cache
self.addEventListener('install', evento => {
  evento.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(ARQUIVOS))
  );
  self.skipWaiting();
});

// ativação: apaga caches de versões antigas
self.addEventListener('activate', evento => {
  evento.waitUntil(
    caches.keys().then(nomes =>
      Promise.all(nomes.filter(n => n !== CACHE).map(n => caches.delete(n)))
    )
  );
  self.clients.claim();
});

// pedidos: arquivos do próprio site -> tenta a rede e, se falhar, usa o cache.
// A API e sites de fora (ex: biblioteca do QR Code) não passam pelo cache.
self.addEventListener('fetch', evento => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) {
    return;
  }
  evento.respondWith(
    fetch(evento.request)
      .then(resposta => {
        const copia = resposta.clone();
        caches.open(CACHE).then(cache => cache.put(evento.request, copia));
        return resposta;
      })
      .catch(() => caches.match(evento.request))
  );
});

// chegou um push do servidor -> mostra a notificação
self.addEventListener('push', evento => {
  let dados = { titulo: 'Promoção Biscoitos X', mensagem: 'Você tem uma nova mensagem.' };
  if (evento.data) {
    try {
      dados = evento.data.json();
    } catch (e) {
      dados.mensagem = evento.data.text();
    }
  }

  evento.waitUntil(
    self.registration.showNotification(dados.titulo, {
      body: dados.mensagem,
      icon: '/icon-192.png',
      badge: '/icon-192.png'
    })
  );
});

// clicou na notificação -> abre (ou foca) o app
self.addEventListener('notificationclick', evento => {
  evento.notification.close();
  evento.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(janelas => {
      if (janelas.length > 0) return janelas[0].focus();
      return clients.openWindow('/');
    })
  );
});
