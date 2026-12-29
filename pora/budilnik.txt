/* Будильник для программы «Пора». Живёт в вашем Google и раз в 5 минут смотрит, не пора ли
   послать телефону сигнал. Названий дел здесь нет: только адрес телефона, время и подписи. */

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var d = JSON.parse(e.postData.contents);
    if (d.op === 'off') { forget_(); return say_({ ok: true }); }
    if (!/^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com)\//.test(d.ep)) return say_({ ok: false, error: 'address' });
    if (d.op === 'test') { var c = send_(d, d.jwt); return say_(c >= 200 && c < 300 ? { ok: true, code: c } : { ok: false, code: c, why: why_ }); }
    if (d.op === 'plan') {
      PropertiesService.getScriptProperties().deleteAllProperties();
      save_(d.wakes || []);
      PropertiesService.getScriptProperties().setProperties({ ep: d.ep, k: d.k, body: d.body || '' });
      if (!ScriptApp.getProjectTriggers().length) ScriptApp.newTrigger('tick').timeBased().everyMinutes(5).create();
      return say_({ ok: true, count: (d.wakes || []).length });
    }
    return say_({ ok: false, error: 'op' });
  } catch (err) {
    return say_({ ok: false, error: String(err) });
  } finally { lock.releaseLock(); }
}

function doGet() {
  var p = PropertiesService.getScriptProperties().getProperties();
  return say_({ ok: true, app: 'pora', phone: !!p.ep, left: load_(p).length });
}

// Запускается сама каждые 5 минут.
function tick() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    var p = PropertiesService.getScriptProperties().getProperties(), now = Date.now();
    var all = load_(p), due = all.filter(function (w) { return w[0] <= now; });
    if (!p.ep || !due.length) return;
    save_(all.filter(function (w) { return w[0] > now; }));
    var last = due[due.length - 1];
    if (now - last[0] > 6 * 3600 * 1000) return;               // сильно опоздали: не будим ночью за утро
    var c = send_(p, last[1]);
    if (c === 404 || c === 410) forget_();                     // телефон отписался
  } catch (err) { console.log(String(err)); } finally { lock.releaseLock(); }
}

var why_ = '';                                                  // что ответил Apple, если отказал
function send_(d, jwt) {
  var h = { TTL: '43200', Urgency: 'high', Topic: 'pora', Authorization: 'vapid t=' + jwt + ', k=' + d.k };
  var o = { method: 'post', headers: h, muteHttpExceptions: true, contentType: 'application/octet-stream' };
  if (d.body) {
    h['Content-Encoding'] = 'aes128gcm';
    o.payload = Utilities.base64Decode(d.body);
    var c = 0;
    try { c = ask_(d.ep, o); } catch (err) { why_ = String(err); console.log(why_); }
    if (c && c !== 400) return c;
    delete h['Content-Encoding']; delete o.payload;            // запасной ход: сигнал совсем без содержимого
  }
  return ask_(d.ep, o);
}
function ask_(url, o) {
  var r = UrlFetchApp.fetch(url, o);
  why_ = String(r.getContentText()).slice(0, 200);
  return r.getResponseCode();
}

// Одна запись хранилища Google вмещает 9 КБ, поэтому список режем на куски.
function save_(wakes) {
  var s = PropertiesService.getScriptProperties(), t = JSON.stringify(wakes), o = {}, n = 0;
  for (var i = 0; i < t.length; i += 8000) o['w' + n++] = t.substr(i, 8000);
  o.n = String(n);
  s.setProperties(o);
}
function load_(p) {
  var t = '';
  for (var i = 0; i < +(p.n || 0); i++) t += p['w' + i] || '';
  return t ? JSON.parse(t) : [];
}
function forget_() {
  PropertiesService.getScriptProperties().deleteAllProperties();
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
}
function say_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
