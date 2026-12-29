// Сначала отдаём сохранённую страницу, поэтому она открывается сразу и без интернета.
// Свежая версия тихо скачивается и появляется при следующем открытии.
const BOX = 'zarplata-1', FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
// Рядом в папке pora/ живёт другая программа, её страницы не трогаем.
const other = url => url.startsWith(self.registration.scope + 'pora');
self.addEventListener('install', e => e.waitUntil(caches.open(BOX).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('zarplata-') && x !== BOX).map(x => caches.delete(x)))).then(() => self.clients.claim()).then(() => {
  // Прежняя версия по адресу pora/ показывала калькулятор: открываем такую вкладку заново. Не ждём, иначе заклинит.
  self.clients.matchAll({ type: 'window' }).then(l => l.filter(w => other(w.url)).forEach(w => w.navigate(w.url).catch(() => {})));
})));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope) || other(e.request.url)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(BOX).then(async c => {
    const have = await c.match(key);
    const fresh = fetch(e.request.mode === 'navigate' ? new Request('./', { cache: 'no-cache' }) : e.request).then(r => { if (r.ok) c.put(key, r.clone()); return r; });
    if (have) { e.waitUntil(fresh.catch(() => {})); return have; }
    return fresh;
  }));
});
