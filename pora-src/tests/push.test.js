// NODE_PATH=<папка>/node_modules node tests/push.test.js   (нужен пакет http_ece: независимая расшифровка)
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm'), nc = require('crypto'), ece = require('http_ece');
const PP = require('../src/push.js'), P = require('../src/engine.js');
(async () => {
  // «телефон»: ключи подписки
  const ua = nc.createECDH('prime256v1'); ua.generateKeys(); const auth = nc.randomBytes(16);
  const sub = { endpoint: 'https://web.push.apple.com/QTESTTOKEN', keys: { p256dh: ua.getPublicKey('base64url'), auth: auth.toString('base64url') } };
  const key = await PP.newKey(), url = 'https://example.com/pora/';
  const checkJwt = (t, sentAt) => {
    const [h, b, s] = t.split('.'), pub = nc.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: key.jwk.x, y: key.jwk.y }, format: 'jwk' });
    assert(nc.verify('sha256', Buffer.from(h + '.' + b), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')), 'подпись');
    const c = JSON.parse(Buffer.from(b, 'base64url')); assert.equal(c.aud, 'https://web.push.apple.com'); assert.equal(c.sub, 'https://example.com');
    assert(c.exp * 1000 > sentAt && c.exp * 1000 <= sentAt + 864e5, 'срок подписи в пределах суток от отправки'); return c;
  };
  // независимая расшифровка запасного текста
  const open = b => JSON.parse(ece.decrypt(Buffer.from(b, 'base64'), { version: 'aes128gcm', privateKey: ua, authSecret: auth.toString('base64url') }).toString());
  // поддельный Google
  const files = {}, sent = []; let trig = [], clock = Date.now(), reply = () => 201;
  const props = { getProperties: () => ({ ...files }), setProperties: o => { for (const k in o) { assert(String(o[k]).length < 9000, 'кусок до 9 КБ'); files[k] = String(o[k]); } }, setProperty: (k, v) => files[k] = v, deleteAllProperties: () => { for (const k in files) delete files[k]; } };
  const D = class extends Date { static now() { return clock; } };
  const box = { console, JSON, String, Date: D, PropertiesService: { getScriptProperties: () => props }, LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => trig, newTrigger: f => ({ timeBased: () => ({ everyMinutes: m => ({ create: () => trig.push({ f, m }) }) }) }), deleteTrigger: t => trig = trig.filter(x => x !== t) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => JSON.parse(t) }) }, Utilities: { base64Decode: s => [...Buffer.from(s, 'base64')] },
    UrlFetchApp: { fetch: (u, o) => { const c = reply(o); sent.push({ u, o: { ...o, headers: { ...o.headers } }, c, at: clock }); return { getResponseCode: () => c, getContentText: () => '' }; } } };
  vm.createContext(box); vm.runInContext(fs.readFileSync(path.join(__dirname, '../sender/budilnik.gs'), 'utf8'), box);
  const post = o => box.doPost({ postData: { contents: JSON.stringify(o) } });

  const T = P.today(clock), tasks = [P.make({ title: 'СЕКРЕТНОЕ ДЕЛО', note: 'СЕКРЕТНЫЙ КОММЕНТАРИЙ', kind: 'repeat', every: 1, unit: 'd', due: T, time: '15:00' }, T)];
  const wakes = P.wakes(tasks, { time: '10:00', eve: true, eveTime: '20:00' }, clock);
  const plan = await PP.plan({ key, sub, wakes, url }), raw = JSON.stringify(plan);
  assert(!/СЕКРЕТН/.test(raw) && !/[а-яё]/i.test(raw), 'в отправке нет ни названий, ни русских слов вообще');
  assert(raw.length < 64000, 'влезает в фоновую отправку'); assert(!raw.includes(key.jwk.d), 'ключ остаётся в телефоне');
  assert.deepEqual(open(plan.body), JSON.parse(PP.fallback(url)));
  plan.wakes.forEach(w => checkJwt(w[1], w[0]));
  assert.deepEqual(post(plan), { ok: true, count: wakes.length }); post(plan); assert.equal(trig.length, 1, 'один запуск, а не несколько'); assert.equal(trig[0].m, 5);
  assert.equal(box.doGet().left, wakes.length);
  // проходят сутки: сигналы уходят в свои минуты и не повторяются
  for (const end = clock + 2 * 864e5; clock < end; clock += 3e5) box.tick();
  const exp = wakes.filter(w => w <= clock - 3e5); assert.equal(sent.length, exp.length); sent.forEach((s, i) => { assert(s.at - exp[i] < 3e5 && s.at >= exp[i], 'не позже 5 минут'); checkJwt(/t=([^,]+),/.exec(s.o.headers.Authorization)[1], s.at); });
  assert.deepEqual(open(Buffer.from(sent[0].o.payload).toString('base64')).web_push, 8030);
  // Google сутки не работал: старый утренний сигнал не приходит ночью
  let k = sent.length; clock = exp.length && wakes[exp.length + 1] + 7 * 36e5; box.tick(); assert(sent.length - k <= 1);
  // Apple не принял содержимое: повтор пустым сигналом
  reply = o => o.payload ? 400 : 201; k = sent.length; const t = await PP.test({ key, sub, url }); assert.deepEqual(post(t), { ok: true, code: 201 }); assert.equal(sent.length, k + 2); assert(!sent.at(-1).o.payload && !sent.at(-1).o.headers['Content-Encoding']);
  // чужой адрес не вызываем
  k = sent.length; assert.equal(post({ ...t, ep: 'https://evil.example/x' }).ok, false); assert.equal(post({ ...t, ep: 'https://evil.example/push.apple.com/' }).ok, false); assert.equal(sent.length, k);
  // телефон отписался: всё забыто
  reply = () => 410; clock = wakes[wakes.length - 1] + 1000; box.tick(); assert.deepEqual(files, {}); assert.equal(trig.length, 0);
  assert.equal(post({ op: 'off' }).ok, true);
  console.log('уведомления: подписи, шифрование и будильник сошлись; сигналов в плане', wakes.length, 'размер', raw.length);
})().catch(e => { console.error(e); process.exit(1); });
