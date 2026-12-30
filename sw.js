/* Service worker: menyimpan aplikasi agar bisa dibuka offline */
const CACHE = 'audiopress-v52';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'stab.js', 'eq.js', 'notes.js', 'chord.js', 'links.js', 'upload.js', 'docs-core.js', 'docs-flow.js', 'docs-pptx.js', 'docs-xlsx.js', 'docs-docx.js', 'docs-pdf.js', 'docs-an.js', 'docs-wr.js', 'docs-comp.js', 'docs.js', 'img.js', 'anim.js', 'bg.js', 'logo-dixz.png', 'semua.mp3', 'satu.mp3', 'gagal.mp3', 'manifest.webmanifest', 'icon.svg'];

const LIBS = ['pdf-lib.min.js', 'pdfjs.js', 'pdfjs.worker.js', 'fonts.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => { await c.addAll(FILES); await Promise.all(LIBS.map(u => c.add(u).catch(() => null))); }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  /* jaringan dulu (agar update cepat), cache sebagai cadangan offline */
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('index.html')))
  );
});

self.addEventListener('notificationclick', e => {
  if (!e.action) e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => x.url.startsWith(registration.scope));
    if (!c) return clients.openWindow('./');
    if (e.action) c.postMessage(e.action); else return c.focus();
  }));
});
