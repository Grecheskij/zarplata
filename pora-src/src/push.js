/* «Пора»: сигнал для уведомлений. Всё подписывается на телефоне, ключ телефон не покидает.
   Наружу уходят адрес телефона у Apple, минуты сигналов и готовые подписи. Текстов дел здесь нет. */
var PoraPush = (function () {
  'use strict';
  var C = (typeof crypto !== 'undefined' ? crypto : null), S = C && C.subtle, enc = new TextEncoder();
  function b64(buf) { var a = new Uint8Array(buf), s = ''; for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function b64u(buf) { return b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function un(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function cat() { var n = 0, i, o = 0, r; for (i = 0; i < arguments.length; i++) n += arguments[i].length; r = new Uint8Array(n); for (i = 0; i < arguments.length; i++) { r.set(arguments[i], o); o += arguments[i].length; } return r; }

  async function newKey() {
    var k = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    return { pub: b64u(await S.exportKey('raw', k.publicKey)), jwk: await S.exportKey('jwk', k.privateKey) };
  }
  // Подпись (VAPID, RFC 8292). Apple принимает срок не дальше суток от отправки.
  async function signer(key, endpoint, contact) {
    var pk = await S.importKey('jwk', key.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    var head = b64u(enc.encode('{"typ":"JWT","alg":"ES256"}')), aud = new URL(endpoint).origin;
    return async function (expMs) {
      var b = head + '.' + b64u(enc.encode(JSON.stringify({ aud: aud, exp: Math.floor(expMs / 1000), sub: contact })));
      return b + '.' + b64u(await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, pk, enc.encode(b)));
    };
  }
  async function hkdf(salt, ikm, info, len) {
    var k = await S.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: salt, info: info }, k, len * 8));
  }
  // Запасной текст, зашифрованный для этого телефона (RFC 8291). Прочитать его может только он.
  async function seal(sub, text) {
    var ua = un(sub.keys.p256dh), auth = un(sub.keys.auth), salt = C.getRandomValues(new Uint8Array(16));
    var e = await S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), as = new Uint8Array(await S.exportKey('raw', e.publicKey));
    var uk = await S.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    var ss = new Uint8Array(await S.deriveBits({ name: 'ECDH', public: uk }, e.privateKey, 256));
    var ikm = await hkdf(auth, ss, cat(enc.encode('WebPush: info\0'), ua, as), 32);
    var cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
    var ak = await S.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
    var ct = new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv: nonce }, ak, cat(enc.encode(text), new Uint8Array([2]))));
    return b64(cat(salt, new Uint8Array([0, 0, 16, 0, as.length]), as, ct));
  }
  // Если программа на телефоне почему-то не ответит, айфон сам покажет эту общую фразу.
  function fallback(url) {
    return JSON.stringify({ web_push: 8030, mutable: true, notification: { title: 'Пора', body: 'Есть дела на сегодня', navigate: url, lang: 'ru', tag: 'pora-day' } });
  }
  async function plan(o) {                                               // {key, sub, wakes, url}
    var sign = await signer(o.key, o.sub.endpoint, new URL(o.url).origin), w = [];
    for (var i = 0; i < o.wakes.length; i++) w.push([o.wakes[i], await sign(o.wakes[i] + 12 * 36e5)]);
    return { op: 'plan', ep: o.sub.endpoint, k: o.key.pub, body: await seal(o.sub, fallback(o.url)), wakes: w };
  }
  async function test(o) {
    var sign = await signer(o.key, o.sub.endpoint, new URL(o.url).origin);
    return { op: 'test', ep: o.sub.endpoint, k: o.key.pub, body: await seal(o.sub, fallback(o.url)), jwt: await sign(Date.now() + 36e5) };
  }
  return { newKey: newKey, signer: signer, seal: seal, fallback: fallback, plan: plan, test: test, un: un, b64u: b64u };
})();
if (typeof module !== 'undefined') module.exports = PoraPush;
