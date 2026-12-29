/* «Пора»: экран. Дела лежат в localStorage этого телефона, копия для уведомлений в Cache Storage. */
(function () {
  'use strict';
  var KEY = 'pora-state', KKEY = 'pora-key', SKEY = 'pora-sync', DATA = 'pora-data', VER = '@@VER@@';
  var AREAS = [['home', 'Дом'], ['health', 'Здоровье'], ['work', 'Работа'], ['other', 'Другое']];
  var $ = function (s) { return document.querySelector(s); }, main = $('#main'), sheet = $('#sheet'), toastEl = $('#toast');
  var IDEAS = ['Сменить постельное бельё раз в 2 недели', 'Почистить пылесос раз в неделю', 'Полить цветы каждые 3 дня', 'Сменить зубную щётку раз в квартал', 'Осмотр у стоматолога раз в полгода, предупредить за 2 недели', 'Передать показания счётчиков каждое 20 число', 'Сдать отчёт раз в квартал, предупредить за неделю'];
  var st = load(), tab = 'today', filt = 'all', f = null, undo = null, shownDay = null, reg = null, installEvt = null;

  // ---------- хранение ----------
  function fresh() { return { v: 1, tasks: [], set: { time: '10:00', eve: false, eveTime: '20:00', url: '', push: false, copyAt: null } }; }
  function clean(o) {
    var s = fresh(), n = Pora.today();
    if (!o || !Array.isArray(o.tasks)) throw new Error('не та копия');
    s.tasks = o.tasks.filter(function (t) { return t && t.title; }).map(function (t) { var r = Pora.make(t, n); if (t.prev) r.prev = t.prev; return r; });
    var q = o.set || {};
    if (Pora.isTime(q.time)) s.set.time = q.time; if (Pora.isTime(q.eveTime)) s.set.eveTime = q.eveTime; s.set.eve = !!q.eve;
    if (goodUrl(q.url)) s.set.url = q.url; s.set.push = !!q.push; if (Pora.isDate(q.copyAt)) s.set.copyAt = q.copyAt;
    return s;
  }
  function load() { try { var r = localStorage.getItem(KEY); return r ? clean(JSON.parse(r)) : fresh(); } catch (e) { return fresh(); } }
  function save() {
    var s = JSON.stringify(st), ok = true;
    try { localStorage.setItem(KEY, s); } catch (e) { ok = false; say('Не получилось сохранить: в телефоне нет места'); }
    mirror(s); badge(); syncSoon(); return ok;
  }
  // Копия для уведомлений: в фоне айфон не даёт читать localStorage.
  function mirror(s) { if (window.caches) caches.open(DATA).then(function (c) { return c.put('state', new Response(s)); }).catch(function () {}); }
  async function rescue() {                                              // основное хранилище пусто, а копия цела
    if (st.tasks.length || !window.caches) return;
    try { if (localStorage.getItem(KEY)) return; var r = await (await caches.open(DATA)).match('state'); if (r) { st = clean(await r.json()); save(); render(); } } catch (e) {}
  }

  // ---------- мелочи ----------
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }
  function byId(id) { return st.tasks.find(function (t) { return t.id === id; }); }
  function put(t) { var i = st.tasks.findIndex(function (x) { return x.id === t.id; }); if (i < 0) st.tasks.push(t); else st.tasks[i] = t; }
  function areaName(a) { return AREAS.find(function (x) { return x[0] === a; })[1]; }
  function goodUrl(u) { return typeof u === 'string' && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u); }
  function standalone() { return navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches); }
  function iphone() { return /iPhone|iPad|iPod/.test(navigator.userAgent); }
  function say(text, undoFn) {
    clearTimeout(say.t); undo = undoFn || null;
    toastEl.innerHTML = '<span>' + esc(text) + '</span>' + (undo ? '<button data-act="undo">Вернуть</button>' : ''); toastEl.hidden = false;
    say.t = setTimeout(function () { toastEl.hidden = true; undo = null; }, undo ? 7000 : 4000);
  }
  function badge() { var n = Pora.board(st.tasks, Pora.today()).due.length; try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(function () {}); } catch (e) {} }

  // ---------- список ----------
  function ring(t, now, done) {
    var p = done ? 1 : t.kind === 'free' ? 0 : Pora.progress(t, now), L = 75.4;
    return '<button class="ring" data-act="' + (done ? 'undone' : 'done') + '" data-id="' + esc(t.id) + '" aria-label="' + (done ? 'Вернуть: ' : 'Сделано: ') + esc(t.title) + '"><svg viewBox="0 0 30 30" aria-hidden="true"><circle class="bg" cx="15" cy="15" r="12"/><circle class="fg" cx="15" cy="15" r="12" stroke-dasharray="' + (p * L).toFixed(1) + ' 100"' + (p ? '' : ' stroke="none"') + '/><path class="ck" d="M9.8 15.4l3.6 3.6 6.8-7.4"/></svg></button>';
  }
  function rhythm(t) { return t.kind === 'repeat' ? cap(Pora.everyText(t.every, t.unit)) : t.kind === 'once' ? 'Один раз' : 'Без срока'; }
  function right(t, now) {
    var s = Pora.state(t, now), h = Pora.timeOf(t);
    if (s.kind === 'over') return '<span class="r ov">ждёт ' + Pora.days(-s.days) + '</span>';
    if (s.kind === 'today') return h ? '<span class="r tm">' + h + '</span>' : '';
    if (s.days > 0) return '<span class="r">' + esc(Pora.when(s.date, now)) + (h ? '<br>' + h : '') + '</span>';
    return '';
  }
  function row(t, now, done) {
    var l = Pora.last(t), sub = rhythm(t) + (!done && t.kind === 'repeat' && l ? ', прошлый раз ' + Pora.when(l, now) : '');
    if (t.booked) sub = 'Вы записаны'; if (t.paused) sub = 'На паузе';
    return '<li class="row ' + t.area + (done ? ' ok' : '') + '">' + ring(t, now, done) + '<button class="body" data-act="open" data-id="' + esc(t.id) + '"><span class="txt"><b>' + esc(t.title) + '</b><span>' + esc(sub) + '</span>' + (t.note && !done ? '<span class="nt">' + esc(t.note) + '</span>' : '') + '</span>' + (done || t.paused ? '' : right(t, now)) + '</button></li>';
  }
  function group(title, a, now, done) { return a.length ? '<h2>' + title + '</h2><ul class="card">' + a.map(function (t) { return row(t, now, done); }).join('') + '</ul>' : ''; }
  function leads(a, now) {
    return a.length ? '<h2>Заранее</h2><ul class="card">' + a.map(function (t) {
      var d = Pora.state(t, now);
      return '<li class="lead"><b>' + esc((t.book ? 'Пора записаться: ' : '') + t.title) + '</b><p>Срок ' + esc(Pora.when(d.date, now)) + ', осталось ' + Pora.days(d.days) + '</p><div class="btns">' +
        (t.book ? '<button class="b k" data-act="book" data-id="' + esc(t.id) + '">Запись есть</button>' : '') + '<button class="b" data-act="seen" data-id="' + esc(t.id) + '">' + (t.book ? 'Не нужно' : 'Понятно') + '</button><button class="b" data-act="open" data-id="' + esc(t.id) + '">Открыть</button></div></li>';
    }).join('') + '</ul>' : '';
  }
  function installTip() {
    if (standalone() || !iphone()) return '';
    return '<section class="tip"><b>Сначала поставьте иконку</b><p>У иконки своя память. Дела, записанные здесь, в браузере, в неё не попадут.</p><ol><li>Нажмите «Поделиться» внизу экрана. Если её нет, она под кнопкой с тремя точками.</li><li>Выберите «На экран „Домой“» и «Добавить».</li><li>Откройте «Пора» с экрана телефона.</li></ol></section>';
  }
  function ideas() {
    return '<h2>Начните с готового или нажмите плюс</h2><div class="card">' + IDEAS.map(function (x, i) {
      var p = Pora.parse(x, Pora.today()); return st.tasks.some(function (t) { return t.title === p.title; }) ? '' : '<button class="ex" data-act="idea" data-i="' + i + '"><div><b>' + esc(p.title) + '</b><span>' + esc(cap(Pora.everyText(p.every, p.unit))) + (p.lead ? ', предупредит заранее' : '') + '</span></div><i>Добавить</i></button>';
    }).join('') + '</div>';
  }
  // Просим о копии не раньше чем через неделю после первого дела и потом раз в месяц.
  function copyDue(now) { return st.set.copyAt ? Pora.diff(now, st.set.copyAt) > 30 : st.tasks.length >= 3 && st.tasks.some(function (t) { return Pora.diff(now, t.created) >= 7; }); }
  function render() {
    var now = Pora.today(), b = Pora.board(st.tasks, now), h = '';
    shownDay = now;
    $('#date').textContent = Pora.WD[Pora.wday(now)] + ', ' + Pora.dateText(now);
    $('#h').textContent = tab === 'today' ? 'Сегодня' : 'Все дела';
    $('#t1').setAttribute('aria-current', tab === 'today' ? 'page' : 'false'); $('#t2').setAttribute('aria-current', tab === 'all' ? 'page' : 'false');
    $('#cnt').hidden = !b.due.length; $('#cnt').textContent = b.due.length;
    $('#gdot').hidden = !(st.set.push && lost);
    if (tab === 'today') {
      h = installTip();
      if (!st.tasks.length) h += '<section class="card nil"><b>Пока пусто</b><p>Скажите или напишите одной фразой, программа сама поймёт, как часто напоминать.</p></section>' + ideas();
      else {
        h += b.due.length ? group('Пора сделать', b.due, now) : '';
        if (!b.due.length) {
          var nx = st.tasks.filter(function (t) { return Pora.open(t) && Pora.eff(t); }).sort(Pora.order)[0];
          h += '<section class="card nil"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M7.8 12.4l2.9 2.9 5.6-6.2"/></svg><b>На сегодня всё</b><p>' + (nx ? 'Следующее: ' + esc(nx.title) + ', ' + esc(Pora.when(Pora.eff(nx), now)) : 'Дел со сроком нет') + '</p></section>';
        }
        h += leads(b.lead, now) + group('Ближайшая неделя', b.soon, now) + group('Без срока', b.free.filter(function (t) { return Pora.last(t) !== now; }), now) + group('Сделано сегодня', b.done, now, true);
        if (st.tasks.length < 3) h += ideas();
        if (copyDue(now)) h += '<section class="tip gap"><b>Сохраните копию дел</b><p>Дела есть только в этом телефоне. Если он потеряется, вернуть их можно будет только из копии.</p><button class="b" data-act="export">Сохранить копию</button></section>';
      }
    } else {
      var a = st.tasks.filter(function (t) { return filt === 'all' || t.area === filt; });
      h = '<div class="chips scr">' + [['all', 'Все']].concat(AREAS).map(function (x) { return '<button class="c" data-act="filt" data-v="' + x[0] + '" aria-pressed="' + (filt === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div>';
      var act = a.filter(function (t) { return Pora.open(t); });
      h += group('Повторяются', act.filter(function (t) { return t.kind === 'repeat'; }).sort(Pora.order), now) + group('Один раз', act.filter(function (t) { return t.kind === 'once'; }).sort(Pora.order), now) +
        group('Без срока', act.filter(function (t) { return t.kind === 'free'; }), now) + group('На паузе', a.filter(function (t) { return t.paused; }), now) +
        group('Сделанные разовые', a.filter(function (t) { return t.kind !== 'repeat' && t.done; }).sort(function (x, y) { return x.done < y.done ? 1 : -1; }).slice(0, 30), now, true);
      if (!a.length) h += '<section class="card nil gap"><b>Здесь пока пусто</b><p>Нажмите плюс, чтобы записать дело.</p></section>';
      else h += '<p class="fine">Кольцо слева заполняется, пока идёт время до срока. Полное кольцо значит, что пора.</p>';
    }
    main.innerHTML = h;
  }

  // ---------- действия с делами ----------
  function finish(id, on) {
    var t = byId(id); if (!t) return;
    var old = Pora.copy(t), n = Pora.complete(t, on); n.prev = { due: t.due || null, snooze: t.snooze || null, seen: !!t.seen, booked: !!t.booked, bookTime: t.bookTime || null }; put(n); save();
    say(n.kind === 'repeat' ? 'Сделано. Следующий раз ' + Pora.when(n.due, Pora.today()) : 'Сделано', function () { put(old); save(); render(); });
  }
  function unfinish(id) {
    var t = byId(id); if (!t) return; var n = Pora.copy(t), p = n.prev; n.log.pop(); delete n.done;
    if (p) { if (p.due) n.due = p.due; n.snooze = p.snooze; n.seen = p.seen; n.booked = p.booked; if (p.bookTime) n.bookTime = p.bookTime; delete n.prev; } put(n); save(); render();
  }
  function change(id, fn, text) { var t = byId(id), old = Pora.copy(t); put(fn(t)); save(); close(); render(); say(text(byId(id)), function () { put(old); save(); render(); }); }

  // ---------- листы ----------
  function openSheet(html) { sheet.innerHTML = html; sheet.hidden = false; sheet.scrollTop = 0; document.body.classList.add('lock'); }
  function close() { sheet.hidden = true; sheet.innerHTML = ''; f = null; document.body.classList.remove('lock'); }
  function bar(l, title, r) { return '<div class="in bar"><button data-act="close">' + l + '</button><b>' + title + '</b>' + (r || '<span style="width:72px"></span>') + '</div>'; }
  function chips(name, arr, val) { return '<div class="chips">' + arr.map(function (x) { return '<button class="c" data-act="set" data-k="' + name + '" data-v="' + x[0] + '" aria-pressed="' + (String(val) === String(x[0])) + '">' + x[1] + '</button>'; }).join('') + '</div>'; }

  function detail(id) {
    var t = byId(id), now = Pora.today(); if (!t) return;
    var s = Pora.state(t, now), h = Pora.timeOf(t), i = '<button data-act="edit" data-id="' + esc(id) + '">Изменить</button>';
    var line = s.kind === 'over' ? 'Срок был ' + Pora.when(s.date, now) + ', ждёт ' + Pora.days(-s.days) : s.days !== null ? cap(Pora.when(s.date, now)) + (h ? ' в ' + h : '') + (s.days > 6 ? ', через ' + Pora.days(s.days) : '') : t.done ? 'Сделано ' + Pora.when(t.done, now) : t.paused ? 'На паузе, не напоминает' : 'Без срока';
    var b = function (act, text, cls, v) { return '<button class="b ' + (cls || '') + '" data-act="' + act + '" data-id="' + esc(id) + '"' + (v ? ' data-v="' + v + '"' : '') + '>' + text + '</button>'; };
    var html = bar('Закрыть', '', i) + '<div class="in ' + t.area + '" style="--c:var(--' + t.area + ')"><section class="dt"><p class="a">' + areaName(t.area) + '</p><h3>' + esc(t.title) + '</h3><p class="s">' + esc(line) + '</p><p class="s">' + esc(rhythm(t)) + (t.kind === 'repeat' ? (t.mode === 'plan' ? ', по календарю' : ', от дня, когда сделали') : '') + (t.lead ? '. Предупредит за ' + Pora.leadText(t.lead) : '') + '</p>' +
      (s.days !== null && t.kind === 'repeat' ? '<div class="bd"><i style="width:' + Math.round(Pora.progress(t, now) * 100) + '%"></i></div>' : '') + (t.note ? '<p class="n">' + esc(t.note) + '</p>' : '') + '</section>';
    if (Pora.open(t)) {
      html += '<div class="gap">' + b('done2', 'Сделано', 'go w', now) + '</div>';
      if (t.kind === 'repeat') html += '<div class="btns gap">' + b('done2', 'Сделано вчера', '', Pora.add(now, -1, 'd')) + (t.book && !t.booked ? b('book', 'Запись есть') : '') + b('skip', 'Пропустить этот раз') + '</div>';
      if (t.kind !== 'free') html += '<h2>Перенести</h2><div class="grid">' + b('snooze', 'На завтра', '', Pora.add(now, 1, 'd')) + b('snooze', 'На 3 дня', '', Pora.add(now, 3, 'd')) + b('snooze', 'На неделю', '', Pora.add(now, 1, 'w')) + '</div>';
    }
    if (t.log && t.log.length) html += '<p class="hist">Делали: ' + esc(t.log.slice(-6).reverse().map(function (d) { return Pora.when(d, now); }).join(', ')) + (t.log.length > 6 ? ' и раньше, всего ' + t.log.length : '') + '</p>';
    html += '<div class="btns gap">' + (t.kind === 'repeat' ? b('pause', t.paused ? 'Снять с паузы' : 'Поставить на паузу') : '') + b('del', 'Удалить', 'red') + '</div></div>';
    openSheet(html);
  }

  function form(id, text) {
    var now = Pora.today(), t = id ? byId(id) : null;
    f = t ? { id: id, text: t.title, note: t.note, area: t.area, kind: t.kind, every: t.every || 1, unit: t.unit || 'w', mode: t.mode || 'done', due: Pora.eff(t) || now, due0: Pora.eff(t) || now, time: t.time || '', lead: t.lead || 0, book: !!t.book, own: { all: true } }
      : { id: null, text: text || '', note: '', area: 'other', kind: 'free', every: 1, unit: 'w', mode: 'done', due: now, time: '', lead: 0, book: false, own: {} };
    openSheet(bar('Отмена', t ? 'Изменить' : 'Новое дело', '<button class="k" data-act="save" id="sv">Готово</button>') + '<div class="in"><textarea class="big" id="tx" rows="2" enterkeyhint="done" autocapitalize="sentences" aria-label="Что нужно сделать" placeholder="Например: полить цветы каждые 3 дня"></textarea><p class="und" id="un"></p><div id="fx"></div></div>');
    $('#tx').value = f.text; read(); fields();
    if (!t) $('#tx').focus();
  }
  // Разбираем фразу на лету. То, что человек уже выбрал руками, не трогаем.
  function read() {
    f.text = $('#tx').value;
    if (f.id) { f.title = f.text.trim(); return head(); }
    var p = Pora.parse(f.text, Pora.today()), o = f.own; f.title = p.title;
    if (!o.kind) f.kind = p.kind || 'free';
    if (!o.every) { f.every = p.every || 1; f.unit = p.unit || 'w'; }
    if (!o.area) f.area = p.area || 'other';
    if (!o.mode) f.mode = p.mode || (f.area === 'work' ? 'plan' : 'done');
        if (!o.time) f.time = p.time || '';
    if (!o.lead) { f.lead = p.lead || 0; f.book = !!p.book; }
    if (!o.due) f.due = p.due || (f.kind === 'repeat' ? Pora.add(Pora.today(), f.lead, 'd') : Pora.today());   // с предупреждением: чтобы было когда предупредить
    head();
  }
  function head() {
    var now = Pora.today(), s;
    if (!f.title) s = f.id ? 'Напишите, что нужно сделать' : 'Можно надиктовать одной фразой: что, как часто и во сколько';
    else {
      s = f.kind === 'repeat' ? cap(Pora.everyText(f.every, f.unit)) + ', ближайший раз ' + Pora.when(f.due, now) : f.kind === 'once' ? 'Один раз, ' + Pora.when(f.due, now) : 'Без срока, просто заметка';
      if (f.kind !== 'free' && f.time) s += ' в ' + f.time;
      if (f.kind !== 'free' && f.lead) s += '. Предупрежу за ' + Pora.leadText(f.lead);
      s = '<b>' + esc(f.title) + '</b><br>' + esc(s);
    }
    $('#un').innerHTML = s; $('#sv').disabled = !f.title;
  }
  function fields() {
    var now = Pora.today(), h = '<fieldset><legend>Когда</legend><div class="seg">' + [['repeat', 'Повторять'], ['once', 'Один раз'], ['free', 'Без срока']].map(function (x) { return '<button data-act="set" data-k="kind" data-v="' + x[0] + '" aria-pressed="' + (f.kind === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div></fieldset>';
    if (f.kind === 'repeat') {
      h += '<fieldset>' + chips('per', [['1d', 'Каждый день'], ['2d', 'Через день'], ['1w', 'Неделя'], ['2w', '2 недели'], ['1m', 'Месяц'], ['3m', 'Квартал'], ['6m', 'Полгода'], ['1y', 'Год']], f.every + f.unit) + '</fieldset><div class="card gap"><label class="ln"><span>Или каждые</span><input type="number" inputmode="numeric" min="1" max="400" id="ev" value="' + f.every + '"><select id="ut" aria-label="Дней, недель, месяцев или лет">' + [['d', 'дн.'], ['w', 'нед.'], ['m', 'мес.'], ['y', 'г.']].map(function (x) { return '<option value="' + x[0] + '"' + (f.unit === x[0] ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label><label class="ln"><span>Ближайший раз</span><input type="date" id="du" value="' + f.due + '"></label></div>' +
        '<fieldset><legend>Следующий раз считать</legend><div class="card" role="radiogroup"><button class="opt" role="radio" data-act="set" data-k="mode" data-v="done" aria-checked="' + (f.mode === 'done') + '"><i></i><div><b>От дня, когда сделали</b><span>Для дома: сделали позже, и следующий раз сдвинулся</span></div></button><button class="opt" role="radio" data-act="set" data-k="mode" data-v="plan" aria-checked="' + (f.mode === 'plan') + '"><i></i><div><b>По календарю</b><span>Для отчётов: срок стоит, даже если сделали позже</span></div></button></div></fieldset>';
    } else if (f.kind === 'once') h += '<fieldset>' + chips('due', [[now, 'Сегодня'], [Pora.add(now, 1, 'd'), 'Завтра'], [Pora.add(now, 1, 'w'), 'Через неделю']], f.due) + '</fieldset><div class="card gap"><label class="ln"><span>Дата</span><input type="date" id="du" value="' + f.due + '"></label></div>';
    if (f.kind !== 'free') h += '<div class="card gap"><label class="ln"><span>Напомнить в<small>' + (f.time ? 'Отдельно, в это время' : 'Вместе со всеми, в ' + st.set.time) + '</small></span><input type="time" id="tm" value="' + f.time + '"></label></div>' +
      '<fieldset><legend>Предупредить заранее</legend>' + chips('lead', [[0, 'Нет'], [1, 'За день'], [3, 'За 3 дня'], [7, 'За неделю'], [14, 'За 2 недели'], [30, 'За месяц']], f.lead) + '</fieldset>' + (f.lead ? '<div class="card gap"><div class="ln"><span>Нужно записываться<small>Напомню записаться и спрошу, на какой день</small></span><button class="sw" role="switch" aria-label="Нужно записываться" data-act="set" data-k="book" aria-checked="' + f.book + '"></button></div></div>' : '');
    h += '<fieldset><legend>Где</legend>' + chips('area', AREAS, f.area) + '</fieldset><fieldset><legend>Комментарий</legend><textarea class="no" id="nt" aria-label="Комментарий" placeholder="Что именно сделать, от какого числа, для кого">' + esc(f.note) + '</textarea></fieldset>';
    $('#fx').innerHTML = h;
  }
  function setField(k, v) {
    f.own[k] = true;
    if (k === 'per') { f.every = parseInt(v, 10); f.unit = v.slice(-1); f.own.every = true; }
    else if (k === 'lead') f.lead = +v; else if (k === 'book') { f.book = !f.book; f.own.lead = true; }
    else if (k === 'kind') { f.kind = v; f.own.kind = true; } else f[k] = v;
    head(); fields();
  }
  function store() {
    if (f.id === null) read(); else f.title = $('#tx').value.trim();
    if (!f.title) return;
    if ($('#nt')) f.note = $('#nt').value.trim();
    var now = Pora.today(), old = f.id ? byId(f.id) : null, o = { title: f.title, note: f.note, area: f.area, kind: f.kind, every: f.every, unit: f.unit, mode: f.mode, due: f.due, time: f.time, lead: f.lead, book: f.book };
    if (old) {
      o.id = old.id; o.created = old.created; o.log = old.log; o.paused = old.paused;
      if (old.kind === f.kind && f.due === f.due0) { o.due = old.due; o.anchor = old.anchor; o.snooze = old.snooze; o.booked = old.booked; o.bookTime = old.bookTime; o.seen = old.seen && old.lead === f.lead; }
      if (old.done && f.due === f.due0) o.done = old.done;
    }
    var t = Pora.make(o, now), had = f.id; put(t); save(); close(); render();
    var e = Pora.eff(t); say(had ? 'Сохранено' : e ? 'Записано: ' + Pora.when(e, now) : 'Записано');
    if (!had && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  }
  function booking(id) {
    var t = byId(id);
    openSheet(bar('Отмена', 'Запись') + '<div class="in"><section class="dt"><h3>' + esc(t.title) + '</h3><p class="s">На какой день запись?</p></section><div class="card gap"><label class="ln"><span>Дата</span><input type="date" id="bd" value="' + Pora.eff(t) + '"></label><label class="ln"><span>Время</span><input type="time" id="bt" value=""></label></div><button class="b go w gap" data-act="bookok" data-id="' + esc(id) + '">Запомнить</button><p class="fine">В этот день утром придёт напоминание, а если указать время, то и в этот час.</p></div>');
  }

  // ---------- уведомления ----------
  var lost = false, sub = null, busy = false, syncInfo = {};
  try { syncInfo = JSON.parse(localStorage.getItem(SKEY) || '{}'); } catch (e) {}
  function can() { return !!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window); }
  async function key() { var k = null; try { k = JSON.parse(localStorage.getItem(KKEY)); } catch (e) {} if (!k || !k.jwk) { k = await PoraPush.newKey(); localStorage.setItem(KKEY, JSON.stringify(k)); } return k; }
  async function subscribe() { var k = await key(); sub = await reg.pushManager.getSubscription(); if (sub && sub.options && sub.options.applicationServerKey && PoraPush.b64u(sub.options.applicationServerKey) !== k.pub) { await sub.unsubscribe(); sub = null; } if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: PoraPush.un(k.pub) }); return sub; }
  async function post(o) { var r = await fetch(st.set.url, { method: 'POST', body: JSON.stringify(o), keepalive: true, credentials: 'omit' }); return r.json(); }
  function pageUrl() { return location.origin + location.pathname.replace(/[^/]*$/, ''); }
  function syncSoon() { clearTimeout(syncSoon.t); syncSoon.t = setTimeout(sync, 1200); }
  async function sync(force) {
    if (busy || !st.set.push || !goodUrl(st.set.url) || !sub) return false;
    var w = Pora.wakes(st.tasks, st.set, Date.now()), mark = sub.endpoint.slice(-24) + '|' + st.set.url.slice(-24) + '|' + w.slice(0, 40).join(), age = Date.now() - (syncInfo.at || 0);
    if (!force && syncInfo.ok && syncInfo.mark === mark && age < 5 * 864e5) return true;
    busy = true;
    try { var r = await post(await PoraPush.plan({ key: await key(), sub: sub.toJSON(), wakes: w, url: pageUrl() })); syncInfo = { ok: !!r.ok, at: Date.now(), mark: mark, n: w.length }; }
    catch (e) { syncInfo = { ok: false, at: syncInfo.at || 0 }; }
    busy = false; try { localStorage.setItem(SKEY, JSON.stringify(syncInfo)); } catch (e) {}
    var now = Pora.wakes(st.tasks, st.set, Date.now()).slice(0, 40).join(); if (syncInfo.ok && mark.slice(-now.length) !== now) syncSoon();
    return syncInfo.ok;
  }
  async function checkSub() {
    if (!st.set.push || !can() || !reg) return;
    try { if (Notification.permission === 'granted') { await subscribe(); lost = false; } else lost = true; } catch (e) { sub = null; lost = true; }
    $('#gdot').hidden = !lost; if (sub) sync();
  }
  async function turnOn() {
    try {
      var p = await Notification.requestPermission(); if (p !== 'granted') { say('Разрешение не дано. Включить его можно в настройках телефона: Уведомления, Пора'); return settings(); }
      reg = reg || await navigator.serviceWorker.ready; await subscribe(); st.set.push = true; lost = false; save(); await settings();
    } catch (e) { say('Не получилось включить: ' + (e && e.message || e)); }
  }
  async function connect() {
    var u = ($('#gu').value || '').trim(); if (!goodUrl(u)) return say('Адрес должен начинаться с https://script.google.com/macros/s/ и кончаться на /exec');
    st.set.url = u; save(); say('Проверяю связь'); var ok = await sync(true); await settings(); say(ok ? 'Будильник подключён' : 'Будильник не ответил. Проверьте адрес и что доступ открыт «Все»');
  }
  async function trial() {
    if (!goodUrl(st.set.url)) { var c = Pora.digest(st.tasks, Date.now()); await reg.showNotification(c.title, { body: c.body, tag: c.tag, icon: 'icon-180.png', lang: 'ru' }); return say('Так будет выглядеть уведомление'); }
    say('Посылаю сигнал. Закройте программу и подождите несколько секунд');
    try { var r = await post(await PoraPush.test({ key: await key(), sub: sub.toJSON(), url: pageUrl() })); if (!r.ok) say('Сигнал не прошёл, код ' + (r.code || r.error) + (r.why ? ' ' + r.why : '')); } catch (e) { say('Нет связи с будильником'); }
  }
  async function lastSignal() { try { var r = await (await caches.open(DATA)).match('signal'); return r ? +(await r.text()) : 0; } catch (e) { return 0; } }
  function clock(ms) { var d = new Date(ms); return Pora.when(Pora.today(ms), Pora.today()) + ' в ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }

  // ---------- настройки ----------
  var GUIDE = '<ol><li>На компьютере откройте script.google.com и нажмите «Новый проект».</li><li>Сотрите всё, что там есть, вставьте код и нажмите на дискету.</li><li>Справа вверху: «Начать развертывание», «Новое развертывание», тип «Веб-приложение».</li><li>«Запуск от имени»: от моего. «У кого есть доступ»: все. Нажмите «Развернуть» и разрешите доступ своему Google.</li><li>Скопируйте адрес веб-приложения и вставьте его ниже в телефоне.</li></ol>';
  async function settings() {
    var s = st.set, on = s.push && can() && window.Notification && Notification.permission === 'granted' && !lost, sig = await lastSignal(), n;
    if (!can()) n = '<b>Уведомления</b><p>' + (iphone() && !standalone() ? 'Заработают, когда откроете «Пора» с иконки на экране телефона.' : 'Этот браузер их не умеет. Нужен айфон с iOS 16.4 или новее, и открывать нужно с иконки.') + '</p>';
    else if (!on) n = '<b>Уведомления ' + (s.push ? 'отвалились' : 'выключены') + '</b><p>Если дело ждёт, а вы сегодня не заходили, телефон напомнит сам.</p><button class="b go" data-act="on">' + (s.push ? 'Включить снова' : 'Включить') + '</button>';
    else if (!goodUrl(s.url)) n = '<b>Остался один шаг</b><p>Айфон не даёт иконке будить себя самой. Нужен будильник в вашем Google: он бесплатный и ставится один раз. Названий дел он не видит, только время.</p>' + GUIDE + '<div class="btns gap"><button class="b k" data-act="code">Скопировать код</button><button class="b" data-act="trial">Показать пример</button></div><input class="gap" type="url" id="gu" aria-label="Адрес веб-приложения" placeholder="https://script.google.com/macros/s/…" autocomplete="off" autocapitalize="off" style="margin-top:14px"><button class="b go" data-act="connect">Подключить</button>';
    else n = '<b class="' + (syncInfo.ok ? 'good' : 'badt') + '">' + (syncInfo.ok ? 'Уведомления работают' : 'Будильник не отвечает') + '</b><p>' + (syncInfo.ok ? (sig ? 'Последнее пришло ' + clock(sig) + '.' : 'Ни одного ещё не приходило.') : 'Попробую ещё раз, когда откроете программу с интернетом.') + '</p><div class="btns"><button class="b" data-act="trial">Проверить сейчас</button><button class="b" data-act="unlink">Отключить</button></div>';
    openSheet(bar('Закрыть', 'Настройки') + '<div class="in"><section class="card st">' + n + '</section><div class="card gap"><label class="ln"><span>Напоминать в<small>Все дела дня одним уведомлением</small></span><input type="time" id="s1" value="' + s.time + '"></label><div class="ln"><span>Ещё раз вечером<small>Только если что-то не сделано</small></span><button class="sw" role="switch" aria-label="Ещё раз вечером" data-act="eve" aria-checked="' + s.eve + '"></button></div>' + (s.eve ? '<label class="ln"><span>Вечером в</span><input type="time" id="s2" value="' + s.eveTime + '"></label>' : '') + '</div>' +
      '<section class="card st gap"><b>Копия дел</b><p>' + (s.copyAt ? 'Последнюю сохранили ' + Pora.when(s.copyAt, Pora.today()) + '.' : 'Ещё не сохраняли.') + ' Пригодится, если смените телефон или удалите иконку.</p><div class="btns"><button class="b" data-act="export">Сохранить копию</button><button class="b" data-act="import">Вернуть из копии</button></div><input type="file" id="fl" accept=".json,application/json,text/plain" hidden></section>' +
      '<p class="fine">Дела и комментарии лежат только в этом телефоне' + (goodUrl(s.url) ? '. Будильнику уходит только время напоминаний и адрес телефона, без названий' : ' и никуда не отправляются') + '. Версия ' + VER + '.</p></div>');
  }
  async function exportAll() {
    var o = Pora.copy(st); o.tasks.forEach(function (t) { delete t.prev; }); o.app = 'pora';
    var text = JSON.stringify(o, null, 1), nm = 'pora-kopiya-' + Pora.today() + '.json', ok = false;
    try {
      var file = new File([text], nm, { type: 'application/json' });
      if (navigator.canShare && !navigator.canShare({ files: [file] })) file = new File([text], nm.replace('.json', '.txt'), { type: 'text/plain' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); ok = true; }
      else { var a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2e4); ok = true; }
    } catch (e) { if (e && e.name === 'AbortError') return; say('Не получилось сохранить копию'); }
    if (ok) { st.set.copyAt = Pora.today(); save(); render(); if (!sheet.hidden) settings(); say('Копия сохранена'); }
  }
  async function importFile(file) {
    try {
      var s = clean(JSON.parse(await file.text())), old = st, had = st.tasks.length;
      s.set.push = st.set.push; if (st.set.url) s.set.url = st.set.url;
      st = s; save(); close(); render(); say('Вернул дел: ' + s.tasks.length + (had ? '. Прежние заменены' : ''), function () { st = old; save(); render(); });
    } catch (e) { say('Это не похоже на копию из «Пора»'); }
  }

  // ---------- нажатия ----------
  var ACT = {
    tab: function (b) { tab = b.dataset.v; render(); window.scrollTo(0, 0); }, filt: function (b) { filt = b.dataset.v; render(); },
    new: function () { form(null); }, close: close, settings: settings, open: function (b) { detail(b.dataset.id); }, edit: function (b) { form(b.dataset.id); }, save: store,
    done: function (b) { var id = b.dataset.id, r = b.closest('.row'); r.classList.add('ok'); r.querySelector('.fg').setAttribute('stroke-dasharray', '75.4 100'); finish(id, Pora.today()); setTimeout(render, 380); },
    done2: function (b) { var id = b.dataset.id, d = b.dataset.v; close(); finish(id, d); render(); }, undone: function (b) { unfinish(b.dataset.id); },
    skip: function (b) { change(b.dataset.id, function (t) { return Pora.skip(t, Pora.today()); }, function (t) { return 'Пропустили. Следующий раз ' + Pora.when(t.due, Pora.today()); }); },
    snooze: function (b) { change(b.dataset.id, function (t) { return Pora.snooze(t, b.dataset.v); }, function (t) { return 'Перенесено: ' + Pora.when(t.snooze, Pora.today()); }); },
    pause: function (b) { change(b.dataset.id, function (t) { t = Pora.copy(t); t.paused = !t.paused; if (!t.paused && Pora.diff(t.due, Pora.today()) < 0) t.due = Pora.today(); return t; }, function (t) { return t.paused ? 'На паузе' : 'Снова напоминаю'; }); },
    seen: function (b) { change(b.dataset.id, function (t) { t = Pora.copy(t); t.seen = true; return t; }, function (t) { return 'Напомню ' + Pora.when(Pora.eff(t), Pora.today()); }); },
    del: function (b) { var i = st.tasks.findIndex(function (t) { return t.id === b.dataset.id; }), t = st.tasks[i]; st.tasks.splice(i, 1); save(); close(); render(); say('Удалено', function () { st.tasks.splice(i, 0, t); save(); render(); }); },
    book: function (b) { booking(b.dataset.id); }, bookok: function (b) { var d = $('#bd').value, h = $('#bt').value; if (!Pora.isDate(d)) return say('Укажите дату'); change(b.dataset.id, function (t) { return Pora.book(t, d, Pora.isTime(h) ? h : null); }, function (t) { return 'Записано: ' + Pora.when(t.snooze, Pora.today()) + (t.bookTime ? ' в ' + t.bookTime : ''); }); },
    set: function (b) { setField(b.dataset.k, b.dataset.v); }, undo: function () { var u = undo; toastEl.hidden = true; undo = null; if (u) u(); },
    idea: function (b) { var n = Pora.today(), p = Pora.parse(IDEAS[+b.dataset.i], n); if (!p.due) p.due = Pora.add(n, p.lead || 0, 'd'); put(Pora.make(p, n)); save(); render(); say('Добавлено: ' + Pora.when(p.due, n)); },
    on: turnOn, connect: connect, trial: trial, eve: function () { st.set.eve = !st.set.eve; save(); settings(); },
    unlink: async function () { try { await post({ op: 'off' }); } catch (e) {} try { if (sub) await sub.unsubscribe(); } catch (e) {} sub = null; st.set.push = false; syncInfo = {}; try { localStorage.removeItem(SKEY); } catch (e) {} save(); settings(); say('Уведомления выключены'); },
    code: function () { fetch('budilnik.txt').then(function (r) { return r.text(); }).then(function (t) { return navigator.clipboard.writeText(t); }).then(function () { say('Код скопирован'); }).catch(function () { say('Не получилось скопировать, нужен интернет'); }); },
    export: exportAll, import: function () { $('#fl').click(); }
  };
  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b); });
  document.addEventListener('input', function (e) {
    var t = e.target; if (!f && t.id !== 's1' && t.id !== 's2') return;
    if (t.id === 'tx') { var k = [f.kind, f.every, f.unit, f.mode, f.due, f.time, f.lead, f.area, f.book].join(); read(); if ($('#nt')) f.note = $('#nt').value; if (k !== [f.kind, f.every, f.unit, f.mode, f.due, f.time, f.lead, f.area, f.book].join()) fields(); }
    else if (t.id === 'ev') { var n = parseInt(t.value, 10); if (n > 0 && n <= 400) { f.every = n; f.own.every = f.own.kind = true; head(); } }
    else if (t.id === 'nt') f.note = t.value;
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'ut') { f.unit = t.value; f.own.every = f.own.kind = true; head(); fields(); }
    else if (t.id === 'ev') fields();
    else if (t.id === 'du') { if (Pora.isDate(t.value)) { f.due = t.value; f.own.due = f.own.kind = true; } head(); fields(); }
    else if (t.id === 'tm') { f.time = Pora.isTime(t.value) ? t.value : ''; f.own.time = true; head(); fields(); }
    else if (t.id === 's1' && Pora.isTime(t.value)) { st.set.time = t.value; save(); } else if (t.id === 's2' && Pora.isTime(t.value)) { st.set.eveTime = t.value; save(); }
    else if (t.id === 'fl' && t.files[0]) importFile(t.files[0]);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !sheet.hidden) close();
    if (e.key === 'Enter' && e.target.id === 'tx' && !e.isComposing) { e.preventDefault(); store(); }
  });
  function wake() { if (document.visibilityState !== 'visible') return; if (shownDay !== Pora.today() && sheet.hidden) render(); badge(); if (st.set.push) checkSub(); }
  document.addEventListener('visibilitychange', wake); window.addEventListener('online', function () { sync(); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') { clearTimeout(syncSoon.t); sync(); } });

  render(); badge(); rescue();
  if (location.hash === '#new') form(null);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; }).then(function (r) { reg = r; checkSub(); }).catch(function () {});
})();
