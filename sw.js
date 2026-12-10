// Service worker: funciona offline para a "casca" do app; dados sempre vêm do servidor.
const CACHE = 'brupolak-v11';
const ARQUIVOS = [
  './', 'index.html', 'styles.css', 'app.js', 'api.js', 'ui.js', 'state.js', 'config.js', 'geo.js',
  'agendamento-form.js', 'orcamento-img.js', 'comprovante.js', 'instalar.js', 'mensagens.js', 'relatorio-inativas.js', 'custos.js', 'despesas.js',
  'view-inicio.js', 'view-agenda.js', 'view-clientes.js', 'view-orcamentos.js', 'view-roteiro.js', 'view-equipe.js',
  'view-servicos.js', 'view-produtos.js', 'view-despesas.js', 'view-repasses.js', 'view-rendimentos.js', 'view-relatorios.js', 'view-config.js', 'view-conta.js',
  'lib-supabase.js', 'lib-fullcalendar.js', 'lib-fullcalendar-ptbr.js', 'lib-leaflet.js', 'lib-leaflet.css', 'lib-html2canvas.js', 'lib-chart.js',
  'font-cormorant-500.woff2', 'font-cormorant-600.woff2', 'font-cormorant-500i.woff2',
  'font-montserrat-300.woff2', 'font-montserrat-400.woff2', 'font-montserrat-500.woff2', 'font-montserrat-600.woff2',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Rede primeiro (sempre a versão mais nova); cache só quando estiver sem internet.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Sempre confere no servidor se há versão nova (o GitHub Pages deixa arquivos em cache por 10 min)
  const req = e.request.mode === 'navigate'
    ? new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })
    : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(
    fetch(req).then((r) => {
      if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
