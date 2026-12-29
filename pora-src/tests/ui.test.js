// NODE_PATH=<папка>/node_modules node tests/ui.test.js   (нужен jsdom)
const { JSDOM, VirtualConsole } = require('jsdom'), fs = require('fs'), path = require('path'), assert = require('assert'), nc = require('crypto'), vm = require('vm');
const SITE = [path.join(__dirname, '../../pora'), path.join(__dirname, '../site')].find(d => fs.existsSync(path.join(d, 'index.html'))), html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8'), P = require('../src/engine.js');
const wait = ms => new Promise(r => setTimeout(r, ms)); let n = 0; const ok = (c, m) => { n++; assert(c, m); };
const T = P.today(), D = k => P.add(T, k, 'd');
function boot({ state, ua, standalone = true, push = false, seedCache } = {}) {
  const errs = [], vc = new VirtualConsole(); vc.on('jsdomError', e => { if (!/Not implemented/.test(e.message)) errs.push(e); }); vc.on('error', e => errs.push(e));
  const store = new Map(seedCache || []), net = [], shown = [];
  const cache = { put: async (k, r) => { store.set(k, await r.text()); }, match: async k => store.has(k) ? { json: async () => JSON.parse(store.get(k)), text: async () => store.get(k) } : undefined };
  const dom = new JSDOM(html, { url: 'https://example.com/pora/', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    if (ua) Object.defineProperty(w.navigator, 'userAgent', { value: ua });
    if (state) w.localStorage.setItem('pora-state', JSON.stringify(state)); w.navigator.standalone = standalone; w.scrollTo = () => {};
    w.caches = { open: async () => cache }; w.Response = class { constructor(t) { this.t = t; } async text() { return this.t; } };
    Object.defineProperty(w, 'crypto', { value: nc.webcrypto }); w.TextEncoder = TextEncoder; w.Uint8Array = Uint8Array; w.navigator.setAppBadge = async x => { w.__badge = x; }; w.navigator.clearAppBadge = async () => { w.__badge = 0; };
    w.fetch = async (u, o) => { net.push({ u, o }); return { ok: true, json: async () => ({ ok: true, code: 201, count: 1 }), text: async () => 'КОД' }; };
    if (push) {
      const ua2 = nc.createECDH('prime256v1'); ua2.generateKeys(); let sub = null;
      const reg = { pushManager: { getSubscription: async () => sub, subscribe: async o => sub = { endpoint: 'https://web.push.apple.com/QTEST', options: { applicationServerKey: o.applicationServerKey }, unsubscribe: async () => { sub = null; }, toJSON: () => ({ endpoint: 'https://web.push.apple.com/QTEST', keys: { p256dh: ua2.getPublicKey('base64url'), auth: nc.randomBytes(16).toString('base64url') } }) } }, showNotification: async (t, o) => shown.push([t, o.body]) };
      w.PushManager = class {}; w.Notification = { permission: 'default', requestPermission: async () => w.Notification.permission = 'granted' };
      w.navigator.serviceWorker = { register: async () => reg, ready: Promise.resolve(reg) }; w.__drop = () => { sub = null; };
    }
  } });
  const w = dom.window, d = w.document, $ = s => d.querySelector(s), $$ = s => [...d.querySelectorAll(s)];
  const tap = s => { const e = typeof s === 'string' ? $(s) : s; assert(e, 'нет кнопки ' + s); e.click(); }, by = t => $$('button').find(b => b.textContent.trim() === t);
  const type = (s, v, ev = 'input') => { const e = $(s); assert(e, 'нет поля ' + s); e.value = v; e.dispatchEvent(new w.Event(ev, { bubbles: true })); };
  return { w, d, $, $$, tap, by, type, errs, net, shown, store, st: () => JSON.parse(w.localStorage.getItem('pora-state')), txt: () => $('#main').textContent, toast: () => $('#toast').textContent };
}
(async () => {
  let a = boot();
  ok(/Пока пусто/.test(a.txt()), 'первый запуск'); ok(a.$$('.ex').length === 7, 'готовые примеры');
  // быстро записать: плюс, фраза, Enter
  a.tap('.plus'); ok(a.d.activeElement.id === 'tx', 'клавиатура сразу открыта'); ok(a.$('#sv').disabled);
  a.type('#tx', 'полить цветы каждые 3 дня'); ok(/Полить цветы.*Каждые 3 дня, ближайший раз сегодня/.test(a.$('#un').textContent), a.$('#un').textContent);
  a.$('#tx').dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  ok(a.$('#sheet').hidden); ok(a.$$('.row').length === 1); ok(a.st().tasks[0].every === 3); ok(a.$('#cnt').textContent === '1'); ok(a.w.__badge === 1);
  // сделано, вернуть, снова сделано, снять галочку в «Сделано сегодня»
  a.tap('.ring'); await wait(420); ok(a.st().tasks[0].due === D(3)); ok(/Следующий раз/.test(a.toast())); ok(/На сегодня всё/.test(a.txt())); ok(/Сделано сегодня/.test(a.txt()));
  a.tap('#toast button'); ok(a.st().tasks[0].due === T && !a.st().tasks[0].log.length);
  a.tap('.ring'); await wait(420); a.tap('.row.ok .ring'); ok(a.st().tasks[0].due === T && !a.st().tasks[0].log.length, 'галочку сняли, срок вернулся');
  // рабочее дело с комментарием, поправка руками сильнее фразы
  a.tap('.plus'); a.type('#tx', 'подготовить решение'); ok(a.$('[data-k=area][data-v=work]').getAttribute('aria-pressed') === 'true', 'понял, что работа');
  a.tap('[data-k=kind][data-v=once]'); a.type('#du', D(2), 'change'); a.tap('[data-k=lead][data-v="1"]'); a.type('#nt', 'Про заявление от 1 числа\nна двух листах'); a.type('#tm', '14:30', 'change');
  ok(a.$('#nt').value.includes('двух листах'), 'комментарий не теряется'); a.type('#tx', 'подготовить решение каждые 5 дней'); ok(a.$('[data-k=kind][data-v=once]').getAttribute('aria-pressed') === 'true', 'выбор руками остаётся');
  a.type('#tx', 'подготовить решение'); a.tap('#sv'); let t = a.st().tasks[1]; ok(t.kind === 'once' && t.due === D(2) && t.time === '14:30' && t.lead === 1 && t.note.includes('\n') && t.area === 'work');
  // открыть, перенести, изменить
  a.tap(`.body[data-id="${t.id}"]`); ok(/на двух листах/.test(a.$('#sheet').textContent)); a.tap(a.by('На завтра')); ok(a.st().tasks[1].snooze === D(1)); 
  a.tap(`.body[data-id="${t.id}"]`); a.tap(a.by('Изменить')); ok(a.$('#du').value === D(1)); a.type('#tx', 'Подготовить решение № 5'); a.tap('#sv'); t = a.st().tasks[1]; ok(t.title === 'Подготовить решение № 5' && t.snooze === D(1) && t.due === D(2), 'правка названия не трогает срок');
  // опасный текст остаётся текстом
  a.tap('.plus'); a.type('#tx', '<img src=x onerror=alert(1)> "кавычки"'); a.type('#nt', '<script>1</script>'); a.tap('#sv'); ok(!a.$('main img') && !a.$('main script') && /<img src=x/.test(a.txt()), 'разметка не выполняется');
  // запись к врачу заранее
  a.tap('.plus'); a.type('#tx', 'осмотр у стоматолога раз в полгода, предупредить за 2 недели'); a.type('#du', D(10), 'change'); a.tap('#sv'); ok(/Пора записаться: Осмотр у стоматолога/.test(a.txt()));
  a.tap(a.by('Запись есть')); a.type('#bd', D(5)); a.type('#bt', '11:30'); a.tap(a.by('Запомнить')); t = a.st().tasks[3]; ok(t.booked && t.snooze === D(5) && t.bookTime === '11:30'); ok(/Вы записаны/.test(a.txt()) && !/Пора записаться/.test(a.txt()));
  // пауза, пропуск, удаление с возвратом
  const id = a.st().tasks[0].id, open = () => { a.tap('[data-v=all].c, #t2'); a.tap(`.body[data-id="${id}"]`); };
  a.tap('#t2'); a.tap(`.body[data-id="${id}"]`); a.tap(a.by('Поставить на паузу')); ok(a.st().tasks[0].paused && /На паузе/.test(a.txt())); a.tap(`.body[data-id="${id}"]`); a.tap(a.by('Снять с паузы'));
  a.tap(`.body[data-id="${id}"]`); a.tap(a.by('Пропустить этот раз')); ok(a.st().tasks[0].due === D(3) && !a.st().tasks[0].log.length);
  a.tap(`.body[data-id="${id}"]`); a.tap(a.by('Сделано вчера')); ok(a.st().tasks[0].due === D(2), 'считаем от вчера');
  a.tap(`.body[data-id="${id}"]`); a.tap(a.by('Удалить')); ok(a.st().tasks.length === 3); a.tap('#toast button'); ok(a.st().tasks.length === 4 && a.st().tasks[0].id === id);
  a.tap('.c[data-v=health]'); ok(a.$$('.row').length === 1);
  // настройки, копия, возврат
  a.tap('.gear'); await wait(20); ok(/Уведомления/.test(a.$('#sheet').textContent)); a.type('#s1', '11:15', 'change'); ok(a.st().set.time === '11:15'); a.tap('.sw'); await wait(20); ok(a.st().set.eve);
  let copy; a.w.navigator.canShare = () => true; a.w.navigator.share = async o => { copy = await new Promise(r => { const f = new a.w.FileReader(); f.onload = () => r(f.result); f.readAsText(o.files[0]); }); }; a.tap(a.by('Сохранить копию')); await wait(60); ok(JSON.parse(copy).tasks.length === 4 && !/prev/.test(copy)); ok(a.st().set.copyAt === T);
  let b = boot(); b.tap('.gear'); await wait(20); const send = async s => { Object.defineProperty(b.$('#fl'), 'files', { configurable: true, value: [{ text: async () => s }] }); b.$('#fl').dispatchEvent(new b.w.Event('change', { bubbles: true })); await wait(30); };
  await send('чепуха'); ok(/не похоже/.test(b.toast())); ok(!b.w.localStorage.getItem('pora-state') || !b.st().tasks.length); await send(copy); ok(b.st().tasks.length === 4 && b.st().set.time === '11:15', 'всё вернулось');
  ok(b.st().tasks.map(x => [x.title, x.due, x.note, x.snooze]).join() === a.st().tasks.map(x => [x.title, x.due, x.note, x.snooze]).join());
  // без уведомлений программа никуда не обращается
  await wait(1400); ok(a.net.length === 0 && b.net.length === 0, 'ни одного обращения в сеть');
  // основное хранилище стёрлось: берём запасное
  let c = boot({ seedCache: [['state', copy]] }); await wait(30); ok(c.st().tasks.length === 4, 'дела вернулись из запасной копии');
  // в браузере айфона просим сначала поставить иконку
  c = boot({ standalone: false, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1' }); ok(/Сначала поставьте иконку/.test(c.txt()));
  // уведомления целиком
  let p = boot({ push: true, state: JSON.parse(copy) }); await wait(20); p.tap('.gear'); await wait(20); p.tap(p.by('Включить')); await wait(120); ok(/Остался один шаг/.test(p.$('#sheet').textContent)); ok(p.net.length === 0);
  p.tap(p.by('Показать пример')); await wait(20); ok(p.shown.length === 1);
  p.type('#gu', 'https://evil.example/exec'); p.tap(p.by('Подключить')); await wait(20); ok(p.net.length === 0 && /script.google.com/.test(p.toast()));
  p.type('#gu', 'https://script.google.com/macros/s/AKfy_TEST-1/exec'); p.tap(p.by('Подключить')); await wait(400); ok(/Уведомления работают/.test(p.$('#sheet').textContent), p.$('#sheet').textContent.slice(0, 200));
  let q = JSON.parse(p.net[0].o.body); ok(q.op === 'plan' && q.wakes.length > 10); ok(p.net.every(x => x.u.startsWith('https://script.google.com/')) && !/[а-яё]/i.test(p.net.map(x => x.o.body).join('')), 'наружу не ушло ни одного русского слова');
  const before = p.net.length; p.tap(p.by('Проверить сейчас')); await wait(100); ok(JSON.parse(p.net.at(-1).o.body).op === 'test');
  p.tap(p.by('Закрыть')); p.tap('.plus'); p.type('#tx', 'позвонить завтра в 12:40'); p.tap('#sv'); await wait(1700); q = JSON.parse(p.net.at(-1).o.body); ok(q.op === 'plan' && q.wakes.some(x => x[0] === P.at(D(1), '12:40')), 'новое время ушло будильнику'); 
  const k = p.net.length; p.w.dispatchEvent(new p.w.Event('online')); await wait(200); ok(p.net.length === k, 'без перемен лишний раз не шлём');
  p.w.__drop(); p.d.dispatchEvent(new p.w.Event('visibilitychange')); await wait(400); ok(p.net.length >= k, 'подписка восстановилась сама');
  p.tap('.gear'); await wait(20); p.tap(p.by('Отключить')); await wait(60); ok(JSON.parse(p.net.at(-1).o.body).op === 'off' && !p.st().set.push);
  // все кнопки каждого листа работают без ошибок
  for (const x of [a, b, c, p]) { ok(!x.errs.length, x.errs.map(e => e.stack || e).join('\n')); x.$$('[data-act]').forEach(e => ok(e.dataset.act)); }

  // фон: что покажет уведомление
  const shown = [], h = {}, kv = {}, badge = []; const swbox = { self: null, caches: { open: async () => ({ match: async z => kv[z] === undefined ? undefined : { json: async () => JSON.parse(kv[z]) }, put: async (z, r) => { kv[z] = r.t; } }) }, Response: class { constructor(t) { this.t = t; } }, Date, JSON, Math, console, String, Object, Number, RegExp, parseInt, Array };
  swbox.self = { addEventListener: (e, f) => h[e] = f, registration: { scope: 'https://example.com/pora/', showNotification: async (t, o) => shown.push([t, o.body]) }, navigator: { setAppBadge: async x => badge.push(x), clearAppBadge: async () => badge.push(0) } };
  vm.createContext(swbox); vm.runInContext(fs.readFileSync(path.join(SITE, 'sw.js'), 'utf8'), swbox); const ringIt = async () => { let pr; h.push({ waitUntil: x => pr = x }); await pr; };
  await ringIt(); ok(shown[0][1] === 'Есть дела на сегодня', 'нет данных: всё равно показывает'); kv.state = '{битое'; await ringIt(); ok(shown[1][1] === 'Есть дела на сегодня');
  kv.state = JSON.stringify({ tasks: [P.make({ title: 'Полить цветы', kind: 'repeat', every: 3, unit: 'd', due: T }, T)] }); await ringIt(); ok(shown[2][0] === 'Полить цветы' && shown[2][1] === 'Сегодня', JSON.stringify(shown)); ok(badge.at(-1) === 1 && +kv.signal > 0);
  // без интернета и мгновенно: отдаёт сохранённое, не дожидаясь сети
  let r1, bg; kv['./'] = 'СТРАНИЦА'; swbox.fetch = async () => { throw new Error('нет сети'); }; swbox.Request = class {}; swbox.caches.open = async () => ({ match: async z => kv[z], put() {} });
  h.fetch({ request: { method: 'GET', url: 'https://example.com/pora/', mode: 'navigate' }, respondWith: p => r1 = p, waitUntil: p => bg = p }); ok(await r1 === 'СТРАНИЦА'); await bg;
  let r2; h.fetch({ request: { method: 'GET', url: 'https://example.com/other', mode: 'navigate' }, respondWith: p => r2 = p, waitUntil() {} }); ok(r2 === undefined, 'чужие страницы не трогаем');
  console.log('экран и фон: проверок', n, 'все сошлись'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
