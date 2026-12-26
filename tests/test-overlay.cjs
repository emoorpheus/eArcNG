// Тест жизненного цикла overlay.js в node:vm с фейковыми DOM/PalmSystem/таймерами.  node tests/test-overlay.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function classList() {
  const set = new Set();
  return { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c),
    toggle: (c, on) => { if (on === undefined ? !set.has(c) : on) set.add(c); else set.delete(c); }, _set: set };
}
function element(id) {
  const props = {};
  let hidden = true;
  return { id, textContent: '', className: '', onclick: null, attrs: {}, classList: classList(), offsetWidth: 100, kids: [],
    style: { setProperty: (k, v) => { props[k] = v; }, props },
    get hidden() { return hidden; },
    // как браузер ТВ (OLED65M59LA): скрытая кнопка с фокусом (или её ряд) сразу теряет фокус - activeElement = body
    set hidden(v) {
      hidden = !!v;
      if (hidden && (doc.activeElement === this || this.kids.includes(doc.activeElement))) doc.activeElement = doc.body;
    },
    setAttribute(k, v) { this.attrs[k] = String(v); }, focus() { doc.activeElement = this; } };
}
const SETUP_IDS = ['hero', 'status', 'ui', 'details', 'toggle', 'test', 'update', 'modes', 'modes-label', 'ui-native', 'ui-overlay'];
const el = Object.fromEntries(['osd', 'osd-value'].concat(SETUP_IDS).map((id) => [id, element(id)]));
el.modes.kids = [el['modes-label'], el['ui-native'], el['ui-overlay']];
const listeners = {};
const doc = { body: { className: '' }, documentElement: { lang: 'en' }, hidden: false, activeElement: null,
  getElementById: (id) => el[id],
  addEventListener: (name, fn) => { listeners[name] = fn; } };

let now = 0, nextId = 0;
const timers = new Map();
function advance(ms) {
  const end = now + ms;
  for (;;) {
    let best = null;
    for (const [id, t] of timers) if (t.due <= end && (!best || t.due < best[1].due)) best = [id, t];
    if (!best) break;
    timers.delete(best[0]); now = best[1].due; best[1].fn();
  }
  now = end;
}
const RUNNING = 'running\npython3: 3.10.4; cec: /dev/cec0 ; args: none\nui: native (QML patch active)\n';
let execReply = RUNNING;
const log = { activate: 0, close: 0, types: [], focus: [], regions: [], masks: [], exec: [] };
const wall0 = 1.7e12;                                           // Date.now() идёт вместе с фейковыми таймерами
const win = {
  document: doc,
  Date: { now: () => wall0 + now },
  PalmSystem: { locale: 'ru-RU',
    launchParams: { src: 'cec', sid: 'a', seq: 1, volume: 21, mute: false, max: 100, reason: 'report', ttl: 2000 },
    activate() { log.activate++; },
    setWindowProperty(k, v) { if (k === '_WEBOS_WINDOW_TYPE') log.types.push(v); if (k === 'needFocus') log.focus.push(v); },
    setInputRegion(r) { log.regions.push(r[0]); }, setKeyMask(m) { log.masks.push(Array.from(m)); } },
  setTimeout(fn, ms) { timers.set(++nextId, { fn, due: now + ms }); return nextId; },
  clearTimeout(id) { timers.delete(id); },
  close() { log.close++; },
  earcRootExec(cmd, cb) { log.exec.push(cmd); cb(null, execReply); },
};
win.window = win;
const relaunch = (p) => { win.PalmSystem.launchParams = p; return win.webOSRelaunch(); };
const cls = (c) => el.osd.classList.contains(c);
const code = fs.readFileSync(path.join(__dirname, '..', 'app', 'overlay.js'), 'utf8');
vm.runInNewContext(code, win);

// 1. первый запуск с реальным значением
assert.equal(doc.body.className, 'overlay-mode');
assert.equal(el['osd-value'].textContent, '21');
assert.equal(el.osd.style.props['--level'], '0.21');
assert.equal(log.types.at(-1), '_WEBOS_WINDOW_TYPE_FLOATING');
assert.equal(log.regions.at(-1).width, 0, 'зона ввода нулевая - пульт у приложения под оверлеем');
assert.deepEqual(log.masks.at(-1), ['KeyMaskDefault']);
advance(20); assert.ok(cls('show'));
advance(40); assert.equal(log.focus.at(-1), 'false', 'фокус отдан после создания окна');
assert.equal(log.activate, 1);

// 2. обновления: seq растёт, повтор/устаревшие/чужие - отбрасываются
relaunch({ src: 'cec', sid: 'a', seq: 2, volume: 22, mute: false, ttl: 2000 });
assert.equal(el['osd-value'].textContent, '22');
listeners.webOSRelaunch({ detail: { src: 'cec', sid: 'a', seq: 2, volume: 22 } });   // тот же relaunch вторым путём
relaunch({ src: 'cec', sid: 'a', seq: 1, volume: 5 });
assert.equal(el['osd-value'].textContent, '22', 'устаревший seq не показывается');
relaunch({ volume: 7, mute: false, output: 'external_arc' });
assert.equal(el['osd-value'].textContent, '22', 'счётчик штатного watcher.js (без src) игнорируется');
listeners.webOSRelaunch({});
assert.equal(doc.body.className, 'overlay-mode', 'событие без detail не открывает настройки');
assert.equal(log.activate, 1, 'обновление видимого окна не забирает фокус');
relaunch({ src: 'cec', sid: 'b', seq: 1, volume: 23 });
assert.equal(el['osd-value'].textContent, '23', 'новый sid (перезапуск бэкенда) принимается');

// 3. mute / 0 / граница / max / вариант и позиция
relaunch({ src: 'cec', sid: 'b', seq: 2, volume: 23, mute: true });
assert.ok(cls('is-muted'));
relaunch({ src: 'cec', sid: 'b', seq: 3, volume: 0, mute: false });
assert.ok(!cls('is-muted') && cls('is-zero'));
relaunch({ src: 'cec', sid: 'b', seq: 4, volume: 100, reason: 'limit' });
assert.ok(cls('is-bump')); advance(400); assert.ok(!cls('is-bump'));
relaunch({ src: 'cec', sid: 'b', seq: 5, volume: 25, max: 50, variant: 'ring', pos: 'bottom-center' });
assert.equal(el.osd.style.props['--level'], '0.5');
assert.equal(el.osd.attrs['data-variant'], 'ring');
assert.equal(el.osd.attrs['data-pos'], 'bottom-center');
relaunch({ src: 'cec', sid: 'b', seq: 6, volume: 30, pos: 'center;evil' });
assert.equal(el.osd.attrs['data-pos'], 'center-right', 'неизвестная позиция сбрасывается на center-right');
assert.equal(el.osd.attrs['data-variant'], 'badge', 'неуказанный вариант сбрасывается на badge');
relaunch({ src: 'cec', sid: 'p', seq: 1, volume: 31, pos: 'center-right' });
assert.equal(el.osd.attrs['data-pos'], 'center-right', 'center-right (у правой кромки, по центру)');
relaunch({ src: 'cec', sid: 'p', seq: 2, volume: 32, pos: 'center-center' });
assert.equal(el.osd.attrs['data-pos'], 'center-right', 'center-center не поддерживается');

// 4. скрытие как у нативного: 1500 мс + fade 150 по умолчанию; обновление во время fade отменяет закрытие
assert.equal(el.osd.style.props['--osd-fade'], '150ms');
advance(1499); assert.ok(cls('show'));
advance(1); assert.ok(!cls('show'));
relaunch({ src: 'cec', sid: 'b', seq: 7, volume: 31, ttl: 1000 });
advance(150); assert.equal(log.close, 0, 'обновление во время fade отменяет закрытие');
assert.equal(log.activate, 2, 'после fade окно снова активируется один раз');
advance(999); assert.equal(log.close, 0);
advance(1); assert.equal(log.close, 1, 'закрытие через ttl + fade');

// 5. запуск из списка приложений -> настройки: кольцо-статус, режим индикатора, одна кнопка-переключатель
relaunch({});
assert.equal(doc.body.className, 'setup-mode');
assert.equal(log.types.at(-1), '_WEBOS_WINDOW_TYPE_CARD');
assert.equal(log.regions.at(-1).width, 1920);
assert.match(log.exec.at(-1), /sh "\$S" status; else echo missing; fi$/);
assert.equal(el.status.textContent, 'Работает');
assert.equal(el.hero.attrs['data-state'], 'ok');
assert.equal(el.ui.textContent, 'системный индикатор', 'ui: native (QML patch active)');
assert.equal(el.details.textContent, '', 'работает - без технических подробностей');
assert.equal(el.toggle.textContent, 'Отключить', 'PalmSystem.locale ru-RU -> русский экран; работает -> «Отключить»');
assert.equal(el.toggle.attrs['aria-disabled'], 'false');
assert.equal(doc.documentElement.lang, 'ru');
advance(30); assert.equal(doc.activeElement, el.toggle);
relaunch({ src: 'cec', sid: 'b', seq: 8, volume: 40 });
assert.equal(doc.body.className, 'setup-mode', 'фоновые значения не закрывают настройки');
execReply = 'disabled\npython3: 3.10.4\nui: native (QML patch inactive)\n';
el.toggle.onclick(); assert.match(log.exec.at(-1), /remote-setup\.sh disable/);
assert.equal(el.status.textContent, 'Отключён');
assert.equal(el.hero.attrs['data-state'], 'off');
assert.equal(el.ui.textContent, '', 'режим индикатора - только когда работает');
assert.equal(el.toggle.textContent, 'Включить');
execReply = RUNNING;
el.toggle.onclick(); assert.match(log.exec.at(-1), /remote-setup\.sh enable/);
assert.equal(el.status.textContent, 'Работает');
assert.equal(el.toggle.textContent, 'Отключить');
// 6. тест-демо возвращается в настройки
el.test.onclick();
assert.equal(doc.body.className, 'overlay-mode');
assert.equal(el['osd-value'].textContent, '18');
advance(260 * 7); assert.equal(el['osd-value'].textContent, '25');
advance(900); assert.ok(cls('is-bump'), 'демо: граница');
advance(900); assert.ok(cls('is-muted'), 'демо: mute');
advance(900 + 1499); assert.equal(doc.body.className, 'overlay-mode');
advance(1 + 150);
assert.equal(doc.body.className, 'setup-mode', 'после демо - снова настройки');
assert.equal(log.close, 1);

// 7. пульт: влево/вправо между двумя кнопками; Back и Esc закрывают настройки; скрытие системой тоже
function key(code) { let p = false; listeners.keydown({ keyCode: code, preventDefault() { p = true; } }); return p; }
advance(30); assert.equal(doc.activeElement, el.toggle, 'после демо фокус снова на переключателе');
assert.ok(key(39)); assert.equal(doc.activeElement, el.test, 'вправо - «Тест»');
assert.ok(!key(39)); assert.equal(doc.activeElement, el.test, 'правее ничего нет');
assert.ok(!key(38) && !key(40)); assert.equal(doc.activeElement, el.test, 'вверх/вниз ничего нет');
assert.ok(key(37)); assert.equal(doc.activeElement, el.toggle, 'влево - переключатель');
assert.ok(!key(37)); assert.equal(doc.activeElement, el.toggle, 'левее ничего нет');
for (const code of [37, 38, 39, 40]) {
  doc.activeElement = null;
  assert.ok(key(code)); assert.equal(doc.activeElement, el.toggle, 'фокус потерян - стрелка ' + code + ' возвращает на переключатель');
}
assert.ok(!key(13), 'OK/Enter обрабатывает сама кнопка');
assert.ok(key(461)); assert.equal(log.close, 2);
assert.ok(key(27)); assert.equal(log.close, 3);
doc.hidden = true; listeners.visibilitychange(); assert.equal(log.close, 4);
relaunch({ src: 'cec', sid: 'b', seq: 9, volume: 41 });
assert.equal(doc.body.className, 'overlay-mode', 'значение восстанавливает скрытый экземпляр');
const focused = doc.activeElement;
assert.ok(!key(40) && !key(461)); assert.equal(log.close, 4, 'в режиме OSD пульт не обрабатывается');
assert.equal(doc.activeElement, focused);

// 8. первый запуск с чужими параметрами закрывает окно сразу
const win2 = Object.assign({}, win, { PalmSystem: Object.assign({}, win.PalmSystem, { launchParams: { volume: 9, mute: false } }) });
let closes2 = 0; win2.close = () => { closes2++; }; win2.window = win2;
Object.assign(doc, { hidden: false }); doc.body.className = '';
vm.runInNewContext(code, win2);
assert.equal(closes2, 1, 'старый watcher.js не может открыть пустое окно-карточку');

// 9. тайминги (отдельные экземпляры): появление - ttl, на экране - kt (отсчёт от нажатия), fade, keepalive, вид
const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
assert.match(html, /id="osd" class="osd" data-variant="badge" data-pos="center-right"/, 'по умолчанию - кружок у правой кромки');
function instance(params) {
  const lg = { close: 0, activate: 0 };
  const w = Object.assign({}, win, { close() { lg.close++; },
    PalmSystem: Object.assign({}, win.PalmSystem, { launchParams: params, activate() { lg.activate++; } }) });
  w.window = w;
  vm.runInNewContext(code, w);
  return { lg, relaunch: (p) => { w.PalmSystem.launchParams = p; return w.webOSRelaunch(); } };
}
doc.hidden = false;
advance(10000);                                                 // таймеры прежних экземпляров отработали
// появление = запуск окна (~1,5-1,8 с на OLED65M59LA): полный ttl от появления, а не от давнего нажатия
const k1 = instance({ src: 'cec', sid: 'k1', seq: 1, volume: 33, kt: wall0 + now - 1800 });
advance(20); assert.ok(cls('show'));
advance(1479); assert.ok(cls('show'), 'окно запустилось через 1,8 с после нажатия - видно полный ttl от появления');
advance(1); assert.ok(!cls('show'));
advance(149); assert.equal(k1.lg.close, 0);
advance(1); assert.equal(k1.lg.close, 1, 'и закрывается сразу после fade');
// уже на экране: гаснет через ttl после НАЖАТИЯ (как нативный); запоздавшее значение - минимум 400 мс
const k2 = instance({ src: 'cec', sid: 'k2', seq: 1, volume: 34 });
advance(1000);
k2.relaunch({ src: 'cec', sid: 'k2', seq: 2, volume: 35, kt: wall0 + now - 300 });
advance(1199); assert.ok(cls('show'), 'ответ пришёл через 300 мс после нажатия');
advance(1); assert.ok(!cls('show'), 'на экране: гаснет через 1500 мс после НАЖАТИЯ, а не после ответа саундбара');
advance(150); assert.equal(k2.lg.close, 1);
const k6 = instance({ src: 'cec', sid: 'k6', seq: 1, volume: 36 });
advance(1300);
k6.relaunch({ src: 'cec', sid: 'k6', seq: 2, volume: 37, kt: wall0 + now - 1400 });
advance(399); assert.ok(cls('show'));
advance(1); assert.ok(!cls('show'), 'запоздавшее значение на экране видно минимум 400 мс');
advance(150); assert.equal(k6.lg.close, 1);
// появление не укорачивается: значение с давним нажатием через 1 с после появления - окно всё равно ttl от появления
const k9 = instance({ src: 'cec', sid: 'k9', seq: 1, volume: 36 });
advance(1000);
k9.relaunch({ src: 'cec', sid: 'k9', seq: 2, volume: 37, kt: wall0 + now - 1400 });
advance(499); assert.ok(cls('show'));
advance(1); assert.ok(!cls('show'), 'ttl от появления (1500), а не 400 мс после запоздавшего значения');
advance(150); assert.equal(k9.lg.close, 1);
// холодный запуск на ТВ: окно ещё не на экране (document.hidden), а ответ саундбара (relaunch) уже пришёл.
// Окно появляется (visibilitychange) через 0,4-1,5 с после нажатия - ttl от появления, а не от нажатия
doc.hidden = true;
const k7 = instance({ src: 'cec', sid: 'k7', seq: 1, volume: 40, reason: 'key', kt: wall0 + now - 100 });
advance(200);
k7.relaunch({ src: 'cec', sid: 'k7', seq: 2, volume: 41, reason: 'report', kt: wall0 + now - 300 });
advance(1000);
assert.equal(el['osd-value'].textContent, '41');
doc.hidden = false; listeners.visibilitychange();               // окно появилось через 1,3 с после нажатия
advance(1499); assert.ok(cls('show'), 'холодный запуск: полный ttl от появления окна, а не от нажатия');
advance(1); assert.ok(!cls('show'));
advance(149); assert.equal(k7.lg.close, 0);
advance(1); assert.equal(k7.lg.close, 1);
listeners.visibilitychange();                                   // повторное событие после скрытия - ничего не делает
advance(5000); assert.equal(k7.lg.close, 1);
// окно на экране: новое нажатие продлевает как обычно (ttl после нажатия)
doc.hidden = true;
const k10 = instance({ src: 'cec', sid: 'k10', seq: 1, volume: 40, kt: wall0 + now - 100 });
advance(500); doc.hidden = false; listeners.visibilitychange();
advance(1000);
k10.relaunch({ src: 'cec', sid: 'k10', seq: 2, volume: 42, kt: wall0 + now - 200 });
advance(1299); assert.ok(cls('show'));
advance(1); assert.ok(!cls('show'), 'на экране: гаснет через ttl после последнего нажатия');
advance(150); assert.equal(k10.lg.close, 1);
// visibilitychange так и не пришёл: как раньше - ttl от показа (окно не зависает)
doc.hidden = true;
const k8 = instance({ src: 'cec', sid: 'k8', seq: 1, volume: 43 });
advance(1499); assert.ok(cls('show'));
advance(1); assert.ok(!cls('show'), 'без visibilitychange - ttl от показа');
advance(150); assert.equal(k8.lg.close, 1);
// холодный запуск на ТВ (OLED65M59LA): после первых кадров requestAnimationFrame пауза ~1,1 с, окно на экране
// (LSM visible) только после неё, хотя visibilitychange пришёл сразу - ttl от первого кадра после паузы
function instanceRaf(params) {
  const lg = { close: 0, activate: 0 }, q = [];
  const w = Object.assign({}, win, { close() { lg.close++; },
    requestAnimationFrame(fn) { q.push(fn); return q.length; },
    PalmSystem: Object.assign({}, win.PalmSystem, { launchParams: params, activate() { lg.activate++; } }) });
  w.window = w;
  vm.runInNewContext(code, w);
  const frame = () => { q.splice(0).forEach((fn) => fn(now)); };
  const frames = (n, step) => { for (let i = 0; i < n; i++) { advance(step); frame(); } };
  return { lg, frame, frames, relaunch: (p) => { w.PalmSystem.launchParams = p; return w.webOSRelaunch(); } };
}
doc.hidden = true;
const r1 = instanceRaf({ src: 'cec', sid: 'r1', seq: 1, volume: 44, reason: 'key', kt: wall0 + now - 300 });
r1.frames(2, 16);                                               // 2 кадра, пока document.hidden
doc.hidden = false; listeners.visibilitychange();               // +32: visibilitychange, окна на экране ещё нет
r1.frames(1, 16);
r1.relaunch({ src: 'cec', sid: 'r1', seq: 2, volume: 45, reason: 'report', kt: wall0 + now - 350 });
advance(1100); r1.frame();                                      // +1148: пауза кончилась - окно на экране
r1.frames(20, 16);                                              // +1468: кадры идут ровно
advance(1179); assert.ok(cls('show'), 'ttl от первого кадра после паузы, а не от visibilitychange');
advance(1); assert.ok(!cls('show'));
advance(149); assert.equal(r1.lg.close, 0);
advance(1); assert.equal(r1.lg.close, 1);
// без паузы кадров: ttl от visibilitychange, как раньше
doc.hidden = true;
const r4 = instanceRaf({ src: 'cec', sid: 'r4', seq: 1, volume: 48 });
r4.frames(2, 16); doc.hidden = false; listeners.visibilitychange();   // +32
r4.frames(30, 16);                                                     // +512
advance(1019); assert.ok(cls('show'));
advance(1); assert.ok(!cls('show'), 'без паузы - ttl от visibilitychange');
advance(150); assert.equal(r4.lg.close, 1);
// пауза длиннее ttl: скрытие ждёт первого кадра (окно ещё не на экране)
doc.hidden = true;
const r2 = instanceRaf({ src: 'cec', sid: 'r2', seq: 1, volume: 46 });
r2.frames(1, 16);
doc.hidden = false; listeners.visibilitychange();               // +16
advance(2000); assert.ok(cls('show'), 'кадров нет - окно ещё не на экране, не гаснет');
r2.frame();                                                     // +2016: окно на экране
r2.frames(20, 16);
advance(1179); assert.ok(cls('show'));
advance(1); assert.ok(!cls('show'), 'ttl от первого кадра после долгой паузы');
advance(150); assert.equal(r2.lg.close, 1);
// кадров нет совсем: окно не висит - скрытие не позже 3 с от запуска
doc.hidden = true;
const r3 = instanceRaf({ src: 'cec', sid: 'r3', seq: 1, volume: 47 });
doc.hidden = false; listeners.visibilitychange();
advance(2999); assert.ok(cls('show'));
advance(101); assert.ok(!cls('show'), 'без кадров - не дольше 3 с от запуска');
advance(150); assert.equal(r3.lg.close, 1);
doc.hidden = false;
for (const kt of ['x', wall0 + now + 5000, wall0 + now - 120000]) {   // мусор / из будущего / слишком старое
  const k3 = instance({ src: 'cec', sid: 'k3' + kt, seq: 1, volume: 35 });
  advance(1000);
  k3.relaunch({ src: 'cec', sid: 'k3' + kt, seq: 2, volume: 36, kt, ttl: 50, fade: 0 });
  advance(1499); assert.ok(cls('show'), 'kt=' + kt + ': обычный ttl (50 вне диапазона -> 1500)');
  advance(1); assert.ok(!cls('show'));
  assert.equal(el.osd.style.props['--osd-fade'], '0ms');
  advance(1); assert.equal(k3.lg.close, 1);
}
const k4 = instance({ src: 'cec', sid: 'k4', seq: 1, volume: 36, keep: 30000 });
advance(1500 + 150); assert.ok(!cls('show')); assert.equal(k4.lg.close, 0, 'keepalive: скрытое окно остаётся');
k4.relaunch({ src: 'cec', sid: 'k4', seq: 2, volume: 37, keep: 30000 });
assert.equal(el['osd-value'].textContent, '37');
advance(20); assert.ok(cls('show'), 'повторный показ - в том же окне, без нового запуска');
advance(1480 + 150 + 29999); assert.equal(k4.lg.close, 0);
advance(1); assert.equal(k4.lg.close, 1, 'через keep мс после скрытия окно закрывается');
const k5 = instance({ src: 'cec', sid: 'k5', seq: 1, volume: 38, keep: 900000 });
advance(1500 + 150); assert.equal(k5.lg.close, 1, 'keep вне диапазона (макс. 600 с) игнорируется');
assert.equal(k2.lg.close, 1);

// 10. разметка экрана настройки и язык = язык ТВ: русский для русского и языков СНГ, иначе английский
const html2 = html.replace(/\s+/g, ' ');
assert.match(html2, /<html lang="en">/);
assert.match(html2, /<main id="setup" class="setup">/);
assert.match(html2, /<button id="toggle" class="btn">Enable<\/button> <button id="test" class="btn">Test<\/button>/, 'без JS - английский');
assert.doesNotMatch(html2, /id="(?:desc|enable|disable|theme-oled|theme-regular)"|data-theme|class="chip/, 'длинное описание, отдельные кнопки и выбор темы убраны');
assert.match(html2, /<div id="modes" class="setup-modes" hidden> <div id="modes-label" class="setup-modes-label">Volume indicator<\/div> <button id="ui-native" class="mode" aria-pressed="false">System<\/button><button id="ui-overlay" class="mode" aria-pressed="false">Overlay<\/button> <\/div> <div class="setup-credit">/,
  'выбор индикатора: скрыт до ответа status, без JS - английский');
assert.doesNotMatch(code, /localStorage|theme/i, 'одна тема (OLED), ничего не хранится');
const bridgeVersion = /^VERSION = "([\d.]+)"$/m.exec(fs.readFileSync(path.join(__dirname, '..', 'backend', 'cec_volume_bridge.py'), 'utf8'))[1];
assert.match(html2, new RegExp('<div class="setup-credit">github\\.com/<b>emoorpheus</b>/earcng · ' + bridgeVersion.replace(/\./g, '\\.') + '</div>'),
  'автор и версия внизу экрана = версия моста ' + bridgeVersion);
const usedIds = new Set([...code.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]));
for (const id of usedIds) assert.match(html, new RegExp('id="' + id + '"'), 'в разметке есть #' + id);
for (const id of SETUP_IDS) assert.ok(usedIds.has(id), 'фейковый DOM соответствует overlay.js: #' + id);

const RU = { toggle: 'Отключить', test: 'Тест', status: 'Работает', ui: 'системный индикатор' };
const EN = { toggle: 'Disable', test: 'Test', status: 'Running', ui: 'system indicator' };
function setup(opts) {
  const lg = { exec: [], bridges: [], close: 0 };
  const ps = Object.assign({}, win.PalmSystem, { launchParams: opts.params || {} });
  delete ps.locale;
  if (opts.palm !== undefined) ps.locale = opts.palm;
  const w = Object.assign({}, win, { PalmSystem: ps, close() { lg.close++; } });
  delete w.earcRootExec;                                        // exec: null - нет ни заглушки, ни PalmServiceBridge
  if (opts.exec !== null) {
    w.earcRootExec = opts.exec || ((cmd, cb) => { lg.exec.push(cmd); cb(null, opts.out !== undefined ? opts.out : 'running\npython3: 3.10.4\nui: native (QML patch active)\n'); });
  }
  if (opts.webos !== undefined) w.webOSSystem = opts.webos;
  if (opts.nav !== undefined) w.navigator = opts.nav;
  if (opts.location !== undefined) w.location = opts.location;
  if (opts.bridge) {
    w.PalmServiceBridge = function () { this.calls = []; this.cancelled = 0; lg.bridges.push(this); };
    w.PalmServiceBridge.prototype.call = function (uri, payload) { this.calls.push([uri, JSON.parse(payload)]); };
    w.PalmServiceBridge.prototype.cancel = function () { this.cancelled++; };
  }
  w.window = w;
  doc.documentElement.lang = 'en';
  for (const id of SETUP_IDS) { el[id].textContent = ''; el[id].attrs = {}; el[id].className = ''; el[id].hidden = true; }
  vm.runInNewContext(code, w);
  lg.relaunch = (p) => { w.PalmSystem.launchParams = p; return w.webOSRelaunch(); };
  return lg;
}
function expectLang(L, msg) {
  for (const k of Object.keys(L)) assert.equal(el[k].textContent, L[k], msg + ': ' + k);
  assert.equal(doc.documentElement.lang, L === RU ? 'ru' : 'en', msg + ': html lang');
}
const ruLocales = ['ru-RU', 'uk-UA', 'be-BY', 'kk-KZ', 'ky-KG', 'uz-UZ', 'uz-Cyrl-UZ', 'tg-TJ', 'tk-TM', 'hy-AM', 'az-AZ',
  'ka-GE', 'ro-MD', 'mo', 'ru_RU.UTF-8', 'RU'];
const enLocales = ['en-US', 'en-GB', 'de-DE', 'fr', 'ro-RO', 'pl-PL', 'lt-LT', 'lv-LV', 'et-EE', 'tr-TR', 'zh-Hans-CN', 'es-419', 'ko-KR'];
for (const loc of ruLocales) { setup({ palm: loc }); expectLang(RU, loc); }
for (const loc of enLocales) { setup({ palm: loc }); expectLang(EN, loc); }
assert.equal(doc.body.className, 'setup-mode');

// источники: webOSSystem.locale -> PalmSystem.locale -> navigator.languages[0] -> navigator.language -> английский
setup({ webos: { locale: 'en-US' }, palm: 'ru-RU' }); expectLang(EN, 'webOSSystem важнее PalmSystem');
setup({ webos: {}, palm: 'kk-KZ' }); expectLang(RU, 'webOSSystem без locale -> PalmSystem');
setup({ nav: { languages: ['uk-UA'], language: 'en-US' } }); expectLang(RU, 'navigator.languages[0]');
setup({ nav: { language: 'de-DE' } }); expectLang(EN, 'navigator.language');
setup({ palm: 'english', nav: { language: 'ru' } }); expectLang(RU, 'мусор в locale пропускается');
setup({ palm: '', webos: { locale: 42 } }); expectLang(EN, 'язык неизвестен -> английский');

// ответы remote-setup.sh status: короткий статус, вид кольца, режим индикатора, подробности - только при проблеме
const ERR = 'last error (/tmp/cec-volume-bridge.err):\nTraceback (most recent call last):\n  OSError: [Errno 19]  No such device\n';
const statuses = [   // [ответ, статус en, кольцо, режим индикатора, подробности, кнопка, статус ru, подробности ru]
  ['running\npython3: 3.10.4\nui: overlay\n2026-11-01 23:11:12 sound output: external_arc -> indicator on\n', 'Running', 'ok', 'overlay', '', 'Disable', 'Работает', ''],
  ['running\nui: native (QML patch inactive)\n', 'Running', 'ok', 'overlay · system indicator unavailable', '', 'Disable', 'Работает', ''],
  ['running\nui: native (QML patch foreign)\n', 'Running', 'ok', 'overlay · system indicator unavailable', '', 'Disable', 'Работает', ''],
  ['running\nui: native (QML patch inactive, disabled after a failed attempt)\n', 'Running', 'ok', 'overlay · system indicator unavailable',
    'The system indicator did not start — the overlay is shown', 'Disable', 'Работает', 'Системный индикатор не включился — показывается оверлей'],
  ['running\nui: native (QML patch active, disabled after a failed attempt)\n', 'Running', 'ok', 'system indicator', '', 'Disable', 'Работает', ''],
  ['running\npython3: 3.10.4\n', 'Running', 'ok', '', '', 'Disable', 'Работает', ''],
  ['running\r\nui: overlay\r\n', 'Running', 'ok', 'overlay', '', 'Disable', 'Работает', ''],
  ['stopped\nui: overlay\n' + ERR, 'Stopped', 'error', '', 'Traceback (most recent call last): OSError: [Errno 19] No such device', 'Enable', 'Остановлен', 'Traceback (most recent call last): OSError: [Errno 19] No such device'],
  ['stopped\nui: overlay\n', 'Stopped', 'error', '', '', 'Enable', 'Остановлен', ''],
  ['disabled\nui: native (QML patch active)\n', 'Disabled', 'off', '', '', 'Enable', 'Отключён', ''],
  ['missing\n', 'Not installed', 'error', '', 'Install from a PC: tools/earcng.sh', 'Retry', 'Не установлен', 'Установите с ПК: tools/earcng.sh'],
  ['weird\nui: overlay\n', 'Unknown', 'error', '', 'weird', 'Retry', 'Неизвестно', 'weird'],
  ['constructor\n', 'Unknown', 'error', '', 'constructor', 'Retry', 'Неизвестно', 'constructor'],
  ['', 'Unknown', 'error', '', '', 'Retry', 'Неизвестно', ''],
];
for (const [out, text, kind, ui, details, toggle, textRu, detailsRu] of statuses) {
  setup({ palm: 'en-US', out });
  const m = JSON.stringify(out);
  assert.equal(el.status.textContent, text, m);
  assert.equal(el.hero.attrs['data-state'], kind, m + ': кольцо');
  assert.equal(el.ui.textContent, ui, m + ': режим индикатора');
  assert.equal(el.details.textContent, details, m + ': подробности');
  assert.equal(el.toggle.textContent, toggle, m + ': кнопка');
  assert.equal(el.toggle.attrs['aria-disabled'], 'false', m);
  setup({ palm: 'ru-RU', out });
  assert.equal(el.status.textContent, textRu, m + ' (ru)');
  assert.equal(el.details.textContent, detailsRu, m + ': подробности (ru)');
}

// занятость: кнопка неактивна, вторая команда не запускается; ответ устаревшей команды игнорируется
let pending = null, execs = 0;
setup({ palm: 'en-US', exec: (cmd, cb) => { execs++; pending = cb; } });
assert.equal(el.status.textContent, 'Checking…', 'занятость тоже по-английски');
assert.equal(el.hero.attrs['data-state'], 'busy');
assert.equal(el.toggle.attrs['aria-disabled'], 'true');
el.toggle.onclick(); assert.equal(execs, 1, 'пока идёт проверка, переключатель не запускает вторую команду');
pending(null, 'running\nui: overlay\n'); assert.equal(el.status.textContent, 'Running');
assert.equal(el.toggle.attrs['aria-disabled'], 'false');
el.toggle.onclick(); assert.equal(execs, 2); assert.equal(el.status.textContent, 'Disabling…');
assert.equal(el.ui.textContent, '', 'во время команды режим индикатора скрыт');
pending(new Error('hbchannel: permission denied'));
assert.equal(el.status.textContent, 'Error');
assert.equal(el.hero.attrs['data-state'], 'error');
assert.equal(el.details.textContent, 'Homebrew Channel refused root access: check Root status in Homebrew Channel settings — '
  + 'hbchannel: permission denied', 'подсказка + текст ошибки сервиса как есть');
assert.equal(el.toggle.textContent, 'Retry');
el.toggle.onclick(); assert.equal(el.status.textContent, 'Checking…');
const calls = [];
setup({ palm: 'en-US', exec: (cmd, cb) => { calls.push([cmd, cb]); } });
el.test.onclick();
advance(260 * 7 + 900 * 3 + 1500 + 150);
assert.equal(doc.body.className, 'setup-mode');
assert.equal(calls.length, 2, 'после демо статус запрошен заново');
calls[1][1](null, 'disabled\n'); assert.equal(el.status.textContent, 'Disabled');
calls[0][1](null, 'running\n'); assert.equal(el.status.textContent, 'Disabled', 'поздний ответ прежней проверки не перезаписывает статус');
setup({ palm: 'en-US', exec: null });
assert.equal(el.status.textContent, 'Error');
assert.equal(el.details.textContent, 'No PalmServiceBridge: run the app on the TV');
setup({ palm: 'be-BY', exec: null });
assert.equal(el.status.textContent, 'Ошибка');
assert.equal(el.details.textContent, 'Нет PalmServiceBridge: запустите приложение на ТВ');

// уточнение через settingsservice (localeInfo.locales.UI) - асинхронно, только на экране настройки
let lb = setup({ palm: 'en-US', bridge: true });
assert.equal(lb.bridges.length, 1);
assert.deepEqual(lb.bridges[0].calls, [['luna://com.webos.settingsservice/getSystemSettings', { keys: ['localeInfo'] }]]);
expectLang(EN, 'до ответа settingsservice');
lb.bridges[0].onservicecallback(JSON.stringify({ returnValue: true, settings: { localeInfo: { locales: { UI: 'ru-RU', TV: 'ru-RU' } } } }));
expectLang(RU, 'ответ settingsservice переключает язык и перерисовывает статус');
for (const reply of [JSON.stringify({ returnValue: false, errorText: 'Denied' }), 'not json',
  JSON.stringify({ settings: { localeInfo: { locales: { UI: 42 } } } }), JSON.stringify({ settings: { localeInfo: { locales: {} } } }),
  JSON.stringify({ settings: { localeInfo: { locales: { UI: '!!' } } } })]) {
  lb = setup({ palm: 'ru-RU', bridge: true });
  lb.bridges[0].onservicecallback(reply);
  expectLang(RU, 'отказ/мусор settingsservice не меняет язык: ' + reply);
}
lb = setup({ palm: 'ru-RU', bridge: true, params: { src: 'cec', sid: 'L', seq: 1, volume: 44 } });
assert.equal(doc.body.className, 'overlay-mode');
assert.equal(lb.bridges.length, 0, 'показ громкости не делает запросов к сервисам');

// 11. выбор индикатора: кнопки только когда мост работает и есть QML; переключение - вторым нажатием
const QN = 'running\npython3: 3.10.4\nui: native (QML patch active)\nqml: yes\n';
const QO = 'running\nui: overlay\nqml: yes\n';
const mode = (id) => [el[id].attrs['aria-pressed'], el[id].attrs['aria-disabled'], el[id].className].join(' ');
setup({ palm: 'en-US', out: QN });
assert.equal(el.modes.hidden, false, 'работает + qml: yes -> выбор индикатора виден');
assert.equal(el['modes-label'].textContent, 'Volume indicator');
assert.equal(el['ui-native'].textContent, 'System');
assert.equal(el['ui-overlay'].textContent, 'Overlay');
assert.equal(mode('ui-native'), 'true false mode');
assert.equal(mode('ui-overlay'), 'false false mode');
assert.equal(el.ui.textContent, '', 'режим показан кнопками - строка режима не дублирует');
setup({ palm: 'en-US', out: QO });
assert.equal(mode('ui-native'), 'false false mode');
assert.equal(mode('ui-overlay'), 'true false mode');
const FAILED_EN = 'The system indicator did not start — the overlay is shown';
const choice = [   // [ответ, виден выбор, нажата, строка режима, подробности]
  ['running\nui: overlay\nqml: no (no QML compositor - webOS 11 Flutter UI?)\n', true, 'overlay', 'overlay', ''],
  ['running\nui: overlay\n', true, 'overlay', 'overlay', ''],
  ['disabled\nui: overlay\nqml: yes\n', true, 'overlay', '', ''],
  ['stopped\nui: overlay\nqml: yes\n', true, 'overlay', '', ''],
  ['missing\n', true, 'overlay', '', 'Install from a PC: tools/earcng.sh'],
  ['running\nui: native (QML patch inactive)\nqml: yes\n', false, 'overlay', 'overlay · system indicator unavailable', ''],
  ['running\nui: native (QML patch foreign)\nqml: yes\n', false, 'overlay', 'overlay · system indicator unavailable', ''],
  ['running\nui: overlay (system indicator disabled after a failed attempt)\nqml: yes\n', false, 'overlay', '', FAILED_EN],
  ['running\nui: native (QML patch inactive, disabled after a failed attempt)\nqml: yes\n', false, 'overlay', 'overlay · system indicator unavailable', FAILED_EN],
  ['running\nui: native (QML patch active, disabled after a failed attempt)\nqml: yes\n', false, 'native', '', ''],
  ['running\nui: overlay (system indicator disabled after a failed attempt)\nqml: no (no QML compositor - webOS 11 Flutter UI?)\n', true, 'overlay', 'overlay', FAILED_EN],
  ['stopped\nui: overlay (system indicator disabled after a failed attempt)\nqml: yes\n' + ERR, true, 'overlay', '', 'Traceback (most recent call last): OSError: [Errno 19] No such device'],
  ['running\r\nui: overlay\r\nqml: yes\r\n', false, 'overlay', '', ''],
];
for (const [out, hidden, pressed, ui, details] of choice) {
  setup({ palm: 'en-US', out });
  const m = JSON.stringify(out);
  assert.equal(el.modes.hidden, hidden, m + ': выбор индикатора');
  if (!hidden) assert.equal(el['ui-' + pressed].attrs['aria-pressed'], 'true', m + ': нажата ' + pressed);
  assert.equal(el.ui.textContent, ui, m + ': строка режима');
  assert.equal(el.details.textContent, details, m + ': подробности');
}

// подтверждение: первое нажатие - предупреждение, второе - "switch <режим>"; стрелка отменяет; текущий режим - ничего
let ex = [], reply = QN;
setup({ palm: 'en-US', exec: (cmd, cb) => { ex.push(cmd); cb(null, reply); } });
advance(30); assert.equal(doc.activeElement, el.toggle);
el['ui-native'].onclick();
assert.equal(ex.length, 1, 'уже системный индикатор - команда не нужна'); assert.equal(el.details.textContent, '');
el['ui-overlay'].focus(); el['ui-overlay'].onclick();
assert.equal(ex.length, 1, 'первое нажатие ничего не запускает');
assert.equal(el.details.textContent, 'Press again: the TV interface restarts, open apps will close');
assert.equal(mode('ui-overlay'), 'false false mode is-pending');
el['ui-native'].onclick();
assert.equal(el.details.textContent, '', 'нажатие текущего режима отменяет подтверждение');
assert.equal(mode('ui-overlay'), 'false false mode');
el['ui-overlay'].onclick(); assert.ok(el.details.textContent);
assert.ok(key(37)); assert.equal(el.details.textContent, '', 'стрелка отменяет подтверждение');
assert.equal(doc.activeElement, el['ui-native']);
assert.ok(!key(37)); assert.ok(key(39));
el['ui-overlay'].onclick(); assert.equal(ex.length, 1, 'после отмены снова нужно два нажатия');
reply = 'switching\npython3: 3.10.4\nui: native (QML patch active)\nqml: yes\n';
el['ui-overlay'].onclick();
assert.equal(ex.length, 2);
assert.match(ex[1], /^if \[ -f \/home\/root\/cec-volume\/remote-setup\.sh \]; then sh \/home\/root\/cec-volume\/remote-setup\.sh switch overlay; else S=; /);
assert.equal(el.status.textContent, 'Switching…');
assert.equal(el.hero.attrs['data-state'], 'busy');
assert.equal(el.details.textContent, 'The TV screen may go black for about 15 seconds, open apps will close');
assert.equal(el.modes.hidden, true, 'во время переключения выбор скрыт');
assert.equal(doc.activeElement, el.toggle, 'фокус со скрытой кнопки - на переключатель');
assert.equal(el.toggle.textContent, 'Disable'); assert.equal(el.toggle.attrs['aria-disabled'], 'true');
el.toggle.onclick(); assert.equal(ex.length, 2, 'во время переключения переключатель не нажимается');
advance(2999); assert.equal(ex.length, 2);
advance(1); assert.equal(ex.length, 3, 'опрос status каждые 3 с'); assert.match(ex[2], /sh "\$S" status;/);
assert.equal(el.status.textContent, 'Switching…');
reply = QO;
advance(3000); assert.equal(ex.length, 4);
assert.equal(el.status.textContent, 'Running'); assert.equal(el.details.textContent, '');
assert.equal(el.modes.hidden, false); assert.equal(mode('ui-overlay'), 'true false mode');
advance(10000); assert.equal(ex.length, 4, 'после переключения опрос прекращается');

// ошибка, видимая заранее: "switch error: ..." в подробностях, режим прежний
reply = QO + 'switch error: not applicable - StarfishVolumeView.qml: no unique line\n';
el['ui-native'].onclick(); el['ui-native'].onclick();
assert.match(ex.at(-1), /remote-setup\.sh switch native;/);
assert.equal(el.status.textContent, 'Running');
assert.equal(el.details.textContent, 'not applicable - StarfishVolumeView.qml: no unique line');
assert.equal(el.modes.hidden, false); assert.equal(mode('ui-overlay'), 'true false mode');
reply = 'running\nui: overlay (system indicator disabled after a failed attempt)\nqml: yes\nswitch error: trk501 lg-soundbar-volume-osd is active - disable it first\n';
el['ui-native'].onclick(); el['ui-native'].onclick();
assert.equal(el.details.textContent, 'trk501 lg-soundbar-volume-osd is active - disable it first', 'ошибка переключения важнее подсказки');

// навигация: вниз - кнопка текущего режима, вверх - та же колонка; без выбора вверх/вниз ничего не делают
reply = QN; setup({ palm: 'en-US', exec: (cmd, cb) => { ex.push(cmd); cb(null, reply); } });
advance(30);
assert.ok(!key(38)); assert.equal(doc.activeElement, el.toggle);
assert.ok(key(40)); assert.equal(doc.activeElement, el['ui-native'], 'вниз - текущий режим');
assert.ok(!key(40)); assert.ok(!key(37));
assert.ok(key(39)); assert.equal(doc.activeElement, el['ui-overlay']);
assert.ok(!key(39));
assert.ok(key(38)); assert.equal(doc.activeElement, el.test, 'вверх - та же колонка');
assert.ok(key(40)); assert.equal(doc.activeElement, el['ui-native']);
assert.ok(key(38)); assert.equal(doc.activeElement, el.toggle);
reply = QO; setup({ palm: 'en-US', exec: (cmd, cb) => { ex.push(cmd); cb(null, reply); } });
advance(30); assert.ok(key(39)); assert.ok(key(40)); assert.equal(doc.activeElement, el['ui-overlay'], 'вниз с «Тест» - текущий режим');
for (const code of [37, 38, 39, 40]) {
  doc.activeElement = null;
  assert.ok(key(code)); assert.equal(doc.activeElement, el.toggle, 'фокус потерян - на переключатель');
}

// занятость: выбор не нажимается; открытие во время переключения - ждать; Back останавливает опрос
let cb1 = null; ex = [];
setup({ palm: 'en-US', exec: (cmd, cb) => { ex.push(cmd); cb1 = cb; } });
cb1(null, QO); el.toggle.onclick(); assert.equal(el.status.textContent, 'Disabling…');
assert.equal(el.modes.hidden, false); assert.equal(mode('ui-native'), 'false true mode');
el['ui-native'].onclick(); el['ui-native'].onclick();
assert.equal(ex.length, 2); assert.equal(el.details.textContent, '', 'пока идёт команда, выбор не работает');
cb1(null, 'disabled\nui: overlay\nqml: yes\n'); assert.equal(el.modes.hidden, true);
el['ui-native'].onclick(); assert.equal(el.details.textContent, '', 'скрытый выбор не работает');
ex = []; reply = 'switching\nui: overlay\nqml: yes\n';
const lsw = setup({ palm: 'ru-RU', exec: (cmd, cb) => { ex.push(cmd); cb(null, reply); } });
assert.equal(el.status.textContent, 'Переключение…');
assert.equal(el.details.textContent, 'Экран ТВ может погаснуть примерно на 15 секунд, открытые приложения закроются');
assert.equal(el.toggle.textContent, 'Отключить'); assert.equal(el.modes.hidden, true);
assert.ok(key(461)); assert.equal(lsw.close, 1);
advance(10000); assert.equal(ex.length, 1, 'после Back опрос не продолжается');
reply = QN; setup({ palm: 'ru-RU', exec: (cmd, cb) => { ex.push(cmd); cb(null, reply); } });
assert.equal(el['modes-label'].textContent, 'Индикатор громкости');
assert.equal(el['ui-native'].textContent, 'Системный'); assert.equal(el['ui-overlay'].textContent, 'Оверлей');
el['ui-overlay'].onclick(); assert.equal(el.details.textContent, 'Нажмите ещё раз: интерфейс ТВ перезапустится, открытые приложения закроются');
reply = 'running\nui: overlay (system indicator disabled after a failed attempt)\nqml: yes\n';
setup({ palm: 'ru-RU', exec: (cmd, cb) => { ex.push(cmd); cb(null, reply); } });
assert.equal(el.details.textContent, 'Системный индикатор не включился — показывается оверлей');

// 12. после переключения remote-setup.sh открывает экран снова: params.switched -> итог в подробностях
const FAILED_RU = 'Системный индикатор не включился — показывается оверлей';
const switchedCases = [   // [switched, ответ status, язык, подробности]
  ['native', QN, 'ru-RU', 'Готово: включён системный индикатор'],
  ['native', QN, 'en-US', 'Done: the system indicator is on'],
  ['overlay', QO, 'ru-RU', 'Готово: включён оверлей'],
  ['overlay', QO, 'en-US', 'Done: the overlay is on'],
  ['native', 'running\nui: overlay (system indicator disabled after a failed attempt)\nqml: yes\n', 'ru-RU', FAILED_RU],
  ['native', QO, 'en-US', ''],                                  // режим не тот - без «Готово»
  ['overlay', QN, 'en-US', ''],
  ['native', 'disabled\nui: native (QML patch active)\nqml: yes\n', 'en-US', ''],
  ['native', QN + 'switch error: trk501 lg-soundbar-volume-osd is active - disable it first\n', 'en-US',
    'trk501 lg-soundbar-volume-osd is active - disable it first'],
  ['bogus', QN, 'en-US', ''],
];
for (const [sw, out, palm, details] of switchedCases) {
  setup({ palm, out, params: { switched: sw } });
  assert.equal(doc.body.className, 'setup-mode', 'switched=' + sw + ': экран настроек');
  assert.equal(el.details.textContent, details, 'switched=' + sw + ' ' + JSON.stringify(out));
}
setup({ palm: 'en-US', out: QN, params: JSON.stringify({ switched: 'native' }) });
assert.equal(el.details.textContent, 'Done: the system indicator is on', 'launchParams строкой JSON');
ex = []; reply = QN;
setup({ palm: 'en-US', exec: (cmd, cb) => { ex.push(cmd); cb(null, reply); }, params: { switched: 'native' } });
assert.equal(el.details.textContent, 'Done: the system indicator is on');
el.toggle.onclick(); assert.match(ex.at(-1), /remote-setup\.sh disable/);
assert.equal(el.details.textContent, '', 'новое действие - итог прежнего переключения не показывается');
reply = 'switching\nui: native (QML patch active)\nqml: yes\n';
const lre = setup({ palm: 'en-US', exec: (cmd, cb) => { ex.push(cmd); cb(null, reply); }, params: { switched: 'overlay' } });
assert.equal(el.status.textContent, 'Switching…', 'открыт до конца переключения - ждёт');
reply = QO; advance(3000);
assert.equal(el.details.textContent, 'Done: the overlay is on', 'итог после опроса');
lre.relaunch({});
assert.equal(el.details.textContent, '', 'снова из списка приложений - без итога');
lre.relaunch({ switched: 'overlay' });
assert.equal(el.details.textContent, 'Done: the overlay is on', 'relaunch открытого экрана с итогом');

// 14. Homebrew Channel: бэкенд в пакете приложения -> «Установить» / «Обновить»; понятные ошибки
const cancelTimers = () => timers.clear();                     // таймеры прежних экранов (опрос, 15 с ожидания hbchannel)
cancelTimers();
const HBAPP = '/media/developer/apps/usr/palm/applications/com.github.emoorpheus.earcng';
const MISSING_B = 'missing\npython3: 3.10.13; cec: /dev/cec0 ; args: none\nui: overlay\nqml: yes\napp: eArcNG 1.1.0 (' + HBAPP + ')\n' +
  'bundled: backend 1.1.0 in the app - Install on the settings screen\n';
const RUN_B = 'running\nui: overlay\nqml: yes\nbackend: 1.1.0\napp: eArcNG 1.1.0 (' + HBAPP + ')\n';
const UPD = 'running\nui: overlay\nqml: yes\nbackend: 1.1.0\napp: eArcNG 1.1.1 (' + HBAPP + ')\n' +
  'update: backend 1.1.1 in the app, installed 1.1.0 - Update on the settings screen\n';
let hx = [], hcb = null, hreply = MISSING_B;
const hexec = (cmd, cb) => { hx.push(cmd); if (hreply === null) hcb = cb; else cb(null, hreply); };
setup({ palm: 'en-US', exec: hexec });
assert.equal(el.status.textContent, 'Not installed');
assert.equal(el.hero.attrs['data-state'], 'off', 'бэкенд есть в пакете - не ошибка, а «ещё не установлен»');
assert.equal(el.toggle.textContent, 'Install');
assert.equal(el.details.textContent, 'Press Install: the bridge is set up from the app (root via Homebrew Channel)');
assert.equal(el.update.hidden, true); assert.equal(el.modes.hidden, true);
hreply = null;
el.toggle.onclick();
assert.equal(el.status.textContent, 'Installing…'); assert.equal(el.toggle.attrs['aria-disabled'], 'true');
assert.match(hx.at(-1), /^S=; for f in \/media\/developer\/[^;]*\/backend\/remote-setup\.sh \/media\/cryptofs\/[^;]*\/backend\/remote-setup\.sh; do .*sh "\$S" activate; else echo missing; fi$/);
assert.doesNotMatch(hx.at(-1), /cec-volume\/remote-setup/, 'activate - только скрипт из пакета приложения');
el.toggle.onclick(); assert.equal(hx.length, 2, 'во время установки вторая команда не запускается');
hcb(null, RUN_B);
assert.equal(el.status.textContent, 'Running'); assert.equal(el.toggle.textContent, 'Disable');
assert.equal(el.details.textContent, ''); assert.equal(el.update.hidden, true); assert.equal(el.modes.hidden, false);
hreply = MISSING_B; setup({ palm: 'ru-RU', exec: hexec });
assert.equal(el.toggle.textContent, 'Установить');
assert.equal(el.details.textContent, 'Нажмите «Установить»: мост поставится из приложения (root через Homebrew Channel)');
hreply = null; el.toggle.onclick(); assert.equal(el.status.textContent, 'Установка…');
hcb(new Error('error: trk501 lg-soundbar-volume-osd is running - two indicators would be shown. Disable it: touch /home/root/volume-osd/disable && reboot'));
assert.equal(el.status.textContent, 'Ошибка');
assert.equal(el.details.textContent, 'Работает trk501 lg-soundbar-volume-osd — сначала отключите его (см. README) — error: trk501 ' +
  'lg-soundbar-volume-osd is running - two indicators would be shown. Disable it: touch /home/root/volume-osd/disable && reboot');
assert.equal(el.toggle.textContent, 'Повторить', 'после ошибки - кнопка повтора');
hreply = 'missing\n'; el.toggle.onclick();
assert.match(hx.at(-1), /sh "\$S" status; else echo missing; fi$/,
  'после ошибки «Повторить» заново запрашивает status');

// обновление: пакет приложения несёт другой бэкенд
hreply = UPD; setup({ palm: 'en-US', exec: hexec });
assert.equal(el.status.textContent, 'Running'); assert.equal(el.toggle.textContent, 'Disable');
assert.equal(el.update.hidden, false); assert.equal(el.update.textContent, 'Update');
assert.equal(el.update.attrs['aria-disabled'], 'false');
assert.equal(el.details.textContent, 'The app brings backend 1.1.1 (installed 1.1.0) — press Update');
assert.equal(el.modes.hidden, false);
advance(30); assert.equal(doc.activeElement, el.toggle);
assert.ok(key(39)); assert.ok(key(39)); assert.equal(doc.activeElement, el.update, 'вправо, вправо - «Обновить»');
assert.ok(!key(39));
assert.ok(key(40)); assert.equal(doc.activeElement, el['ui-overlay'], 'вниз - текущий режим');
assert.ok(key(38)); assert.equal(doc.activeElement, el.test, 'вверх - та же колонка');
assert.ok(key(39)); assert.equal(doc.activeElement, el.update);
hreply = null; el.update.onclick();
assert.equal(el.status.textContent, 'Updating…'); assert.equal(el.update.attrs['aria-disabled'], 'true');
assert.match(hx.at(-1), /sh "\$S" activate; else echo missing; fi$/);
const nUpd = hx.length;
el.update.onclick(); assert.equal(hx.length, nUpd, 'во время обновления «Обновить» не запускает вторую команду');
el.toggle.onclick(); assert.equal(hx.length, nUpd, 'во время обновления переключатель не запускает команду');
assert.equal(hcb !== null, true);
hcb(null, RUN_B);
assert.equal(hx.length, nUpd); assert.equal(el.update.hidden, true, 'обновлено - кнопки нет');
assert.equal(doc.activeElement, el.toggle, 'фокус со скрытой «Обновить» - на переключатель');
assert.ok(key(39)); assert.ok(!key(39), '«Обновить» скрыта - правее «Теста» ничего');
el.update.onclick(); assert.equal(hx.length, nUpd, 'скрытая «Обновить» не работает');
const updates = [   // [ответ, язык, «Обновить» видна, кнопка, подробности]
  [UPD, 'ru-RU', false, 'Отключить', 'В приложении бэкенд 1.1.1 (установлен 1.1.0) — нажмите «Обновить»'],
  ['disabled\nui: overlay\nupdate: backend 1.1.1 in the app, installed 1.1.0 - Update on the settings screen\n', 'en-US', false, 'Enable',
    'The app brings backend 1.1.1 (installed 1.1.0) — press Update'],
  ['stopped\nupdate: backend 1.1.1 in the app, installed  - Update on the settings screen\n', 'en-US', false, 'Enable',
    'The app brings backend 1.1.1 (installed ?) — press Update'],
  [UPD + 'switch error: trk501 lg-soundbar-volume-osd is active - disable it first\n', 'en-US', false, 'Disable',
    'trk501 lg-soundbar-volume-osd is active - disable it first'],
  ['running\nui: overlay (system indicator disabled after a failed attempt)\nqml: yes\n' + UPD.split('\n')[5] + '\n', 'en-US', false, 'Disable',
    'The system indicator did not start — the overlay is shown'],
  ['missing\nupdate: backend 1.1.1 in the app, installed 1.1.0\n', 'en-US', true, 'Retry', 'Install from a PC: tools/earcng.sh'],
  ['running\nupdate: available\n', 'en-US', true, 'Disable', ''],
  ['switching\nui: overlay\n' + UPD.split('\n')[5] + '\n', 'en-US', true, 'Disable', 'The TV screen may go black for about 15 seconds, open apps will close'],
];
for (const [out, palm, hidden, toggle, details] of updates) {
  setup({ palm, out });
  const m = JSON.stringify(out);
  assert.equal(el.update.hidden, hidden, m + ': «Обновить»');
  assert.equal(el.toggle.textContent, toggle, m + ': кнопка');
  assert.equal(el.details.textContent, details, m + ': подробности');
}
cancelTimers();

// ошибки Homebrew Channel: подсказка + исходный текст (для issue)
const errorCases = [   // [текст ошибки, подсказка en, подсказка ru]
  ['Denied method call "exec" for category "/"', 'Homebrew Channel refused root access: check Root status in Homebrew Channel settings',
    'Homebrew Channel не дал root-доступ: проверьте Root status в настройках Homebrew Channel'],
  ['sh: can\'t create /home/root/x: Permission denied', 'Homebrew Channel refused root access: check Root status in Homebrew Channel settings', null],
  ['root-required', 'The command did not run as root: the TV must be rooted (Homebrew Channel → Root status)',
    'Команда выполнена не от root: нужен ТВ с root (Homebrew Channel → Root status)'],
  ['error: run as root', 'The command did not run as root: the TV must be rooted (Homebrew Channel → Root status)', null],
  ['Unknown method "exec" for category "/"', 'Homebrew Channel service not found: install or update Homebrew Channel',
    'Сервис Homebrew Channel не найден: установите или обновите Homebrew Channel'],
  ['Service does not exist: org.webosbrew.hbchannel.service.', 'Homebrew Channel service not found: install or update Homebrew Channel', null],
  ['error: python3 not found on this TV - the backend cannot run', 'No python3 on this TV — the bridge cannot run', 'На ТВ нет python3 — мост не может работать'],
  ['error: something else', '', ''],
];
for (const [msg, en, ru] of errorCases) {
  setup({ palm: 'en-US', exec: (cmd, cb) => cb(new Error(msg)) });
  assert.equal(el.status.textContent, 'Error', msg);
  assert.equal(el.hero.attrs['data-state'], 'error');
  assert.equal(el.details.textContent, en ? en + ' — ' + msg : msg, msg + ' (en)');
  assert.equal(el.update.hidden, true); assert.equal(el.toggle.textContent, 'Retry');
  if (ru !== null) {
    setup({ palm: 'ru-RU', exec: (cmd, cb) => cb(new Error(msg)) });
    assert.equal(el.details.textContent, ru ? ru + ' — ' + msg : msg, msg + ' (ru)');
  }
}
// тот же путь через PalmServiceBridge (ответ hbchannel exec): stderrString важнее errorText
for (const [reply, details] of [
  [{ returnValue: false, errorText: 'Denied method call "exec" for category "/"' },
    'Homebrew Channel refused root access: check Root status in Homebrew Channel settings — Denied method call "exec" for category "/"'],
  [{ returnValue: false, errorText: 'exit 1', stderrString: 'error: run as root' },
    'The command did not run as root: the TV must be rooted (Homebrew Channel → Root status) — error: run as root'],
  [{ returnValue: true, stdoutString: MISSING_B }, 'Press Install: the bridge is set up from the app (root via Homebrew Channel)'],
]) {
  const lbr = setup({ palm: 'en-US', exec: null, bridge: true });
  assert.equal(lbr.bridges.length, 2, 'язык + exec');
  assert.equal(lbr.bridges[1].calls[0][0], 'luna://org.webosbrew.hbchannel.service/exec');
  assert.match(lbr.bridges[1].calls[0][1].command, /sh "\$S" status;/);
  lbr.bridges[1].onservicecallback(JSON.stringify(reply));
  assert.equal(el.details.textContent, details, JSON.stringify(reply));
}
cancelTimers();
// ожидание ответа hbchannel: status - 15 с, установка (activate) - 60 с (на ТВ под HB она идёт ~13 с)
setup({ palm: 'en-US', exec: null, bridge: true });
advance(15001);
assert.equal(el.status.textContent, 'Error', 'status без ответа 15 с -> ошибка');
assert.match(el.details.textContent, /did not answer/);
cancelTimers();
const inst = setup({ palm: 'en-US', exec: null, bridge: true });
inst.bridges[1].onservicecallback(JSON.stringify({ returnValue: true, stdoutString: MISSING_B }));
el.toggle.onclick();
assert.equal(inst.bridges.length, 3, 'activate - новый вызов exec');
assert.match(inst.bridges[2].calls[0][1].command, /sh "\$S" activate;/);
advance(15001);
assert.equal(el.status.textContent, 'Installing…', 'activate: 15 с - ещё ждём');
advance(30000);
assert.equal(el.status.textContent, 'Installing…', 'activate: 45 с - ещё ждём');
inst.bridges[2].onservicecallback(JSON.stringify({ returnValue: true, stdoutString: RUN_B }));
assert.equal(el.status.textContent, 'Running', 'ответ через 45 с принят');
cancelTimers();
const lost = setup({ palm: 'en-US', exec: null, bridge: true });
lost.bridges[1].onservicecallback(JSON.stringify({ returnValue: true, stdoutString: MISSING_B }));
el.toggle.onclick();
advance(60001);
assert.equal(el.status.textContent, 'Error', 'activate без ответа 60 с -> ошибка');
assert.match(el.details.textContent, /did not answer/);
cancelTimers();

// команды экрана настроек в настоящем sh: какой remote-setup.sh запускается (пути - во временном каталоге)
const { execFileSync } = require('node:child_process');
const os = require('node:os');
const cmds = {};
setup({ palm: 'en-US', exec: (cmd, cb) => { cmds.status = cmd; cb(null, RUN_B); } });
setup({ palm: 'en-US', exec: (cmd, cb) => { if (/disable/.test(cmd)) cmds.disable = cmd; cb(null, RUN_B); } });
el.toggle.onclick();
setup({ palm: 'en-US', exec: (cmd, cb) => { if (/activate/.test(cmd)) cmds.activate = cmd; cb(null, MISSING_B); } });
el.toggle.onclick();
assert.deepEqual(Object.keys(cmds).sort(), ['activate', 'disable', 'status']);
const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'earcng-ui-'));
const runCmd = (cmd) => execFileSync('sh', ['-c', cmd.split('/home/root/').join(fake + '/home/root/').split('/media/').join(fake + '/media/')],
  { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const script = (dir, name) => { fs.mkdirSync(path.join(fake, dir), { recursive: true });
  fs.writeFileSync(path.join(fake, dir, 'remote-setup.sh'), 'echo "' + name + ' $1"\n'); };
const unscript = (dir) => fs.rmSync(path.join(fake, dir, 'remote-setup.sh'));
const INST = 'home/root/cec-volume', DEVB = 'media/developer/apps/usr/palm/applications/com.github.emoorpheus.earcng/backend';
const CRYB = 'media/cryptofs/apps/usr/palm/applications/com.github.emoorpheus.earcng/backend';
try {
  assert.deepEqual([runCmd(cmds.status), runCmd(cmds.disable), runCmd(cmds.activate)], ['missing', 'missing', 'missing'], 'ничего нет');
  script(INST, 'installed');
  assert.deepEqual([runCmd(cmds.status), runCmd(cmds.disable), runCmd(cmds.activate)], ['installed status', 'installed disable', 'missing'],
    'только установленный бэкенд (как 1.0.0, без пакета)');
  script(CRYB, 'cryptofs');
  assert.deepEqual([runCmd(cmds.status), runCmd(cmds.disable), runCmd(cmds.activate)], ['cryptofs status', 'installed disable', 'cryptofs activate']);
  script(DEVB, 'developer');
  assert.deepEqual([runCmd(cmds.status), runCmd(cmds.disable), runCmd(cmds.activate)], ['developer status', 'installed disable', 'developer activate'],
    'status/activate - из пакета приложения (developer раньше cryptofs), остальное - установленным');
  unscript(INST);
  assert.deepEqual([runCmd(cmds.status), runCmd(cmds.disable), runCmd(cmds.activate)], ['developer status', 'developer status', 'developer activate'],
    'без установленного бэкенда disable/enable показывают status из пакета');
} finally {
  fs.rmSync(fake, { recursive: true, force: true });
}

// 13. своё приложение eArcNG: appinfo.json, значки, id везде один
const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const info = JSON.parse(read('app/appinfo.json'));
const APP_ID = 'com.github.emoorpheus.earcng';
assert.equal(info.id, APP_ID);
assert.equal(info.title, 'eArcNG');
assert.equal(info.version, bridgeVersion, 'версия приложения = версия моста');
assert.equal(info.type, 'web'); assert.equal(info.main, 'index.html');
for (const [k, v] of Object.entries({ visible: true, transparent: true, defaultWindowType: 'card', handlesRelaunch: true,
  noSplashOnLaunch: true, spinnerOnLaunch: false, disableBackHistoryAPI: true, resolution: '1920x1080' })) {
  assert.deepEqual(info[k], v, 'appinfo.' + k + ' (окно card + плавающий оверлей без фокуса)');
}
function pngSize(f) {
  const b = fs.readFileSync(path.join(ROOT, 'app', f));
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', f + ' - PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}
assert.deepEqual(pngSize(info.icon), [130, 130], 'icon.png 130x130');
assert.deepEqual(pngSize(info.largeIcon), [256, 256], 'largeIcon.png 256x256');
assert.match(html, /<title>eArcNG<\/title>/);
assert.match(read('backend/cec_volume_bridge.py'), new RegExp('^DEFAULT_APP_ID = "' + APP_ID.replace(/\./g, '\\.') + '"$', 'm'), 'мост запускает eArcNG');
assert.match(read('backend/remote-setup.sh'), new RegExp('^APP_ID=\\$\\{APP_ID:-' + APP_ID.replace(/\./g, '\\.') + '\\}$', 'm'));
assert.ok(read('tools/earcng.sh').includes('/' + APP_ID + '/appinfo.json'), 'preflight ищет eArcNG');

// 15. кнопка «Тест» заблокирована во время действия (installing/switching/...), но доступна при checking
{
  let holdCb = null;
  setup({ palm: 'ru-RU', exec: (cmd, cb) => { holdCb = cb; } });
  assert.equal(el.test.attrs['aria-disabled'], 'false', 'во время checking «Тест» доступен');
  holdCb(null, RUN_B);
  el.toggle.onclick();
  assert.equal(el.hero.attrs['data-state'], 'busy');
  assert.equal(el.test.attrs['aria-disabled'], 'true', 'во время disabling «Тест» заблокирован');
  el.test.onclick();
  assert.equal(doc.body.className, 'setup-mode', 'во время действия «Тест» не переключает экран в overlay-mode');
  holdCb(null, 'disabled\n');
  assert.equal(el.test.attrs['aria-disabled'], 'false');
}

// 16. Audit regression tests: modes hidden on error/unknown, Test cancels checking, strict numeric validation, trimmed stderr
{
  // Error or unknown reply hides mode buttons and moves focus back to toggle
  let cb = null;
  setup({ palm: 'en-US', exec: (cmd, fn) => { cb = fn; } });
  cb(null, QN);
  assert.equal(el.modes.hidden, false);
  el['ui-overlay'].focus();
  el.toggle.onclick();
  cb(new Error('hbchannel: permission denied'));
  assert.equal(el.status.textContent, 'Error');
  assert.equal(el.modes.hidden, true, 'error state must hide System/Overlay buttons');
  assert.equal(doc.activeElement, el.toggle, 'focus must move off hidden mode button to toggle');

  setup({ palm: 'en-US', exec: (cmd, fn) => { cb = fn; } });
  cb(null, QN);
  assert.equal(el.modes.hidden, false);
  el.toggle.onclick();
  cb(null, 'bogus-state\n');
  assert.equal(el.status.textContent, 'Unknown');
  assert.equal(el.modes.hidden, true, 'unknown state must hide System/Overlay buttons');

  // Clicking Test during initial checking invalidates the in-flight callback so it cannot start switching poll during demo
  let execCalls = 0, firstCb = null;
  setup({ palm: 'en-US', exec: (cmd, fn) => { execCalls++; if (execCalls === 1) firstCb = fn; } });
  el.test.onclick();
  assert.equal(doc.body.className, 'overlay-mode');
  firstCb(null, 'switching\nui: overlay\nqml: yes\n');
  advance(3500);
  assert.equal(execCalls, 1, 'stale checking reply during demo must not schedule switching poll');
  cancelTimers();

  // Accept/num reject null, empty string, and booleans instead of coercing them to 0/1
  const bad = instance({ src: 'cec', sid: 'v1', seq: 1, volume: 30, fade: '', keep: '' });
  assert.equal(el['osd-value'].textContent, '30');
  assert.equal(el.osd.style.props['--osd-fade'], '150ms', 'empty fade must fall back to default 150ms');
  bad.relaunch({ src: 'cec', sid: 'v1', seq: 2, volume: null });
  assert.equal(el['osd-value'].textContent, '30', 'volume: null must be rejected');
  bad.relaunch({ src: 'cec', sid: 'v1', seq: 3, volume: '' });
  assert.equal(el['osd-value'].textContent, '30', 'volume: "" must be rejected');
  bad.relaunch({ src: 'cec', sid: 'v1', seq: 4, volume: true });
  assert.equal(el['osd-value'].textContent, '30', 'volume: true must be rejected');
  cancelTimers();

  // Whitespace-only stderrString falls back to errorText
  const lbr = setup({ palm: 'en-US', exec: null, bridge: true });
  lbr.bridges[1].onservicecallback(JSON.stringify({ returnValue: false, stderrString: '  \n\t ', errorText: 'Denied method call "exec"' }));
  assert.match(el.details.textContent, /Denied method call "exec"/, 'whitespace-only stderrString must fall back to errorText');
  cancelTimers();
}

// 17. Phase 2 regression tests: F1-F15, Contract 1, Contract 3, strict ES5
{
  // ES5 static syntax check on app/overlay.js (strip comments, strings, and regex literals)
  function stripJsNonCode(src) {
    let out = '', i = 0, prev = '';
    const rePrev = new Set(['', '(', '[', '{', ',', ';', ':', '=', '!', '?', '&', '|', '~', '^', '+', '-', '*', '%', '<', '>']);
    const reKw = new Set(['return', 'typeof', 'void', 'delete', 'throw', 'case', 'in', 'instanceof', 'new', 'else', 'do']);
    let prevWord = '';
    while (i < src.length) {
      const ch = src[i], nx = src[i + 1];
      if (ch === '/' && nx === '/') {
        while (i < src.length && src[i] !== '\n') i++;
        continue;
      }
      if (ch === '/' && nx === '*') {
        i += 2;
        while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
        i += 2;
        out += ' ';
        continue;
      }
      if (ch === '\'' || ch === '"') {
        const q = ch;
        i++;
        while (i < src.length && src[i] !== q) {
          if (src[i] === '\\') i++;
          i++;
        }
        i++;
        out += '""';
        prev = '"';
        prevWord = '';
        continue;
      }
      if (ch === '/' && (rePrev.has(prev) || reKw.has(prevWord))) {
        i++;
        let inClass = false;
        while (i < src.length) {
          if (src[i] === '\\') { i += 2; continue; }
          if (src[i] === '[') inClass = true;
          else if (src[i] === ']') inClass = false;
          else if (src[i] === '/' && !inClass) { i++; break; }
          i++;
        }
        while (i < src.length && /[a-z]/i.test(src[i])) i++;
        out += '/r/';
        prev = 'r';
        prevWord = '';
        continue;
      }
      if (/[A-Za-z0-9_$]/.test(ch)) {
        let w = '';
        while (i < src.length && /[A-Za-z0-9_$]/.test(src[i])) { w += src[i]; i++; }
        out += w;
        prev = w[w.length - 1];
        prevWord = w;
        continue;
      }
      out += ch;
      if (!/\s/.test(ch)) { prev = ch; prevWord = ''; }
      i++;
    }
    return out;
  }
  const stripped = stripJsNonCode(code);
  assert.doesNotMatch(stripped, /`/, 'ES5 check: no template literals');
  assert.doesNotMatch(stripped, /=>/, 'ES5 check: no arrow functions');
  assert.doesNotMatch(stripped, /\.\.\./, 'ES5 check: no spread/rest');
  assert.doesNotMatch(stripped, /(?<![.$])\b(?:let|const|class)\b(?!\s*:)/, 'ES5 check: no let/const/class');
  assert.doesNotMatch(stripped, /\bObject\.assign\b/, 'ES5 check: no Object.assign');
  assert.doesNotMatch(stripped, /\.includes\s*\(/, 'ES5 check: no Array/String.prototype.includes');
  assert.doesNotMatch(stripped, /\b(?:var|function\s*\w*\s*\()\s*[\[{]/, 'ES5 check: no destructuring');
  assert.doesNotMatch(stripped, /function[^(]*\([^)]*=/, 'ES5 check: no default parameters');

  // F1: watchFrames stops at appearMax when document.hidden stays true, cancels rAF on hide/cancelAll, no infinite extend
  {
    let nextRaf = 0;
    const rafQ = new Map(), cancelledRafs = [];
    function mkRaf(params) {
      const lg = { close: 0, activate: 0 };
      const w = Object.assign({}, win, {
        close() { lg.close++; },
        requestAnimationFrame(fn) { const id = ++nextRaf; rafQ.set(id, fn); return id; },
        cancelAnimationFrame(id) { cancelledRafs.push(id); rafQ.delete(id); },
        PalmSystem: Object.assign({}, win.PalmSystem, { launchParams: params, activate() { lg.activate++; } }),
      });
      w.window = w;
      vm.runInNewContext(code, w);
      const tick = () => { const list = [...rafQ.values()]; rafQ.clear(); list.forEach((fn) => fn(now)); };
      return { lg, tick, relaunch: (p) => { w.PalmSystem.launchParams = p; return w.webOSRelaunch(); } };
    }
    doc.hidden = true;
    rafQ.clear(); cancelledRafs.length = 0;
    const f1a = mkRaf({ src: 'cec', sid: 'f1a', seq: 1, volume: 20 });
    assert.equal(rafQ.size, 1, 'watchFrames schedules initial rAF');
    advance(500); f1a.tick();
    assert.equal(rafQ.size, 1, 'still before appearMax');
    advance(1000); // t=1500: initial ttl reached; stalled() keeps it alive because hidden gap < appearMax
    assert.ok(cls('show'), 'stalled keeps overlay alive before appearMax');
    advance(1600); // t=3100: past appearMax
    f1a.tick();
    assert.equal(rafQ.size, 0, 'watchFrames must stop requesting frames after appearMax while hidden');
    advance(200);
    assert.ok(!cls('show'), 'overlay must hide once appearMax passes even with gapped hidden frames');
    assert.equal(f1a.lg.close, 1);

    // Gapped frame at t=2800 while document.hidden stays true must NOT extend hide deadline past appearMax (3000)
    doc.hidden = true;
    rafQ.clear(); cancelledRafs.length = 0;
    const f1b = mkRaf({ src: 'cec', sid: 'f1b', seq: 1, volume: 21 });
    advance(2800); f1b.tick(); // gap > frameGap while hidden; must NOT call armHide(1500) -> 4300
    advance(100); // t=2900: stall ended (2900-2800 <= 120), hides immediately instead of extending to 4300
    assert.ok(!cls('show'), 'gapped hidden frame must not extend hide deadline');
    assert.equal(f1b.lg.close, 0);
    advance(149);
    assert.equal(f1b.lg.close, 0);
    advance(1);
    assert.equal(f1b.lg.close, 1);
    doc.hidden = false;
    cancelTimers();

    // Entering setup cancels pending rAF
    doc.hidden = true;
    rafQ.clear(); cancelledRafs.length = 0;
    const f1s = mkRaf({ src: 'cec', sid: 'f1s', seq: 1, volume: 21 });
    f1s.relaunch({});
    assert.ok(cancelledRafs.length >= 1, 'entering setup must cancel pending requestAnimationFrame');
    assert.equal(rafQ.size, 0);
    doc.hidden = false;
    cancelTimers();

    // Hide path cancels pending rAF when appearMax already elapsed without another frame
    doc.hidden = true;
    rafQ.clear(); cancelledRafs.length = 0;
    mkRaf({ src: 'cec', sid: 'f1c', seq: 1, volume: 22 });
    const pendingRafId = [...rafQ.keys()][0];
    advance(3200);
    assert.ok(cancelledRafs.includes(pendingRafId), 'armHide must cancel pending rAF on hide');
    doc.hidden = false;
    cancelTimers();
  }

  // F2: PalmServiceBridge exec & locale lifecycle, cancel on Back/Test/re-exec/show, null JSON, unguarded applyLang
  {
    const l1 = setup({ palm: 'en-US', exec: null, bridge: true });
    assert.equal(l1.bridges.length, 2);
    const localeBr = l1.bridges[0], execBr = l1.bridges[1];
    assert.equal(localeBr.cancelled, 0);
    assert.equal(execBr.cancelled, 0);
    // Back closes setup and cancels both bridges and clears callbacks
    assert.ok(key(461));
    assert.equal(localeBr.cancelled, 1, 'Back must cancel locale bridge');
    assert.equal(execBr.cancelled, 1, 'Back must cancel exec bridge');
    assert.equal(localeBr.onservicecallback, null, 'locale onservicecallback cleared on cancel');
    assert.equal(execBr.onservicecallback, null, 'exec onservicecallback cleared on cancel');
    cancelTimers();

    // New rootExec cancels previous exec bridge
    const l2 = setup({ palm: 'en-US', exec: null, bridge: true });
    l2.bridges[1].onservicecallback(JSON.stringify({ returnValue: true, stdoutString: QN }));
    assert.equal(l2.bridges[1].cancelled, 1, 'exec bridge cancelled upon completion');
    assert.equal(l2.bridges[1].onservicecallback, null, 'exec callback cleared upon completion');
    el.toggle.onclick();
    const secondExec = l2.bridges[2];
    assert.equal(secondExec.cancelled, 0);
    el.test.onclick();
    assert.equal(secondExec.cancelled, 0, 'during disabling, Test is blocked and does not cancel exec');
    secondExec.onservicecallback(JSON.stringify({ returnValue: true, stdoutString: 'disabled\n' }));
    cancelTimers();

    // Clicking Test during checking cancels both locale and exec bridges
    const l3 = setup({ palm: 'en-US', exec: null, bridge: true });
    el.test.onclick();
    assert.equal(l3.bridges[0].cancelled, 1, 'Test cancels locale bridge');
    assert.equal(l3.bridges[1].cancelled, 1, 'Test cancels exec bridge');
    cancelTimers();

    // JSON null / primitive reply from hbchannel must return badReply instead of throwing
    for (const raw of ['null', '42', '"oops"', '[]']) {
      const l4 = setup({ palm: 'en-US', exec: null, bridge: true });
      l4.bridges[1].onservicecallback(raw);
      assert.equal(el.status.textContent, 'Error', 'raw=' + raw);
      assert.equal(el.details.textContent, 'Invalid service reply', 'raw=' + raw);
      cancelTimers();
    }

    // Leaving hidden setup via non-preview overlay cancels locale/exec and stale locale reply does not mutate setup UI or steal focus
    doc.hidden = false;
    const l5 = setup({ palm: 'en-US', exec: null, bridge: true });
    const oldLocaleCb = l5.bridges[0].onservicecallback;
    const oldExec = l5.bridges[1];
    doc.hidden = true;
    l5.relaunch({ src: 'cec', sid: 'f2', seq: 1, volume: 33 });
    assert.equal(doc.body.className, 'overlay-mode');
    assert.equal(l5.bridges[0].cancelled, 1, 'non-preview overlay cancels locale bridge');
    assert.equal(oldExec.cancelled, 1, 'non-preview overlay cancels exec bridge');
    const prevActive = doc.activeElement;
    if (typeof oldLocaleCb === 'function') {
      oldLocaleCb(JSON.stringify({ settings: { localeInfo: { locales: { UI: 'ru-RU' } } } }));
    }
    assert.equal(doc.body.className, 'overlay-mode');
    assert.equal(doc.activeElement, prevActive, 'stale locale reply must not steal focus in overlay mode');
    doc.hidden = false;
    cancelTimers();
  }

  // F3 / Contract 1: deferred QML patch waiting state (EN + RU, priority, 2-press System & Overlay)
  {
    const WAIT_LINE = 'ui: native (QML patch inactive, waiting for home screen or standby)';
    const WAIT_UI_EN = 'system indicator · waiting for home screen or standby';
    const WAIT_UI_RU = 'системный индикатор · ждёт главный экран или standby';
    const WAIT_HINT_EN = 'The system indicator will activate on the home screen or in standby (press System twice to apply now)';
    const WAIT_HINT_RU = 'Системный индикатор включится на главном экране или в standby (нажмите «Системный» дважды, чтобы применить сейчас)';
    const QW = 'running\npython3: 3.10.4\n' + WAIT_LINE + '\nqml: yes\n';
    const QW_UPD = QW + 'update: backend 1.2.2 in the app, installed 1.2.1 - Update on the settings screen\n';
    const QW_FAIL = 'running\n' + WAIT_LINE + '\nui: native (failed attempt)\nqml: yes\n';
    const QW_SW_ERR = QW + 'switch error: blocked\n';

    setup({ palm: 'en-US', out: QW });
    assert.equal(el.status.textContent, 'Running');
    assert.equal(el.hero.attrs['data-state'], 'ok');
    assert.equal(el.modes.hidden, false);
    assert.equal(el.ui.textContent, WAIT_UI_EN, 'uiNativeWait must show even when mode buttons are visible');
    assert.equal(el['ui-native'].attrs['aria-pressed'], 'true', 'uiNativeWait sets mode=native');
    assert.equal(el['ui-overlay'].attrs['aria-pressed'], 'false');
    assert.equal(el.details.textContent, WAIT_HINT_EN);

    setup({ palm: 'ru-RU', out: QW });
    assert.equal(el.ui.textContent, WAIT_UI_RU);
    assert.equal(el.details.textContent, WAIT_HINT_RU);

    // Priority: switch error > nativeFailed > nativeDeferred > updateHint
    setup({ palm: 'en-US', out: QW_UPD });
    assert.equal(el.details.textContent, WAIT_HINT_EN, 'nativeDeferred takes priority over updateHint');
    setup({ palm: 'en-US', out: QW_FAIL });
    assert.equal(el.details.textContent, 'The system indicator did not start — the overlay is shown', 'nativeFailed takes priority over nativeDeferred');
    setup({ palm: 'en-US', out: QW_SW_ERR });
    assert.equal(el.details.textContent, 'blocked', 'switch error takes priority over nativeDeferred');
    setup({ palm: 'en-US', out: QW, params: { switched: 'native' } });
    assert.equal(el.details.textContent, WAIT_HINT_EN, 'switched=native with waiting status shows nativeDeferred');

    // Without qml: yes
    setup({ palm: 'en-US', out: 'running\n' + WAIT_LINE + '\n' });
    assert.equal(el.modes.hidden, true);
    assert.equal(el.ui.textContent, WAIT_UI_EN);
    assert.equal(el.details.textContent, WAIT_HINT_EN);

    // Clicking System twice sends switch native; clicking Overlay twice sends switch overlay
    const wcmds = [];
    setup({ palm: 'en-US', exec: (cmd, cb) => { wcmds.push(cmd); cb(null, QW); } });
    el['ui-native'].onclick();
    assert.equal(wcmds.length, 1, 'first click on System while waiting asks for confirmation');
    assert.equal(el.details.textContent, 'Press again: the TV interface restarts, open apps will close');
    el['ui-native'].onclick();
    assert.equal(wcmds.length, 2, 'second click on System while waiting executes switch native');
    assert.match(wcmds[1], /remote-setup\.sh switch native;/);

    const ocmds = [];
    setup({ palm: 'en-US', exec: (cmd, cb) => { ocmds.push(cmd); cb(null, QW); } });
    el['ui-overlay'].onclick();
    assert.equal(ocmds.length, 1);
    el['ui-overlay'].onclick();
    assert.equal(ocmds.length, 2);
    assert.match(ocmds[1], /remote-setup\.sh switch overlay;/);
    cancelTimers();
  }

  // F4: Test demo edge cases (Back/Esc exits demo, hidden closes demo, non-preview show cancels demo/poll/exec)
  {
    const d1 = setup({ palm: 'en-US', out: QN });
    el.test.onclick();
    assert.equal(doc.body.className, 'overlay-mode');
    assert.ok(key(461), 'Back during preview demo must be handled');
    assert.equal(doc.body.className, 'setup-mode', 'Back during preview demo returns to setup');
    assert.equal(d1.close, 0);
    el.test.onclick();
    assert.equal(doc.body.className, 'overlay-mode');
    assert.ok(key(27), 'Esc during preview demo must be handled');
    assert.equal(doc.body.className, 'setup-mode', 'Esc during preview demo returns to setup');
    cancelTimers();

    // visibilitychange hidden closes preview overlay, does NOT close non-preview overlay
    const d2 = setup({ palm: 'en-US', out: QN });
    el.test.onclick();
    doc.hidden = true;
    listeners.visibilitychange();
    assert.equal(d2.close, 1, 'hidden during preview closes window');
    doc.hidden = false;
    const d3 = instance({ src: 'cec', sid: 'f4n', seq: 1, volume: 25 });
    doc.hidden = true;
    listeners.visibilitychange();
    assert.equal(d3.lg.close, 0, 'hidden during non-preview overlay must NOT close window');
    doc.hidden = false;
    cancelTimers();

    // demo(i) closes if document.hidden becomes true before next tick
    const d4 = setup({ palm: 'en-US', out: QN });
    el.test.onclick();
    doc.hidden = true;
    advance(260);
    assert.equal(d4.close, 1, 'demo tick while hidden closes window');
    doc.hidden = false;
    cancelTimers();

    // Non-preview show() during demo cancels demo timer and keeps overlay value
    const d5 = setup({ palm: 'en-US', out: QN });
    el.test.onclick();
    assert.equal(el['osd-value'].textContent, '18');
    doc.hidden = true;
    d5.relaunch({ src: 'cec', sid: 'f4o', seq: 1, volume: 77 });
    doc.hidden = false;
    advance(1000);
    assert.equal(el['osd-value'].textContent, '77', 'demo must not overwrite non-preview overlay');
    cancelTimers();
  }

  // F5: keepalive relaunch omitting variant/pos resets to badge / center-right
  {
    const k = instance({ src: 'cec', sid: 'f5', seq: 1, volume: 30, variant: 'ring', pos: 'top-left', keep: 10000 });
    assert.equal(el.osd.attrs['data-variant'], 'ring');
    assert.equal(el.osd.attrs['data-pos'], 'top-left');
    advance(1500 + 150);
    assert.equal(k.lg.close, 0);
    k.relaunch({ src: 'cec', sid: 'f5', seq: 2, volume: 31, keep: 10000 });
    assert.equal(el.osd.attrs['data-variant'], 'badge', 'omitted variant resets to badge');
    assert.equal(el.osd.attrs['data-pos'], 'center-right', 'omitted pos resets to center-right');
    cancelTimers();
  }

  // F6: deduplicate webOSRelaunch for showSetup within 300ms
  {
    let scount = 0;
    const d = setup({ palm: 'en-US', params: { switched: 'native' }, exec: (cmd, cb) => { scount++; cb(null, QN); } });
    assert.equal(scount, 1);
    d.relaunch({ switched: 'native' });
    assert.equal(scount, 1, 'duplicate relaunch with same switched key within 300ms is ignored');
    d.relaunch({ switched: 'overlay' });
    assert.equal(scount, 2, 'different switched key runs immediately');
    advance(300);
    d.relaunch({ switched: 'overlay' });
    assert.equal(scount, 3, 'same key after 300ms runs again');
    doc.hidden = true;
    listeners.visibilitychange();
    doc.hidden = false;
    d.relaunch({ switched: 'overlay' });
    assert.equal(scount, 4, 'after hiding, lastSetup resets so next relaunch runs');
    cancelTimers();
  }

  // F7 / Contract 3: NTP-safe monotonic timing via performance.now() and ka/kt contract
  {
    let perfNow = 1000, wallNow = 1.7e12;
    const lg = { close: 0, activate: 0 };
    const mTimers = new Map();
    let mId = 0;
    function mAdvance(ms) {
      const target = perfNow + ms;
      for (;;) {
        let best = null;
        for (const [id, t] of mTimers) if (t.due <= target && (!best || t.due < best[1].due)) best = [id, t];
        if (!best) break;
        mTimers.delete(best[0]);
        const delta = best[1].due - perfNow;
        perfNow = best[1].due;
        wallNow += delta;
        best[1].fn();
      }
      wallNow += target - perfNow;
      perfNow = target;
    }
    const mw = Object.assign({}, win, {
      Date: { now: () => wallNow },
      performance: { now: () => perfNow },
      setTimeout(fn, ms) { mTimers.set(++mId, { fn, due: perfNow + ms }); return mId; },
      clearTimeout(id) { mTimers.delete(id); },
      close() { lg.close++; },
      PalmSystem: Object.assign({}, win.PalmSystem, {
        launchParams: { src: 'cec', sid: 'f7', seq: 1, volume: 20 },
        activate() { lg.activate++; },
      }),
    });
    mw.window = mw;
    doc.hidden = false;
    vm.runInNewContext(code, mw);
    mAdvance(1000);
    wallNow -= 3600 * 1000; // simulate NTP jumping wall clock backwards by 1 hour
    mw.PalmSystem.launchParams = { src: 'cec', sid: 'f7', seq: 2, volume: 21, ka: 300, kt: wallNow - 500 };
    mw.webOSRelaunch();
    mAdvance(1199);
    assert.ok(cls('show'), 'ka=300 hides 1200ms after relaunch regardless of NTP jump');
    mAdvance(1);
    assert.ok(!cls('show'));
    mAdvance(150);
    assert.equal(lg.close, 1);

    // Invalid ka falls back to kt
    wallNow = 1.7e12;
    lg.close = 0;
    mw.PalmSystem.launchParams = { src: 'cec', sid: 'f7b', seq: 1, volume: 22 };
    vm.runInNewContext(code, mw);
    mAdvance(1000);
    mw.PalmSystem.launchParams = { src: 'cec', sid: 'f7b', seq: 2, volume: 23, ka: -1, kt: wallNow - 250 };
    mw.webOSRelaunch();
    mAdvance(1249);
    assert.ok(cls('show'), 'invalid ka falls back to valid kt');
    mAdvance(1);
    assert.ok(!cls('show'));
    mTimers.clear();

    // lastSetup deduplication uses performance.now() even when wall clock jumps backwards
    let f7SetupCalls = 0;
    mw.earcRootExec = (cmd, cb) => { f7SetupCalls++; cb(null, QN); };
    mw.PalmSystem.launchParams = { switched: 'native' };
    vm.runInNewContext(code, mw);
    assert.equal(f7SetupCalls, 1);
    wallNow -= 60000;
    mAdvance(100);
    mw.PalmSystem.launchParams = { switched: 'native' };
    mw.webOSRelaunch();
    assert.equal(f7SetupCalls, 1, 'lastSetup dedup uses monotonic clock despite wall-clock jump');
    mAdvance(200);
    mw.webOSRelaunch();
    assert.equal(f7SetupCalls, 2, 'after 300ms monotonic, relaunch runs again');
    delete mw.earcRootExec;
    mTimers.clear();
  }

  // F8: Retry button on error/unknown/missing (without bundled), Enable on stopped
  {
    const cmds8 = [];
    setup({ palm: 'en-US', exec: (cmd, cb) => { cmds8.push(cmd); cb(null, 'missing\n'); } });
    assert.equal(el.toggle.textContent, 'Retry');
    el.toggle.onclick();
    assert.equal(cmds8.length, 2);
    assert.match(cmds8[1], /sh "\$S" status; else echo missing; fi$/);

    setup({ palm: 'ru-RU', out: 'missing\n' });
    assert.equal(el.toggle.textContent, 'Повторить');

    const cmdsStop = [];
    setup({ palm: 'en-US', exec: (cmd, cb) => { cmdsStop.push(cmd); cb(null, 'stopped\nui: overlay\n'); } });
    assert.equal(el.toggle.textContent, 'Enable', 'stopped keeps Enable button');
    el.toggle.onclick();
    assert.match(cmdsStop[1], /remote-setup\.sh enable;/);
    cancelTimers();
  }

  // F9: location.pathname prefers matching allowlisted appBase; untrusted path ignored
  {
    const cmds9 = [];
    setup({
      palm: 'en-US',
      location: { pathname: '/media/cryptofs/apps/usr/palm/applications/com.github.emoorpheus.earcng/index.html' },
      exec: (cmd, cb) => { cmds9.push(cmd); cb(null, RUN_B); },
    });
    assert.match(cmds9[0], /for f in \/media\/cryptofs\/apps\/[^ ]+ \/media\/developer\/apps\/[^ ]+ /,
      'cryptofs pathname must put cryptofs first');

    const cmds9b = [];
    setup({
      palm: 'en-US',
      location: { pathname: '/tmp/evil/com.github.emoorpheus.earcng/index.html' },
      exec: (cmd, cb) => { cmds9b.push(cmd); cb(null, RUN_B); },
    });
    assert.match(cmds9b[0], /for f in \/media\/developer\/apps\/[^ ]+ \/media\/cryptofs\/apps\/[^ ]+ /,
      'untrusted pathname must keep default developer-first order');
    cancelTimers();
  }

  // F10: accept() rejects prototype src & invalid seq without poisoning last.seq; render() bounds max
  {
    const k10 = instance({ src: 'cec', sid: 'f10', seq: 5, volume: 40 });
    for (const badSrc of ['toString', 'constructor', '__proto__']) {
      k10.relaunch({ src: badSrc, sid: 'f10', seq: 99, volume: 11 });
      assert.equal(el['osd-value'].textContent, '40', 'prototype src rejected: ' + badSrc);
    }
    for (const badSeq of [null, '', true, false, 'abc', NaN, Infinity]) {
      k10.relaunch({ src: 'cec', sid: 'f10', seq: badSeq, volume: 12 });
      assert.equal(el['osd-value'].textContent, '40', 'invalid seq rejected: ' + String(badSeq));
    }
    k10.relaunch({ src: 'cec', sid: 'f10', seq: 6, volume: 41 });
    assert.equal(el['osd-value'].textContent, '41', 'valid seq after rejected seq still accepted');
    for (const badMax of [true, Infinity, 0, -5, 1001]) {
      k10.relaunch({ src: 'cec', sid: 'f10m' + String(badMax), seq: 1, volume: 50, max: badMax });
      assert.equal(el.osd.style.props['--level'], '0.5', 'invalid max falls back to 100: ' + String(badMax));
    }
    cancelTimers();
  }

  // F11-F14: CSS invariants
  {
    const css = fs.readFileSync(path.join(ROOT, 'app', 'overlay.css'), 'utf8');
    const noteMatch = /\.setup-note\s*\{([^}]*)\}/.exec(css);
    assert.ok(noteMatch, '.setup-note rule exists');
    assert.match(noteMatch[1], /max-height:\s*4\.8em/);
    assert.match(noteMatch[1], /padding:\s*0\s+32px/);
    assert.match(noteMatch[1], /-webkit-line-clamp:\s*3/);
    assert.match(noteMatch[1], /overflow-wrap:\s*break-word/);

    assert.ok(css.indexOf('.btn:not([aria-disabled="true"]):hover') >= 0, '.btn hover rule');
    assert.ok(css.indexOf('.btn:not([aria-disabled="true"]):hover') < css.indexOf('.btn:focus'), '.btn hover before focus');
    assert.ok(css.indexOf('.mode:not([aria-disabled="true"]):hover') >= 0, '.mode hover rule');
    assert.ok(css.indexOf('.mode:not([aria-disabled="true"]):hover') < css.indexOf('.mode:focus'), '.mode hover before focus');
    assert.match(css, /\.btn\[aria-disabled="true"\][^}]*cursor:\s*default/);
    assert.match(css, /\.mode\[aria-disabled="true"\][^}]*cursor:\s*default/);

    assert.doesNotMatch(css, /\.hero-arc\s*\{[^}]*transform-origin:\s*120px\s+120px/);
    assert.match(css, /\.hero\[data-state="busy"\]\s+\.hero-ring\s*\{[^}]*animation:\s*hero-spin/);
    assert.match(css, /@keyframes\s+hero-spin\s*\{\s*from\s*\{\s*transform:\s*rotate\(-90deg\);\s*\}\s*to\s*\{\s*transform:\s*rotate\(270deg\);\s*\}\s*\}/);
    assert.ok(css.indexOf('.osd.is-muted .ring-fill') < css.indexOf('.osd.is-zero .ring-fill'), 'is-zero overrides is-muted on ring-fill');
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.osd,\s*\.osd-fill,\s*\.osd-knob,\s*\.ring-fill\s*\{\s*transition:\s*none;\s*\}\s*\.osd\.is-bump\s+\.osd-value,\s*\.osd\.is-bump\s+\.osd-knob\s*\{\s*animation:\s*none;\s*\}\s*\}/);
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.hero-ring,\s*\.hero-arc,\s*\.hero-wave\s*\{\s*animation:\s*none\s*!important;\s*transition:\s*none;\s*\}\s*\}/);
  }
}

console.log('overlay lifecycle tests: ALL PASSED');
