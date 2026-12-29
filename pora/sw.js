// «Пора»: работа без интернета и уведомления. Логика сроков вставляется сборкой вместо строки ниже.
/* «Пора»: вся логика сроков. Без экрана и без сети, поэтому один и тот же код
   работает и в программе, и в фоне, когда пришёл сигнал. Даты везде строками ГГГГ-ММ-ДД. */
var Pora = (function () {
  'use strict';
  var DAY = 864e5;
  var MON = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var WD = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  var WDA = ['воскресенье', 'понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу'];

  // ---------- даты ----------
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function iso(y, m, d) { return y + '-' + p2(m) + '-' + p2(d); }
  function parts(s) { var a = s.split('-'); return { y: +a[0], m: +a[1], d: +a[2] }; }
  function num(s) { var a = parts(s); return Math.round(Date.UTC(a.y, a.m - 1, a.d) / DAY); }
  function fromNum(n) { var t = new Date(n * DAY); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
  function today(now) { var t = now ? new Date(now) : new Date(); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
  function diff(a, b) { return num(a) - num(b); }                       // a минус b, в днях
  function wday(s) { return (num(s) + 4) % 7; }                         // 0 = воскресенье
  function dim(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  // Сдвиг на n единиц. Для месяцев помним исходное число: 31 января, 28 февраля, 31 марта.
  function add(s, n, unit, day) {
    if (unit === 'd') return fromNum(num(s) + n);
    if (unit === 'w') return fromNum(num(s) + n * 7);
    var a = parts(s), k = a.y * 12 + a.m - 1 + n * (unit === 'y' ? 12 : 1), y = Math.floor(k / 12), m = k % 12 + 1;
    return iso(y, m, Math.min(day || a.d, dim(y, m)));
  }
  function at(s, time) { var a = parts(s), t = time.split(':'); return new Date(a.y, a.m - 1, a.d, +t[0], +t[1]).getTime(); }
  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && fromNum(num(s)) === s; }
  function isTime(s) { return typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }

  // ---------- слова ----------
  function plural(n, a, b, c) { var x = Math.abs(n) % 100, y = x % 10; return x > 10 && x < 20 ? c : y === 1 ? a : y > 1 && y < 5 ? b : c; }
  function days(n) { return n + ' ' + plural(n, 'день', 'дня', 'дней'); }
  function dateText(s, t) {
    var a = parts(s), r = a.d + ' ' + MON[a.m - 1];
    return t && Math.abs(diff(s, t)) > 300 ? r + ' ' + a.y : r;   // год пишем, только если без него непонятно
  }
  function when(s, t) {                                                  // «завтра», «в четверг», «12 января»
    var n = diff(s, t);
    if (n === 0) return 'сегодня'; if (n === 1) return 'завтра'; if (n === -1) return 'вчера';
    if (n > 1 && n < 7) return (wday(s) === 2 ? 'во ' : 'в ') + WDA[wday(s)];
    return dateText(s, t);
  }
  function everyText(n, u) {
    if (u === 'd') return n === 1 ? 'каждый день' : 'каждые ' + days(n);
    if (u === 'w') return n === 1 ? 'раз в неделю' : 'раз в ' + n + ' ' + plural(n, 'неделю', 'недели', 'недель');
    if (u === 'm') return n === 1 ? 'раз в месяц' : n === 3 ? 'раз в квартал' : n === 6 ? 'раз в полгода' : 'раз в ' + n + ' ' + plural(n, 'месяц', 'месяца', 'месяцев');
    return n === 1 ? 'раз в год' : 'раз в ' + n + ' ' + plural(n, 'год', 'года', 'лет');
  }

  function leadText(n) { return n === 1 ? 'день' : n === 7 ? 'неделю' : n === 30 ? 'месяц' : n % 7 === 0 ? n / 7 + ' ' + plural(n / 7, 'неделю', 'недели', 'недель') : days(n); }

  // ---------- сроки ----------
  function eff(t) { return t.snooze || t.due || null; }
  function last(t) { return t.log && t.log.length ? t.log[t.log.length - 1] : null; }
  function open(t) { return !t.paused && !(t.kind !== 'repeat' && t.done); }
  function planDay(t) { return parts(t.anchor || t.due).d; }

  /* Следующий срок.
     mode 'done': считаем от дня, когда сделали (бельё, фильтры).
     mode 'plan': держим календарь (отчёты, зарплата). Частые пропущенные разы не копим.
     Редкие (раз в месяц и реже) не пропускаем молча: каждый показываем отдельно. */
  function next(t, doneOn) {
    if (t.mode !== 'plan') return add(doneOn, t.every, t.unit);
    var from = t.anchor || t.due, day = planDay(t), rare = t.unit === 'm' || t.unit === 'y', k = 1, d;
    for (d = from; k < 5000; k++) {
      d = add(from, k * t.every, t.unit, day);
      if (diff(d, t.due) > 0 && (rare || diff(d, doneOn) > 0)) return d;
    }
    return d;
  }
  function state(t, now) {
    var s = { shown: false, days: null, kind: 'none' }, e = eff(t);
    if (!open(t) || !e) { s.kind = t.paused ? 'paused' : t.done ? 'done' : 'free'; return s; }
    s.days = diff(e, now); s.date = e;
    s.kind = s.days < 0 ? 'over' : s.days === 0 ? 'today' : t.lead && !t.seen && s.days <= t.lead ? 'lead' : 'later';
    s.shown = s.kind !== 'later';
    return s;
  }
  // Сколько уже прошло от прошлого раза до срока: 0 только что сделали, 1 пора.
  function progress(t, now) {
    var e = eff(t); if (!e || !open(t)) return 0;
    if (diff(e, now) <= 0) return 1;
    var a = last(t) || (t.kind === 'repeat' ? add(t.due, -t.every, t.unit) : t.created) || now;
    var len = diff(e, a); if (len <= 0) return 0;
    return Math.max(0, Math.min(1, diff(now, a) / len));
  }
  function complete(t, on) {
    var c = copy(t); c.log = (t.log || []).concat(on).slice(-60); c.snooze = null; c.seen = false; c.booked = false;
    if (t.kind === 'repeat') c.due = next(t, on); else c.done = on;
    return c;
  }
  function skip(t, on) {
    var c = copy(t); c.snooze = null; c.seen = false; c.booked = false;
    c.due = t.mode === 'plan' ? next(t, diff(on, t.due) > 0 ? on : t.due) : add(diff(on, t.due) > 0 ? on : t.due, t.every, t.unit);
    return c;
  }
  function snooze(t, date) { var c = copy(t); c.snooze = date; c.seen = true; return c; }   // перенёс сам, значит, помнит
  function book(t, date, time) { var c = copy(t); c.snooze = date; c.seen = true; c.booked = true; if (time) c.bookTime = time; else delete c.bookTime; return c; }
  function timeOf(t) { return t.booked && t.bookTime ? t.bookTime : t.time || null; }
  function copy(t) { return JSON.parse(JSON.stringify(t)); }

  // ---------- что показывать ----------
  function order(a, b) {
    var x = eff(a), y = eff(b);
    return (x < y ? -1 : x > y ? 1 : 0) || ((timeOf(a) || '99') < (timeOf(b) || '99') ? -1 : (timeOf(a) || '99') > (timeOf(b) || '99') ? 1 : 0) || a.title.localeCompare(b.title);
  }
  function board(tasks, now) {
    var r = { due: [], lead: [], soon: [], free: [], done: [] };
    tasks.forEach(function (t) {
      var s = state(t, now);
      if (s.kind === 'over' || s.kind === 'today') r.due.push(t);
      else if (s.kind === 'lead') r.lead.push(t);
      else if (s.kind === 'later' && s.days <= 7) r.soon.push(t);
      else if (s.kind === 'free') r.free.push(t);
      if (last(t) === now) r.done.push(t);
    });
    r.due.sort(order); r.lead.sort(order); r.soon.sort(order);
    return r;
  }

  // ---------- уведомления ----------
  function list(a) { return a.length <= 3 ? a.join(', ') : a.slice(0, 2).join(', ') + ' и ещё ' + (a.length - 2); }
  /* Текст уведомления. Составляется на телефоне в ту секунду, когда пришёл сигнал. */
  function digest(tasks, nowMs) {
    var d = today(nowMs), b = board(tasks, d);
    var timed = b.due.filter(function (t) { var h = timeOf(t); if (!h || eff(t) !== d) return false; var g = nowMs - at(d, h); return g >= -6e4 && g < 45 * 6e4; });
    if (timed.length) return { title: list(timed.map(name)), body: 'Сейчас, в ' + timeOf(timed[0]), count: b.due.length, tag: 'pora-time' };
    var n = b.due.length, body = [], title;
    if (n === 1) {
      var g = diff(d, eff(b.due[0]));
      title = b.due[0].title;
      body.push(g > 0 ? 'Срок был ' + when(eff(b.due[0]), d) : 'Сегодня' + (timeOf(b.due[0]) ? ' в ' + timeOf(b.due[0]) : ''));
    } else if (n > 1) { title = 'На сегодня ' + n + ' ' + plural(n, 'дело', 'дела', 'дел'); body.push(list(b.due.map(name))); }
    if (b.lead.length) {
      var l = b.lead[0], lt = (l.book ? 'Пора записаться: ' : 'Скоро: ') + l.title + ', ' + when(eff(l), d);
      if (!n) { title = lt; body.push(b.lead.length > 1 ? 'И ещё заранее: ' + list(b.lead.slice(1).map(name)) : 'Осталось ' + days(diff(eff(l), d))); }
      else body.push(lt);
    }
    if (!title) {
      title = 'На сегодня всё сделано';
      var s = tasks.filter(function (t) { return state(t, d).kind === 'later'; }).sort(order)[0];
      body.push(s ? 'Следующее: ' + s.title + ', ' + when(eff(s), d) : 'Ничего не ждёт');
    }
    return { title: title, body: body.join('\n'), count: n, tag: 'pora-day' };
  }
  function name(t) { return t.title; }

  /* Когда разбудить телефон, если программу больше не откроют. Наружу уходят только эти минуты. */
  function wakes(tasks, set, nowMs, horizon) {
    var d0 = today(nowMs), out = {}, H = horizon || 60, i;
    var on = tasks.filter(function (t) { return open(t) && eff(t); });
    if (!on.length) return [];
    for (i = 0; i <= H; i++) {
      var d = fromNum(num(d0) + i), any = false, due = false;
      on.forEach(function (t) {
        var n = diff(eff(t), d);
        if (n <= 0) any = due = true;
        if (t.lead && !t.seen && n > 0 && n <= t.lead && (t.lead - n) % 7 === 0) any = true;
        if (n === 0 && timeOf(t)) out[at(d, timeOf(t))] = 1;
      });
      if (any) out[at(d, set.time)] = 1;
      if (due && set.eve) out[at(d, set.eveTime)] = 1;
    }
    return Object.keys(out).map(Number).filter(function (x) { return x > nowMs + 3e4; }).sort(function (a, b) { return a - b; }).slice(0, 100);
  }

  // ---------- понять фразу ----------
  var NUM = { 'один': 1, 'одну': 1, 'одного': 1, 'два': 2, 'две': 2, 'двух': 2, 'три': 3, 'трёх': 3, 'трех': 3, 'четыре': 4, 'четырёх': 4, 'четырех': 4, 'пять': 5, 'пяти': 5, 'шесть': 6, 'шести': 6, 'семь': 7, 'семи': 7, 'восемь': 8, 'девять': 9, 'десять': 10, 'десяти': 10, 'двенадцать': 12, 'четырнадцать': 14, 'пятнадцать': 15, 'двадцать': 20, 'тридцать': 30 };
  var N = '(\\d{1,3}|' + Object.keys(NUM).join('|') + ')';
  var U = '(дн(?:я|ей|ь)|день|сут(?:ки|ок)|недел(?:ю|и|ь|я)|месяц(?:а|ев)?|квартал(?:а|ов)?|год(?:а)?|лет)';
  var WDR = '(понедельник|вторник|сред[ау]|четверг|пятниц[ау]|суббот[ау]|воскресенье)';
  var WDP = '(понедельникам|вторникам|средам|четвергам|пятницам|субботам|воскресеньям)';
  var MR = '(январ[яь]|феврал[яь]|марта?|апрел[яь]|ма[яй]|июн[яь]|июл[яь]|августа?|сентябр[яь]|октябр[яь]|ноябр[яь]|декабр[яь])';
  var L = '(^|[^а-яёa-z0-9])', R = '(?=$|[^а-яёa-z0-9])';
  function toN(s) { s = s.toLowerCase(); return NUM[s] || parseInt(s, 10); }
  function unit(w) { w = w.toLowerCase(); return /^(дн|день|сут)/.test(w) ? ['d', 1] : /^нед/.test(w) ? ['w', 1] : /^мес/.test(w) ? ['m', 1] : /^кв/.test(w) ? ['m', 3] : ['y', 1]; }
  function wdn(w) { return ['вос', 'пон', 'вто', 'сре', 'чет', 'пят', 'суб'].indexOf(w.toLowerCase().slice(0, 3)); }
  function mon(w) { return ['янв', 'фев', 'мар', 'апр', 'ма', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'].findIndex(function (x) { return w.toLowerCase().indexOf(x) === 0; }) + 1; }
  function nextWd(t, n) { var k = (n - wday(t) + 7) % 7; return fromNum(num(t) + k); }
  function monthDay(t, d) { var a = parts(t), r = iso(a.y, a.m, Math.min(d, dim(a.y, a.m))); return diff(r, t) < 0 ? add(iso(a.y, a.m, 1), 1, 'm', d) : r; }
  var AREA = [
    ['work', /(отч[её]т|налог|деклар|акт(ы|ов|а)?(?![а-яё])|сч[её]т(а|ов)?(-|\s|$)|зарплат|договор|решени|протокол|клиент|начальник|совещан|выписк|накладн|работ(а|е|у|ы)?(?![а-яё])|квартальн|письмо|реестр)/i],
    ['health', /(врач|стоматолог|дантист|дентист|зуб|таблет|лекарств|витамин|анализ|приви|линз|поликлиник|массаж|тренировк|осмотр|рецепт)/i],
    ['home', /(бель|пылесос|фильтр|цвет|полить|убра|уборк|помыть|вымыть|мусор|стир|постир|посуд|окн|холодильник|кварти|дом(а|у)?(?![а-яё])|лоток|корм|сч[её]тчик|плит|ванн|полотен|купить|тряпк)/i]
  ];
  function guessArea(s) { for (var i = 0; i < AREA.length; i++) if (AREA[i][1].test(s)) return AREA[i][0]; return null; }

  /* «Менять бельё каждые 2 недели», «стоматолог раз в полгода, предупредить за 2 недели»,
     «сдать отчёт 25 января в 15:00». Возвращает то, что понял; чего не понял, оставляет в названии. */
  function parse(text, now) {
    var s = ' ' + String(text || '').replace(/\s+/g, ' ').trim() + ' ', r = { kind: null };
    function take(re, fn) {
      var m = new RegExp(L + re + R, 'i').exec(s); if (!m) return false;
      if (fn(m) === false) return false;
      s = s.slice(0, m.index) + m[1] + ' ' + s.slice(m.index + m[0].length); return true;
    }
    function rep(n, u, plan) { if (!(n > 0 && n < 400)) return false; r.kind = 'repeat'; r.every = n; r.unit = u; if (plan) r.mode = 'plan'; }
    // предупредить заранее
    var W = '(?:и\\s+)?(?:(?:предупред\\S*|напомн\\S*|предупрежд\\S*|сказать)\\s+(?:мне\\s+|меня\\s+)?(?:об этом\\s+)?(?:заранее\\s+)?|заранее\\s+)за\\s+';
    take(W + N + '\\s+' + U, function (m) { var u = unit(m[3]); r.lead = toN(m[2]) * (u[0] === 'd' ? 1 : u[0] === 'w' ? 7 : u[0] === 'm' ? 30 * u[1] : 365); }) ||
      take(W + '(день|сутки|неделю|месяц)', function (m) { r.lead = { 'д': 1, 'с': 1, 'н': 7, 'м': 30 }[m[2][0].toLowerCase()]; });
    if (r.lead > 90) r.lead = 90;
    // повторы
    var K = 'кажд(?:ый|ую|ое|ые|ого)\\s+', ok =
      take('(?:раз\\s+в|кажд(?:ые|ый|ую)|один\\s+раз\\s+в)\\s+(полгода|пол\\s+года|полугоди[ея])', function () { rep(6, 'm'); }) ||
      take('(' + N + '|дважды|трижды)\\s*раза?\\s+в\\s+(день|неделю|месяц|квартал|год)', function (m) {
        var n = toN(m[2]) || 1, w = m[4].toLowerCase(); if (n === 1) { var u = unit(w); return rep(u[1], u[0]); }
        if (w === 'день') return false;                                  // несколько раз в день здесь не умеем
        if (w === 'год' && 12 % n === 0) return rep(12 / n, 'm'); if (w === 'квартал' && n === 3) return rep(1, 'm');
        return rep(Math.max(1, Math.round({ 'неделю': 7, 'месяц': 30, 'квартал': 91, 'год': 365 }[w] / n)), 'd');
      }) ||
      take('(?:раз\\s+в|кажд(?:ые|ый|ую|ое))\\s+' + N + '\\s+' + U, function (m) { var u = unit(m[3]); return rep(toN(m[2]) * u[1], u[0]); }) ||
      take('(?:' + K + '|по\\s+)' + '(?:' + WDR + '|' + WDP + ')', function (m) { var d = wdn(m[2] || m[3]); r.due = nextWd(now, d); return rep(1, 'w', true); }) ||
      take(K + '(\\d{1,2})(?:-?го|-?е)?\\s+числ[оа](?:\\s+месяца)?', function (m) { var d = +m[2]; if (d < 1 || d > 31) return false; r.due = monthDay(now, d); r.day = d; return rep(1, 'm', true); }) ||
      take('(\\d{1,2})(?:-?го)?\\s+числа\\s+каждого\\s+месяца', function (m) { var d = +m[2]; if (d < 1 || d > 31) return false; r.due = monthDay(now, d); r.day = d; return rep(1, 'm', true); }) ||
      take('через\\s+день', function () { return rep(2, 'd'); }) ||
      take('(?:' + K + '|раз\\s+в\\s+)' + '(день|сутки|неделю|месяц|квартал|год)', function (m) { var u = unit(m[2]); return rep(u[1], u[0]); }) ||
      take('(ежедневно|еженедельно|ежемесячно|ежеквартально|ежегодно)', function (m) { var u = { 'ежедн': [1, 'd'], 'ежене': [1, 'w'], 'ежеме': [1, 'm'], 'ежекв': [3, 'm'], 'ежего': [1, 'y'] }[m[2].toLowerCase().slice(0, 5)]; return rep(u[0], u[1]); });
    // время
    function tm(h, mi, half) { h = +h; mi = +(mi || 0); half = (half || '').toLowerCase(); if (/^(вечера|дня)/.test(half) && h < 12) h += 12; if (/^ночи/.test(half) && h === 12) h = 0; if (h > 23 || mi > 59) return false; r.time = p2(h) + ':' + p2(mi); }
    take('в\\s+(\\d{1,2})[:.](\\d\\d)(?!\\.\\d)(?:\\s+(утра|вечера|дня|ночи))?', function (m) { return tm(m[2], m[3], m[4]); }) ||
      take('в\\s+(\\d{1,2})(?:\\s+час(?:а|ов)?)?\\s+(утра|вечера|дня|ночи)', function (m) { return tm(m[2], 0, m[3]); }) ||
      take('в\\s+(\\d{1,2})\\s+час(?:а|ов)?', function (m) { return tm(m[2], 0); });
    // дата
    var P = '(?:(?:до|к|на|с|со|от|в)\\s+)?', got =
      take(P + '(\\d{1,2})(?:-?го|-?е)?\\s+' + MR + '(?:\\s+(20\\d\\d)(?:\\s*(?:года|г))?)?', function (m) {
        var d = +m[2], k = mon(m[3]), a = parts(now), y = m[4] ? +m[4] : a.y; if (d < 1 || d > dim(y, k)) return false;
        r.due = iso(y, k, d); if (!m[4] && diff(r.due, now) < 0) r.due = add(r.due, 1, 'y');
      }) ||
      take(P + '(\\d{1,2})\\.(\\d{1,2})(?:\\.(20\\d\\d|\\d\\d))?', function (m) {
        var a = parts(now), y = m[4] ? (m[4].length === 2 ? 2000 + +m[4] : +m[4]) : a.y, k = +m[3], d = +m[2]; if (k < 1 || k > 12 || d < 1 || d > dim(y, k)) return false;
        r.due = iso(y, k, d); if (!m[4] && diff(r.due, now) < 0) r.due = add(r.due, 1, 'y');
      }) ||
      take('(послезавтра|завтра|сегодня)', function (m) { r.due = fromNum(num(now) + { 'пос': 2, 'зав': 1, 'сег': 0 }[m[2].toLowerCase().slice(0, 3)]); }) ||
      take('через\\s+' + N + '\\s+' + U, function (m) { var u = unit(m[3]); r.due = add(now, toN(m[2]) * u[1], u[0]); }) ||
      take('через\\s+(полгода|неделю|месяц|год)', function (m) { var w = m[2].toLowerCase(); r.due = w === 'полгода' ? add(now, 6, 'm') : add(now, 1, unit(w)[0]); }) ||
      (r.due ? false : take('(?:в|во|до|к|на|с)\\s+(?:(?:этот|эту|следующ(?:ий|ую|ее))\\s+)?' + WDR, function (m) { var d = nextWd(now, wdn(m[2])); r.due = d === now ? add(d, 1, 'w') : d; })) ||
      (r.due ? false : take(P + '(\\d{1,2})(?:-?го)?\\s+числа?', function (m) { var d = +m[2]; if (d < 1 || d > 31) return false; r.due = monthDay(now, d); }));
    if (ok && got && !r.mode && (r.unit === 'm' || r.unit === 'y')) r.mode = 'plan';
    if (!ok) { r.kind = r.due || r.time ? 'once' : null; if (!r.due && r.time) r.due = now; }
    // название
    s = s.replace(/\s+([,.;:!?])/g, '$1').replace(/[\s,;.:]+$/, '').replace(/^[\s,;.:]+/, '')
      .replace(/^(?:(?:мне|меня)\s+)?(?:напомни(?:ть|те)?(?:\s+мне)?|нужно(?:\s+будет)?|надо(?:\s+будет)?|не\s+забыть)\s+(?:мне\s+)?(?:(?:о|об|про)\s+)?(?=\S)/i, '')
      .replace(/(?:\s|,)+(?:и|на|в|до|к|с)$/i, '').replace(/\s*,\s*,+\s*/g, ', ').replace(/\s+/g, ' ').trim();
    r.title = s ? s[0].toUpperCase() + s.slice(1) : '';
    r.area = guessArea(text || '');
    r.book = !!(r.lead && /(врач|стоматолог|дантист|дентист|запис|мастер|парикмахер|техосмотр|осмотр|при[её]м)/i.test(text));
    if (r.kind === 'repeat' && !r.mode) r.mode = r.area === 'work' ? 'plan' : 'done';
    return r;
  }

  // ---------- новое дело и проверка чужих данных ----------
  function make(o, now) {
    var t = { id: o.id || Math.random().toString(36).slice(2, 10) + Date.now().toString(36), title: String(o.title || '').trim().slice(0, 200), note: String(o.note || '').slice(0, 4000), area: o.area || 'other', kind: o.kind || 'free', created: isDate(o.created) ? o.created : now, log: (o.log || []).filter(isDate).slice(-60) };
    if (['home', 'health', 'work', 'other'].indexOf(t.area) < 0) t.area = 'other';
    if (['repeat', 'once', 'free'].indexOf(t.kind) < 0) t.kind = 'free';
    if (t.kind === 'repeat') {
      t.every = Math.max(1, Math.min(400, Math.round(+o.every) || 1)); t.unit = ['d', 'w', 'm', 'y'].indexOf(o.unit) < 0 ? 'd' : o.unit; t.mode = o.mode === 'plan' ? 'plan' : 'done';
      t.due = isDate(o.due) ? o.due : now; t.anchor = isDate(o.anchor) ? o.anchor : t.due; t.paused = !!o.paused;
    } else if (t.kind === 'once') t.due = isDate(o.due) ? o.due : now;
    if (t.kind !== 'repeat' && isDate(o.done)) t.done = o.done;
    if (t.kind !== 'free') {
      if (isTime(o.time)) t.time = o.time;
      t.lead = Math.max(0, Math.min(90, Math.round(+o.lead) || 0)); t.book = !!(o.book && t.lead); t.seen = !!o.seen; t.booked = !!o.booked;
      t.snooze = isDate(o.snooze) ? o.snooze : null; if (t.booked && isTime(o.bookTime)) t.bookTime = o.bookTime;
    }
    return t;
  }

  return { add: add, diff: diff, today: today, at: at, wday: wday, WD: WD, MON: MON, parts: parts, isDate: isDate, isTime: isTime, plural: plural, days: days, dateText: dateText, when: when, everyText: everyText, leadText: leadText, eff: eff, last: last, open: open, next: next, state: state, progress: progress, complete: complete, skip: skip, snooze: snooze, book: book, timeOf: timeOf, board: board, digest: digest, wakes: wakes, parse: parse, make: make, copy: copy, order: order };
})();

const BOX = 'pora-app-0.2', DATA = 'pora-data';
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
