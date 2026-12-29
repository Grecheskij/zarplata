// node tests/engine.test.js
const P = require('../src/engine.js'), assert = require('assert'); let n = 0;
const eq = (a, b, m) => { n++; assert.deepStrictEqual(a, b, m); };
const T = '2026-12-29'; // вторник
// даты
eq(P.add('2026-01-31', 1, 'm', 31), '2026-02-28'); eq(P.add('2026-01-31', 2, 'm', 31), '2026-03-31'); eq(P.add('2028-02-29', 1, 'y'), '2029-02-28');
eq(P.add('2026-12-29', 2, 'w'), '2027-01-12'); eq(P.add('2027-01-12', -2, 'w'), T); eq(P.wday(T), 2); eq(P.add('2026-11-30', 3, 'm'), '2027-02-28');
eq(P.when('2026-12-30', T), 'завтра'); eq(P.when('2027-01-01', T), 'в пятницу'); eq(P.when('2027-01-05', T), '5 января'); eq(P.when('2028-05-05', T), '5 мая 2028'); eq(P.when('2026-12-28', T), 'вчера');
eq(P.everyText(2, 'w'), 'раз в 2 недели'); eq(P.everyText(5, 'd'), 'каждые 5 дней'); eq(P.everyText(3, 'm'), 'раз в квартал');
// следующий срок
const mk = o => P.make(o, T);
let t = mk({ title: 'Бельё', kind: 'repeat', every: 2, unit: 'w', mode: 'done', due: '2026-12-26' });
eq(P.state(t, T).kind, 'over'); eq(P.complete(t, T).due, '2027-01-12', 'от дня, когда сделали');
eq(P.complete(t, '2026-12-25').due, '2027-01-08', 'сделано раньше срока');
t = mk({ title: 'Планёрка', kind: 'repeat', every: 1, unit: 'w', mode: 'plan', due: '2026-12-07' });
eq(P.complete(t, T).due, '2027-01-04', 'частые пропуски не копятся'); eq(P.complete(P.make({ ...t, due: '2026-12-28' }, T), T).due, '2027-01-04');
t = mk({ title: 'Отчёт', kind: 'repeat', every: 3, unit: 'm', mode: 'plan', due: '2026-03-31' });
let a = P.complete(t, '2026-07-05'); eq(a.due, '2026-06-30', 'редкий пропуск виден'); a = P.complete(a, '2026-07-05'); eq(a.due, '2026-09-30'); a = P.complete(a, '2026-09-20'); eq(a.due, '2026-12-31', 'сдан раньше'); 
t = mk({ title: 'Ежемесячно 31', kind: 'repeat', every: 1, unit: 'm', mode: 'plan', due: '2026-12-31' });
a = P.complete(t, '2026-12-31'); eq(a.due, '2027-01-31'); a = P.complete(a, '2027-01-31'); eq(a.due, '2027-02-28'); a = P.complete(a, '2027-02-28'); eq(a.due, '2027-03-31', 'число не съезжает');
t = mk({ title: 'День', kind: 'repeat', every: 1, unit: 'd', mode: 'plan', due: '2026-12-20' }); eq(P.complete(t, T).due, '2026-12-30');
eq(P.skip(t, T).due, '2026-12-30'); eq(P.skip(t, T).log, []);
t = mk({ title: 'X', kind: 'repeat', every: 3, unit: 'd', mode: 'done', due: '2026-12-29' }); eq(P.skip(t, T).due, '2027-01-01'); eq(P.snooze(t, '2026-12-30').due, T); eq(P.eff(P.snooze(t, '2026-12-30')), '2026-12-30');
eq(P.complete(P.snooze(t, '2026-12-30'), '2026-12-30').snooze, null);
// разовые и без срока
t = mk({ title: 'Врач', kind: 'once', due: '2027-01-15', time: '15:00' }); a = P.complete(t, T); eq(a.done, T); eq(P.open(a), false); eq(P.state(mk({ title: 'Идея' }), T).kind, 'free');
// заранее и запись
t = mk({ title: 'Осмотр', kind: 'repeat', every: 6, unit: 'm', due: '2027-01-10', lead: 14, book: true });
eq(P.state(t, '2026-12-26').kind, 'later'); eq(P.state(t, T).kind, 'lead'); a = P.book(t, '2027-01-12', '11:30'); eq(P.state(a, T).kind, 'later'); eq(P.eff(a), '2027-01-12'); eq(P.timeOf(a), '11:30');
a = P.complete(a, '2027-01-12'); eq(a.due, '2027-07-12'); eq([a.booked, a.seen, P.timeOf(a)], [false, false, null]);
// шкала
t = mk({ title: 'F', kind: 'repeat', every: 10, unit: 'd', due: '2027-01-03' }); eq(P.progress(t, T), 0.5); eq(P.progress(t, '2027-01-04'), 1); eq(P.progress(P.complete(t, T), T), 0);
// уведомление
const at = (d, h) => P.at(d, h);
let L = [mk({ title: 'Полить цветы', kind: 'repeat', every: 3, unit: 'd', due: T }), mk({ title: 'Отчёт', kind: 'repeat', every: 3, unit: 'm', mode: 'plan', due: '2026-12-31', area: 'work' })];
let d = P.digest(L, at(T, '10:00')); eq([d.title, d.body, d.count], ['Полить цветы', 'Сегодня', 1]);
d = P.digest(L, at('2026-12-31', '10:00')); eq([d.title, d.body], ['На сегодня 2 дела', 'Полить цветы, Отчёт']);
d = P.digest([L[1]], at(T, '10:00')); eq([d.title, d.body, d.count], ['На сегодня всё сделано', 'Следующее: Отчёт, в четверг', 0]);
d = P.digest([mk({ title: 'Осмотр', kind: 'once', due: '2027-01-12', lead: 14, book: true })], at(T, '10:00')); eq([d.title, d.body], ['Пора записаться: Осмотр, 12 января', 'Осталось 14 дней']);
d = P.digest([mk({ title: 'Созвон', kind: 'once', due: T, time: '15:00' }), L[0]], at(T, '15:03')); eq([d.title, d.body, d.count], ['Созвон', 'Сейчас, в 15:00', 2]);
// когда будить
const S = { time: '10:00', eve: false, eveTime: '20:00' }, fmt = x => { const z = new Date(x); return P.today(x) + ' ' + String(z.getHours()).padStart(2, 0) + ':' + String(z.getMinutes()).padStart(2, 0); };
let w = P.wakes([L[1]], S, at(T, '09:00')); eq(fmt(w[0]), '2026-12-31 10:00', 'в пустые дни не будим'); eq(fmt(w[1]), '2027-01-01 10:00', 'не сделано: каждый день');
w = P.wakes([mk({ title: 'Созвон', kind: 'once', due: T, time: '15:00' })], { ...S, eve: true }, at(T, '10:30')); eq(w.slice(0, 3).map(fmt), ['2026-12-29 15:00', '2026-12-29 20:00', '2026-12-30 10:00']);
eq(P.wakes([], S, at(T, '09:00')), []); w = P.wakes([mk({ title: 'Осмотр', kind: 'once', due: '2027-01-12', lead: 14 })], S, at(T, '09:00')); eq(w.slice(0, 3).map(fmt), ['2026-12-29 10:00', '2027-01-05 10:00', '2027-01-12 10:00']);
eq(P.wakes([L[0]], S, at(T, '09:00')).length, 61);
// фразы
const p = s => { const r = P.parse(s, T); const o = { title: r.title, kind: r.kind }; for (const k of ['every', 'unit', 'mode', 'due', 'time', 'lead', 'area', 'book']) if (r[k]) o[k] = r[k]; return o; };
const cases = [
  ['менять постельное бельё каждые 2 недели', { title: 'Менять постельное бельё', kind: 'repeat', every: 2, unit: 'w', mode: 'done', area: 'home' }],
  ['каждые два дня поливать цветы', { title: 'Поливать цветы', kind: 'repeat', every: 2, unit: 'd', mode: 'done', area: 'home' }],
  ['Помыть робот-пылесос раз в неделю.', { title: 'Помыть робот-пылесос', kind: 'repeat', every: 1, unit: 'w', mode: 'done', area: 'home' }],
  ['раз в квартал сдать отчет', { title: 'Сдать отчет', kind: 'repeat', every: 3, unit: 'm', mode: 'plan', area: 'work' }],
  ['Стоматолог раз в полгода, предупредить за 2 недели', { title: 'Стоматолог', kind: 'repeat', every: 6, unit: 'm', mode: 'done', lead: 14, area: 'health', book: true }],
  ['сходить к врачу 15 января в 15:30', { title: 'Сходить к врачу', kind: 'once', due: '2027-01-15', time: '15:30', area: 'health' }],
  ['напомни мне завтра в 7 вечера вынести мусор', { title: 'Вынести мусор', kind: 'once', due: '2026-12-30', time: '19:00', area: 'home' }],
  ['Зарплата каждое 25 число', { title: 'Зарплата', kind: 'repeat', every: 1, unit: 'm', mode: 'plan', due: '2027-01-25', area: 'work' }],
  ['планёрка каждый понедельник в 9:30', { title: 'Планёрка', kind: 'repeat', every: 1, unit: 'w', mode: 'plan', due: '2027-01-04', time: '09:30' }],
  ['Купить лампочку', { title: 'Купить лампочку', kind: null, area: 'home' }],
  ['2 раза в год проверить огнетушитель', { title: 'Проверить огнетушитель', kind: 'repeat', every: 6, unit: 'm', mode: 'done' }],
  ['фильтр для воды через 3 месяца', { title: 'Фильтр для воды', kind: 'once', due: '2027-03-29', area: 'home' }],
  ['позвонить в банк в пятницу', { title: 'Позвонить в банк', kind: 'once', due: '2027-01-01' }],
  ['подготовить решение до 12.01', { title: 'Подготовить решение', kind: 'once', due: '2027-01-12', area: 'work' }],
  ['ежемесячно платить за интернет', { title: 'Платить за интернет', kind: 'repeat', every: 1, unit: 'm', mode: 'done' }],
  ['через день зарядка', { title: 'Зарядка', kind: 'repeat', every: 2, unit: 'd', mode: 'done' }],
  ['надо заменить масло раз в год с 1 марта', { title: 'Заменить масло', kind: 'repeat', every: 1, unit: 'y', mode: 'plan', due: '2027-03-01' }],
  ['Витамины каждый день в 9 утра', { title: 'Витамины', kind: 'repeat', every: 1, unit: 'd', mode: 'done', time: '09:00', area: 'health' }],
  ['Сдать 3 отчёта', { title: 'Сдать 3 отчёта', kind: null, area: 'work' }],
  ['Раз в месяц', { title: '', kind: 'repeat', every: 1, unit: 'm', mode: 'done' }],
  ['позвонить маме в воскресенье', { title: 'Позвонить маме', kind: 'once', due: '2027-01-03' }],
  ['каждую среду выносить стекло', { title: 'Выносить стекло', kind: 'repeat', every: 1, unit: 'w', mode: 'plan', due: '2026-12-30' }],
  ['Сегодня убрать на столе', { title: 'Убрать на столе', kind: 'once', due: T, area: 'home' }],
  ['паспорт заменить 5 мая 2028 года, предупредить за месяц', { title: 'Паспорт заменить', kind: 'once', due: '2028-05-05', lead: 30 }],
  ['', { title: '', kind: null }],
];
let bad = 0; for (const [s, e] of cases) { try { eq(p(s), e); } catch (x) { bad++; console.log('НЕ ТАК', s, '\n  вышло', JSON.stringify(p(s)), '\n  ждали', JSON.stringify(e)); } }
// мусор во входе не ломает
const j = P.make({ title: '<img src=x>', kind: 'zzz', due: 'вчера', time: '99:99', lead: 1e9, log: ['x', T] }, T); eq([j.kind, j.log], ['free', [T]]); eq(P.make({ title: 'a', kind: 'once', due: '2026-02-30' }, T).due, T);
if (bad) { console.log('ошибок', bad); process.exit(1); } console.log('логика: проверок', n, 'все сошлись');
