// «Пора»: работа без интернета и уведомления. Логика сроков вставляется сборкой вместо строки ниже.
/*@@ENGINE@@*/
const BOX = 'pora-app-@@VER@@', DATA = 'pora-data';
const FILES = ['./', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(BOX).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('pora-app-') && x !== BOX).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Сначала сохранённая страница (открывается сразу), свежая скачивается тихо и появится в следующий раз.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const nav = e.request.mode === 'navigate', key = nav ? './' : e.request;
  e.respondWith(caches.open(BOX).then(async c => {
    const have = await c.match(key);
    const fresh = fetch(nav ? new Request('./', { cache: 'no-cache' }) : e.request).then(r => { if (r.ok) c.put(key, r.clone()); return r; });
    if (have) { e.waitUntil(fresh.catch(() => {})); return have; }
    return fresh;
  }));
});
// Пришёл сигнал «пора». Содержимого в нём нет, текст берём из дел, которые лежат в этом телефоне.
self.addEventListener('push', e => e.waitUntil(ring()));
async function ring() {
  const now = Date.now();
  let n = { title: 'Пора', body: 'Есть дела на сегодня', tag: 'pora-day', count: 0 };
  try {
    const c = await caches.open(DATA), r = await c.match('state');
    if (r) n = Pora.digest((await r.json()).tasks, now);
  } catch (err) { /* покажем общую фразу: молчать нельзя, айфон отпишет */ }
  await self.registration.showNotification(n.title, { body: n.body, tag: n.tag, icon: 'icon-180.png', lang: 'ru' });
  try { if (self.navigator.setAppBadge) await (n.count ? self.navigator.setAppBadge(n.count) : self.navigator.clearAppBadge()); } catch (err) {}
  try { await (await caches.open(DATA)).put('signal', new Response(String(now))); } catch (err) {}
}
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    const w = l.find(x => x.url.startsWith(self.registration.scope));
    return w ? w.focus() : self.clients.openWindow('./');
  }));
});
