// Соколина варта: цикл гри, керування, завдання, прилади.
import * as THREE from 'three';
import { scene, sun, TIMES, setTime, updateWorld, cullChunks, loadPart, loadWaves, heightAt, clearHoles, U } from './world.js';
import { Plane } from './plane.js';
import { CRAFT, CATS } from './models.js';
import { buildShips, resetShips, updateShips, shipsInfo } from './ships.js';
import { Missiles } from './missiles.js';
import { Wreck } from './wreck.js';
import { loadBridge, bindBridge, updateBridge, resetBridge, bridgeInfo, archState, deckAt } from './bridge.js';
import { Battle, FIELD, DRONES, BELT } from './battle.js';
import { Flak, LEVELS } from './flak.js';
import { openShare } from './share.js';
import { PRICES, money, short, priceTable } from './prices.js';

const $ = (id) => document.getElementById(id), clamp = THREE.MathUtils.clamp, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('varta.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('varta.' + k, JSON.stringify(v)); } catch {} } };
const touch = matchMedia('(pointer:coarse)').matches; if (touch) document.body.classList.add('touch');

// ---------- Рендер ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, reversedDepthBuffer: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const cam = new THREE.PerspectiveCamera(60, 1, 0.5, 130000);
const opt = store.get('opt', { inv: false, snd: true, high: !touch });
let ratio = 1, distScale = touch ? 0.7 : 1;
function resize() { renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2) * ratio); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
function applyQuality() { renderer.shadowMap.enabled = opt.high; sun.castShadow = opt.high; scene.traverse((o) => { if (o.isMesh && o.material) o.material.needsUpdate = true; }); }
renderer.shadowMap.enabled = opt.high; sun.castShadow = opt.high;

loadWaves('waves.webp');
const plane = new Plane(scene), wreck = new Wreck(scene, plane.puffs), missiles = new Missiles(scene, plane.puffs), battle = new Battle(plane.puffs), flak = new Flak(battle, plane.puffs, missiles.proto);
{ const c = store.get('craft', 'falcon'); plane.setType(CRAFT[c] ? c : 'falcon'); }
let timeId = store.get('time', 'day'); if (!TIMES[timeId]) timeId = 'day';

// ---------- Завдання ----------
// cost — повалити обидві арки, витративши якнайменше; sea — морський бій хвилями на час
const ARCH = V3(-3105, 0, -2361), ACROSS = V3(0.829, 0, -0.559);
const QUESTS = { cost: { name: 'Міст за найменшу ціну', text: 'Прорвися крізь ППО й повали обидві арки. Три рівні складності' }, sea: { name: 'Варта: морський бій', text: 'На морському дроні проти трьох хвиль ворога' } };
const PLACES = [['Керч', -8600, -6900], ['Острів Тузла', 900, 3300], ['Арка мосту', 1700, -3300], ['Керченська фортеця', -11500, -1700], ['Фортеця Єні-Кале', 4300, -8000]];

let mode = 'free', clock = 0, state = 'menu', started = false, ready = false, over = false, spent = 0, lost = 0, arches = [], archT = 0, level = store.get('level', 'easy'); if (!LEVELS.some((l) => l[0] === level)) level = 'easy';
const lev = () => LEVELS.find((l) => l[0] === level), bestKey = () => mode === 'cost' ? 'cost-' + level : mode;
// Точка старту завдання залежить від швидкості апарата, щоб до цілі було 12–15 секунд
function place() {
  const S = plane.spec;
  if (mode === 'sea') { const a = Math.random() * 6.28; plane.reset(V3(FIELD.x + Math.sin(a) * 300, 0, FIELD.z + Math.cos(a) * 300), a + 2.6, 14); }
  else { const d = S.boat ? 960 : clamp((S.min + S.top) * 9, 960, 2600), p = ARCH.clone().addScaledVector(ACROSS, d); plane.reset(p.setY(S.boat ? 0 : lev()[4] ? 20 : 60 + d * 0.06), Math.atan2(ARCH.x - p.x, -(ARCH.z - p.z)), S.boat ? 14 : Math.min(110, S.min + S.top * 0.6)); }
  safe = null; camReady = false;
}
function pay(n) { if (mode !== 'cost' || over) return ''; spent += n; return ' · ' + money(n); }
let seaCraft = store.get('sea', 'magura'); if (!CRAFT[seaCraft]?.boat) seaCraft = 'magura';

function begin(id, from) {
  mode = id; clock = spent = lost = 0; over = false; started = true; battle.stop(); flak.stop(); if (id === 'sea' && !plane.spec.boat) pickCraft(seaCraft); document.body.classList.toggle('sea', id === 'sea'); armed();
  wreck.clear(); missiles.clear(); clearHoles(); resetBridge(); resetShips(); dead = 0; bigScreen(); $('fade').style.opacity = 0;
  arches = archState(); if (id === 'free') launch(from || pick); else { place(); if (id === 'sea') battle.start(); else flak.start(lev(), ARCH, ACROSS); }
  safe = null; camReady = false; look.x = look.y = 0;
  go();
  const S = plane.spec;
  if (id === 'cost') note(lev()[4] ? 'Стережися ракет: лети низько над водою й ухиляйся або вибий комплекси' : `Платформ ППО: ${lev()[2]}. Знищ їх або проскоч низько над водою`, 4.5);
  else if (id === 'sea') note(touch ? 'Тримай «Вогонь»: кулемет сам наводиться вперед' : 'Тримай F: кулемет сам наводиться вперед', 4);
  else note(S.bombs ? touch ? 'Кнопка «Бомба» скидає бомбу, приціл показує, куди вона впаде' : 'Клавіша F скидає бомбу, приціл показує, куди вона впаде' : S.boat ? touch ? 'Кнопка «Газ» розганяє, джойстик повертає' : 'Shift додає газу, A і D повертають' : S.missiles ? touch ? 'Кнопка «Вогонь» пускає ракету' : 'Клавіша F пускає ракету' : plane.onWater ? 'Дай повний газ і тягни S, щоб злетіти' : 'Небо твоє. Лети куди хочеш', 3.5);
}
// На телефоні: весь екран і горизонтальне положення, якщо браузер дозволяє
function bigScreen() {
  if (!touch) return; const e = document.documentElement, lock = () => screen.orientation?.lock?.('landscape').catch(() => {});
  if (document.fullscreenElement) lock(); else try { (e.requestFullscreen?.({ navigationUI: 'hide' }) || Promise.reject()).then(lock).catch(() => {}); } catch {}
}
// Телефон тримають вертикально: перед польотом просимо повернути, гра чекає
let upright = false;
const askTurn = () => { $('turn').hidden = !(touch && !upright && state === 'fly' && innerHeight > innerWidth); };
addEventListener('resize', () => { if (!$('turn').hidden) askTurn(); });
$('turnSkip').onclick = () => { upright = true; askTurn(); };
function go() { state = 'fly'; askTurn(); document.body.classList.remove('menu'); $('view').focus?.(); audio.start(); document.activeElement?.blur(); }
function pause() {
  if (state !== 'fly') return; state = 'menu'; askTurn(); $('bShare').hidden = !(over && won && result); document.body.classList.add('menu');
  $('title').textContent = over ? won ? 'Готово' : 'Бій програно' : 'Пауза'; $('sub').textContent = over ? overText : modeName() + score();
  $('resume').hidden = false; $('lead').hidden = true; drawModes(); keys.clear(); $('panel').scrollTop = 0;
}
const freeName = () => plane.spec.boat ? 'Вільне плавання' : 'Вільний політ';
const modeName = () => mode === 'free' ? freeName() : QUESTS[mode].name + (mode === 'cost' ? ': ' + lev()[1].toLowerCase() : '');
const score = () => mode === 'cost' ? ', витрачено ' + money(spent) : mode === 'sea' ? ', ' + fmt(clock) : '';
const fmt = (t) => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0').replace('.', ',');
let overText = '', won = true, result = null;
const show = (id, v) => id === 'cost' ? money(v) : fmt(v);
function finish(ok = true) {
  const best = store.get('best', {}), old = best[bestKey()], v = mode === 'cost' ? spent : clock, rec = ok && (old === undefined || v < old); if (rec) { best[bestKey()] = v; store.set('best', best); }
  won = ok; overText = !ok ? `Дрони скінчилися на хвилі ${battle.wave + 1} з ${battle.total()}. Спробуй ще раз.` : (mode === 'cost' ? `Обидві арки впали. Витрачено ${money(spent)}, втрачено апаратів: ${lost}. ` : `Усі хвилі відбито за ${fmt(clock)}. `) + (rec ? (old ? 'Новий рекорд!' : 'Перший результат записано.') : 'Рекорд ' + show(mode, old) + '.');
  result = !ok ? null : mode === 'cost' ? { title: `Міст за найменшу ціну, рівень «${lev()[1]}»`, value: money(spent), text: `Місію «Міст за найменшу ціну» (рівень «${lev()[1]}») пройдено, витрачено ${money(spent)}.` } : { title: 'Варта: морський бій', value: fmt(clock), text: `Морський бій «Варта» виграно за ${fmt(clock)}.` };
  over = true; if (ok) audio.chime(3); note(overText, 6); const m = mode; setTimeout(() => { if (over && mode === m) pause(); }, mode === 'cost' ? 9000 : 4500);
}
// Вибір складності перед завданням із мостом
function openLevels() {
  const best = store.get('best', {});
  $('levels').replaceChildren(...LEVELS.map(([id, n, k, , m]) => {
    const b = document.createElement('button'), h = document.createElement('b'), s = document.createElement('span'); b.type = 'button'; b.id = 'l-' + id; h.textContent = n; s.textContent = `${k} ${k < 5 ? 'платформи' : 'платформ'} ППО` + (m ? ` і ${m} ракетні комплекси` : ''); b.append(h, s); b.setAttribute('aria-pressed', id === level);
    if (best['cost-' + id] !== undefined) { const e = document.createElement('em'); e.textContent = 'Рекорд ' + money(best['cost-' + id]); b.append(e); }
    b.onclick = () => { level = id; store.set('level', id); $('dLevel').close(); begin('cost'); }; return b;
  })); $('dLevel').showModal(); $('l-' + level).focus();
}
function drawModes() {
  const best = store.get('best', {});
  const list = [['free', freeName(), 'Обери на мапі, звідки стартувати'], ['cost', QUESTS.cost.name, QUESTS.cost.text], ['sea', QUESTS.sea.name, QUESTS.sea.text]];
  $('bResume').textContent = plane.spec.boat ? 'Пливти далі' : over ? 'Літати далі' : 'Продовжити політ'; if (started && !over) $('sub').textContent = modeName() + score();
  $('lead').textContent = plane.spec.boat ? 'Пливи Керченською протокою' : 'Лети над Керченською протокою';
  $('modes').replaceChildren(...list.map(([id, n, t]) => {
    const b = document.createElement('button'), h = document.createElement('b'), s = document.createElement('span'); b.id = 'm-' + id; h.textContent = n; s.textContent = t; b.append(h, s);
    if (id === 'sea' && best[id] !== undefined) { const e = document.createElement('em'); e.textContent = 'Рекорд ' + show(id, best[id]); b.append(e); }
    b.disabled = !ready || (id !== 'free' && !window.varta?.loaded); b.onclick = () => (id === 'free' ? openPick(true) : id === 'cost' ? openLevels() : begin(id)); return b;
  }));
}
// ---------- Вибір транспорту ----------
let cat = plane.spec.cat; const thumbs = new Map();
const armed = () => { const sea = mode === 'sea'; document.body.classList.toggle('armed', sea || !!plane.spec.missiles); $('pFire').textContent = plane.spec.bombs ? 'Бомба' : 'Вогонь'; };
function pickCraft(id) {
  const was = plane.type; plane.setType(id); store.set('craft', id); if (plane.spec.boat) store.set('sea', seaCraft = id); camReady = false; cat = plane.spec.cat; document.body.classList.toggle('boat', !!plane.spec.boat);
  if (mode === 'sea' && !plane.spec.boat) { mode = 'free'; over = false; battle.stop(); document.body.classList.remove('sea'); $('sub').textContent = modeName(); }
  if (mode === 'cost' && started && was !== id && dead <= 0) { flak.arm(); place(); }   // новий апарат стартує здалеку, руйнування лишаються
  armed();
  drawCraft(); drawModes();
}
function thumb(id) {               // мініатюра рендериться з тієї ж моделі, що й літає
  if (thumbs.has(id)) return thumbs.get(id);
  const W = 320, H = 190, rt = new THREE.WebGLRenderTarget(W, H, { samples: 4 }), sc = new THREE.Scene(), k = new THREE.DirectionalLight('#fff', 3.2), c = new THREE.PerspectiveCamera(28, W / H, 0.1, 200), px = new Uint8Array(W * H * 4), g = new THREE.Group();
  k.position.set(-3, 6, -2); sc.add(k, new THREE.HemisphereLight('#fff', '#a08b50', 2.2), g); g.add(...plane.model(id).parts);
  const box = new THREE.Box3().setFromObject(g), m = box.getCenter(V3()), R = box.getSize(V3()).length() * 1.3; c.position.set(m.x - R * 0.56, m.y + R * 0.38, m.z - R * 0.74); c.lookAt(m);
  renderer.setRenderTarget(rt); renderer.setClearColor('#000', 0); renderer.clear(); renderer.render(sc, c); renderer.readRenderTargetPixels(rt, 0, 0, W, H, px); renderer.setRenderTarget(null); rt.dispose();
  if (plane.type === id) plane.group.add(...g.children);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'), im = x.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const a = ((H - 1 - y) * W + i) * 4, o = (y * W + i) * 4, al = px[a + 3]; for (let q = 0; q < 3; q++) im.data[o + q] = 255 * Math.pow(al ? Math.min(1, px[a + q] / al) : 0, 1 / 2.2); im.data[o + 3] = al; }
  x.putImageData(im, 0, 0); thumbs.set(id, cv); return cv;
}
const FORCE = ['', 'слабка', 'середня', 'велика', 'найбільша'];
function drawCraft() {
  $('cats').replaceChildren(...CATS.map(([id, t]) => { const b = document.createElement('button'); b.id = 'k-' + id; b.textContent = t; b.setAttribute('aria-pressed', id === cat); b.onclick = () => { cat = id; drawCraft(); $('craft').scrollLeft = 0; }; return b; }));
  const at = $('craft').scrollLeft;
  $('craft').replaceChildren(...Object.entries(CRAFT).filter(([, t]) => t.cat === cat).map(([id, t]) => {
    const b = document.createElement('button'), h = document.createElement('b'), s = document.createElement('span'), p = document.createElement('i'); b.id = 'c-' + id; h.textContent = t.name; s.textContent = t.text;
    p.title = 'Сила руйнувань: ' + FORCE[t.power]; p.setAttribute('role', 'img'); p.setAttribute('aria-label', p.title); p.append('Сила'); for (let i = 1; i <= 4; i++) { const u = document.createElement('u'); if (i <= t.power) u.className = 'on'; p.append(u); } const c = PRICES[id], $$ = document.createElement('span'); $$.className = 'usd'; $$.textContent = c.shot ? `${c.shotName} ${short(c.shot)}` : short(c.usd); p.append($$);
    b.setAttribute('aria-pressed', id === plane.type); b.append(thumb(id), h, s, p); b.onclick = () => pickCraft(id); return b;
  })); $('craft').scrollLeft = at;
  const on = $('craft').querySelector('[aria-pressed=true]'), w = $('craft'); if (on) { if (on.offsetLeft - w.offsetLeft < w.scrollLeft) w.scrollLeft = on.offsetLeft - w.offsetLeft - 8; else if (on.offsetLeft - w.offsetLeft + on.offsetWidth > w.scrollLeft + w.clientWidth) w.scrollLeft = on.offsetLeft - w.offsetLeft + on.offsetWidth - w.clientWidth + 40; }
}
$('craft').addEventListener('wheel', (e) => { const w = $('craft'); if (w.scrollWidth <= w.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; w.scrollLeft += e.deltaY; e.preventDefault(); }, { passive: false });
function goal() {
  if (over) return null;
  if (mode === 'cost') { let b = null, d = 1e9; for (const s of flak.alive()) { const k = s.o.distanceTo(plane.pos); if (k < d) { d = k; b = { p: s.o.clone().setY(5), name: 'ППО' }; } } if (b) return b; for (const a of arches) if (a.done < 1 && (!b || a.at.distanceTo(plane.pos) < b.p.distanceTo(plane.pos))) b = { p: a.at, name: 'арка' }; return b; }
  if (mode === 'sea') { let b = null, d = 1e9; for (const s of battle.foes) { if (s.state !== 'ok') continue; const k = s === battle.target ? -1 : s.o.distanceTo(plane.pos); if (k < d) { d = k; b = { p: s.o.clone().setY(s.top * 0.6) }; } } return b; }
  return null;
}
function rules(dt) {
  if (over || mode === 'free') return;
  if (dead <= 0) clock += dt;
  if (mode === 'cost' && (archT -= dt) <= 0) { archT = 0.25; arches = archState(); if (arches.length && arches.every((a) => a.done >= 1)) finish(); }
}
// Події морського бою
const sea = {
  wave(n) { note(n === battle.total() ? 'Остання хвиля: корвет! Кулемет йому майже не шкодить, тарань' : `Хвиля ${n} з ${battle.total()}`, 3); audio.chime(1); },
  kill(s, p) { wreck.explode(p.clone().setY(1.5), V3(), s.id === 'drone' ? 0.6 : 1); audio.boom(false, clamp(1.1 - p.distanceTo(plane.pos) / 1500, 0.2, 0.9)); note(s.S.name + ' знищено', 1.6); },
  shoot(own, d) { audio.gun(own ? 0.16 : clamp(0.14 - d / 4500, 0.02, 0.14)); },
  hurt(n, p, big) { battle.hull -= n; shake = Math.max(shake, big ? 1 : 0.45); audio.crack(); if (battle.hull <= 0 && dead <= 0) { plane.hit = { point: plane.pos.clone().setY(0.4), normal: V3(0, 1, 0), name: '', water: true }; crash('Дрон знищено вогнем'); } },
  win() { if (!over) finish(); },
};

let beep = 0;                              // сигнал про ракету частішає, коли вона наближається
const warn = (dt) => { if (flak.near1 > 1500 || dead > 0) return; if ((beep -= dt) <= 0) { beep = clamp(flak.near1 / 1400, 0.09, 0.7); audio.beep(); } };
const guns = {
  seen() { note('ППО веде вогонь! Маневруй або притиснись до води', 2.4); },
  kill(s) { const k = flak.alive().length; wreck.explode(s.o.clone().setY(3), V3(), 0.9); if (!over) note(k ? (s.sam ? 'Ракетний комплекс знищено, лишилося ' : 'ППО знищено, лишилося ') + k : 'Усю ППО вибито. Тепер арки!', 2.6); audio.chime(1); },
  shoot(d) { audio.gun(clamp(0.15 - d / 5000, 0.03, 0.15)); },
  launch(d) { note('Пуск ракети! Різкий віраж, коли вона близько', 2); audio.launch(); beep = 0; },
  burst(p, hit) { wreck.explode(p, V3(), hit ? 0.7 : 0.45); audio.boom(p.y < 1, clamp(1.1 - p.distanceTo(plane.pos) / 1200, 0.1, 0.8)); },
  hurt(n, p, rocket) { flak.hull -= n; shake = Math.max(shake, 0.5); audio.crack(); if (flak.hull > 0 || dead > 0) return; const w = plane.spec.boat || plane.pos.y < 3; plane.hit = { point: plane.pos.clone(), normal: V3(0, 1, 0), name: 'air', water: w }; if (w) plane.hit.point.y = 0.3; crash(plane.spec.boat ? 'ППО потопила дрон' : rocket ? 'Збито ракетою' : 'Збито ППО'); },
};

// ---------- Аварія та повернення ----------
let safe = null, safeT = 0, dead = 0;
let DEAD = 4.6; let shake = 0; const cc = { p: V3(), a: 0, r: 0 };
const OUTCOME = (br, power) => ({ full: 'Арка падає!', arch: power > 1 ? 'Влучання в арку' : 'Заслабко: арка лише подряпана', deck: 'Прогін мосту обвалився', pier: 'Опора впала разом із прогоном', col: 'Колону опори зруйновано', sink: wreck.ship?.aa ? 'ППО знищено' : wreck.ship?.barge ? 'Баржа тоне' : 'Корабель тоне', ship: 'Влучання! Судно ще тримається' })[br];
function fire() {
  if (state !== 'fly' || dead > 0 || !$('map').hidden || mode === 'sea' || !plane.spec.missiles) return;
  if (missiles.fire(plane)) pay(PRICES[plane.type].shot), plane.spec.bombs ? audio.whistle() : audio.launch(); else note(plane.spec.bombs ? 'Нові бомби вже підвішують' : 'Ракети перезаряджаються', 1.2);
}
function missileHit(hit, power, drift) {
  wreck.blast(hit, power, drift, drift.clone().multiplyScalar(0.15), null); flak.near(hit.point, power); const d = hit.point.distanceTo(plane.pos), t = OUTCOME(wreck.broke, power); if (t) note(t, 2.2); shake = Math.max(shake, clamp(1 - d / 500, 0, 0.8)); audio.boom(hit.water, clamp(1.1 - d / 2600, 0.12, 1));
}
function crash(why) {
  lost++; const bill = pay(PRICES[plane.type].usd); if (mode === 'sea') battle.drones--;
  wreck.crash(plane, plane.hit); flak.near(plane.hit.point, plane.spec.power); const br = wreck.broke, boat = br === 'sink' || br === 'ship'; dead = DEAD = br === 'full' ? 9.5 : br === 'sink' ? wreck.ship.aa ? 6 : 13 : br ? 7.5 : 4.6; shake = 1 + plane.spec.power * 0.25; note((OUTCOME(br, plane.spec.power) || (/^(bridge|piers)/.test(plane.hit.name) ? 'Бетон витримав удар' : why)) + bill, 2.6); if (mode === 'sea') { dead = DEAD = 4.2; }
  cc.far = br === 'full' ? 150 : boat ? clamp(wreck.ship.len * 0.8, 40, 105) : br === 'arch' ? 62 : br ? 40 + plane.spec.power * 6 : 34; cc.high = br === 'full' ? 45 : boat ? 24 : br ? 20 : 13; audio.boom(plane.hit.water); plane.events.length = 0;
  cc.p.copy(plane.hit.point); cc.a = Math.atan2(cam.position.x - cc.p.x, cam.position.z - cc.p.z); if (camMode === 1) cc.a = Math.atan2(-plane.fwd.x, -plane.fwd.z);
  cc.r = clamp(Math.hypot(cam.position.x - cc.p.x, cam.position.z - cc.p.z), br === 'pier' ? 44 : boat ? 32 : 14, boat || br === 'pier' ? 60 : 30);
  const dk = (br === 'pier' || br === 'deck') && deckAt(cc.p.x, cc.p.z, 8); if (dk) { const at = (s) => [Math.abs(Math.atan2(Math.sin(Math.atan2(dk.d.z * s, -dk.d.x * s) - cc.a), Math.cos(Math.atan2(dk.d.z * s, -dk.d.x * s) - cc.a))) + (deckAt(cc.p.x + dk.d.z * s * 40, cc.p.z - dk.d.x * s * 40, 12) ? 9 : 0), Math.atan2(dk.d.z * s, -dk.d.x * s)]; cc.a = [at(1), at(-1)].sort((a, b) => a[0] - b[0])[0][1] - 0.35; }
  cc.low = /^(bridge|piers)/.test(plane.hit.name) && cc.p.y < 34; cc.y = cc.low ? 1 : Math.max(8, cam.position.y - cc.p.y);   // під мостом камера лишається під настилом
}
function damage() {
  for (const e of plane.events.splice(0)) {
    if (e.repaired) { note('Літак відремонтовано', 2.2); audio.chime(1); continue; }
    wreck.clip(plane, e.side, e.hit); plane.group.children.forEach((o) => { if (o.userData.part === (e.side < 0 ? 'tipL' : 'tipR')) o.visible = false; });
    shake = 0.7; audio.crack(); note((e.side < 0 ? 'Відбито ліве крило' : 'Відбито праве крило') + (plane.spec.water ? '. Тримай рівно або сідай на воду' : '. Тримай рівно'), 3.2);
  }
}
function respawn() {
  dead = 0; plane.group.visible = true; $('fade').style.opacity = 0;
  if (mode === 'sea' && battle.on) { if (battle.drones <= 0 && !over) { battle.drones = 0; place(); battle.stop(); finish(false); pause(); return; } battle.arm(); place(); return; }
  if (mode === 'cost') { flak.arm(); return place(); }
  if (plane.spec.boat) { const b = safe?.old || safe; plane.reset(b ? b.p : plane.pos, b ? b.h : plane.heading()); camReady = false; safe = null; return; }
  let p = safe ? safe.p.clone() : plane.pos.clone(), h = safe ? safe.h : plane.heading();
  p.y = Math.max(p.y, Math.max(0, heightAt(p.x, p.z)) + 180); plane.reset(p, h, 110); camReady = false;
}
const L = { x0: -11700, x1: 7900, z0: -10200, z1: 11800 };

// ---------- Керування ----------
const keys = new Set(), stick = { x: 0, y: 0 }, pad = { up: 0, down: 0 }, look = { x: 0, y: 0, t: 0 };
let camMode = 0; const CAMS = ['Позаду', 'З кабіни', 'Збоку', 'Обліт'];
function nextCam() { camMode = (camMode + 1) % CAMS.length; camReady = false; note(CAMS[camMode], 1.2); }
function nextTime() { const k = Object.keys(TIMES); pickTime(k[(k.indexOf(timeId) + 1) % k.length]); note(TIMES[timeId].name, 1.2); }
function pickTime(id) { timeId = id; store.set('time', id); setTime(id); renderer.toneMappingExposure = id === 'night' ? 1.25 : 0.95; drawTimes(); }
function drawTimes() { $('segTime').replaceChildren(...Object.entries(TIMES).map(([id, t]) => { const b = document.createElement('button'); b.textContent = t.name; b.id = 't-' + id; b.setAttribute('aria-pressed', id === timeId); b.onclick = () => pickTime(id); return b; })); }
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (!$('map').hidden) closeMap(); else if (state === 'fly') pause(); else if (started) go(); return; }
  if (!$('map').hidden) { if (e.code === 'KeyM' && !fresh) closeMap(); return; }
  if (state !== 'fly') return;
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  if (!e.repeat) { if (e.code === 'KeyF') fire(); if (e.code === 'KeyC') nextCam(); if (e.code === 'KeyM') toggleMap(); if (e.code === 'KeyT') nextTime(); if (e.code === 'KeyR' && !dead && mode !== 'sea') { dead = 0.01; } else if (dead > 0 && dead < DEAD - 0.8 && /^(KeyR|Space|Enter)$/.test(e.code)) dead = Math.min(dead, 0.35); }
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
let drag = null;
$('view').addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; $('view').setPointerCapture(e.pointerId); });
$('view').addEventListener('pointermove', (e) => { if (!drag) return; look.x -= (e.clientX - drag[0]) * 0.006; look.y = clamp(look.y + (e.clientY - drag[1]) * 0.004, -0.5, 1.2); look.t = 2.5; drag = [e.clientX, e.clientY]; });
for (const ev of ['pointerup', 'pointercancel']) $('view').addEventListener(ev, () => (drag = null));
{ const st = $('stick'), knob = st.firstElementChild;
  const mv = (e) => { const b = st.getBoundingClientRect(), R = b.width / 2; let x = (e.clientX - b.left - R) / (R * 0.8), y = (e.clientY - b.top - R) / (R * 0.8); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; knob.style.transform = `translate(${x * R * 0.7}px,${y * R * 0.7}px)`; };
  st.addEventListener('pointerdown', (e) => { st.setPointerCapture(e.pointerId); mv(e); }); st.addEventListener('pointermove', (e) => { if (st.hasPointerCapture(e.pointerId)) mv(e); });
  for (const ev of ['pointerup', 'pointercancel']) st.addEventListener(ev, () => { stick.x = stick.y = 0; knob.style.transform = ''; });
  for (const [id, k] of [['pUp', 'up'], ['pDown', 'down'], ['pFire', 'fire']]) { const b = $(id); b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); if (k === 'fire') fire(); pad[k] = 1; b.classList.add('on'); }); for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => { pad[k] = 0; b.classList.remove('on'); }); }
}
function input() {
  const k = (...a) => a.some((c) => keys.has(c)) ? 1 : 0, dz = (v) => Math.abs(v) < 0.12 ? 0 : v;
  let pitch = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp') + stick.y, roll = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + stick.x;
  let yaw = k('KeyE') - k('KeyQ'), thr = k('ShiftLeft', 'ShiftRight') - k('Space') + pad.up - pad.down;
  const g = navigator.getGamepads?.()[0]; if (g) { roll += dz(g.axes[0] || 0); pitch += dz(g.axes[1] || 0); yaw += dz(g.axes[2] || 0); thr += (g.buttons[7]?.value || 0) - (g.buttons[6]?.value || 0); const f = g.buttons[0]?.pressed; if (f && !pad.gp) fire(); pad.gp = f; }
  if (opt.inv) pitch = -pitch;
  return { pitch: clamp(pitch, -1, 1), roll: clamp(roll, -1, 1), yaw: clamp(yaw, -1, 1), thr: clamp(thr, -1, 1) };
}

// ---------- Камера ----------
let camReady = false; const cPos = V3(), cq = new THREE.Quaternion(), tq = new THREE.Quaternion(), e3 = new THREE.Euler(), tmp = V3(), fly = V3();
function camera(dt) {
  const P = plane.pos, boat = plane.spec.boat; let fov = 58 + clamp((plane.speed - 60) / 180, 0, 1) * 16;
  if (cam.aspect < 1) fov += 12;
  plane.group.visible = dead <= 0 && camMode !== 1;
  if (look.t > 0 && !drag) look.t -= dt; if (look.t <= 0) { look.x *= Math.exp(-dt * 4); look.y *= Math.exp(-dt * 4); }
  if (dead > 0.02) {                              // після аварії камера повільно обходить місце удару
    const b = wreck.parts.find((q) => q.name === 'body' && q.t < DEAD + 1 && q.g.visible); if (b && b.g.position.y > -1) cc.p.lerp(tmp.copy(plane.hit?.point || cc.p).lerp(b.g.position, 0.3), 1 - Math.exp(-dt * 1.6));
    cc.a += dt * 0.16; cc.r += (cc.far - cc.r) * dt * 0.9; cc.y += ((cc.low ? 0 : cc.high) - cc.y) * dt * 0.5; cam.position.set(cc.p.x + Math.sin(cc.a) * cc.r, cc.p.y + cc.y, cc.p.z + Math.cos(cc.a) * cc.r);
    cam.position.y = Math.max(cam.position.y, Math.max(0, heightAt(cam.position.x, cam.position.z)) + 2); cam.up.set(0, 1, 0); cam.lookAt(cc.p.x, cc.p.y + 2, cc.p.z);
  } else if (camMode === 1) {
    cam.position.copy(P).addScaledVector(plane.fwd, plane.spec.eye[0]).addScaledVector(plane.up, plane.spec.eye[1]);
    cam.quaternion.copy(boat ? tq.setFromEuler(e3.set(0, -plane.heading(), -plane.bank() * 0.3, 'YXZ')) : plane.q).multiply(tq.setFromEuler(e3.set(-look.y, look.x, 0, 'YXZ')));
  } else if (camMode === 3) {
    if (!camReady || fly.distanceTo(P) > 420) { fly.copy(P).addScaledVector(plane.vel, 1.7).add(tmp.set(plane.right.x, 0, plane.right.z).normalize().multiplyScalar(26)); fly.y = Math.max(P.y + 6, Math.max(0, heightAt(fly.x, fly.z)) + 5); camReady = true; }
    cam.position.copy(fly); cam.up.set(0, 1, 0); cam.lookAt(P); fov = clamp(3200 * (plane.spec.cam < 1 ? 0.6 : 1) / fly.distanceTo(P), 8, 60);
  } else {
    // Камера плавно йде за курсом і тангажем і лише частково повторює крен
    const h = plane.heading(), pt = Math.asin(clamp(plane.fwd.y, -1, 1)), inv = plane.up.y < 0;
    tq.setFromEuler(e3.set(boat ? 0 : pt * 0.85, -h, inv || boat ? 0 : -plane.bank() * 0.35, 'YXZ'));
    if (!camReady) { cq.copy(tq); camReady = true; } else cq.slerp(tq, 1 - Math.exp(-dt * 4.2));
    const side = camMode === 2 ? 1.35 : 0;
    const q = cq.clone().multiply(tq.setFromEuler(e3.set((plane.spec.bombs && !side ? -0.4 : -0.13) - look.y, look.x + side, 0, 'YXZ'))), K = plane.spec.cam, d = (15.5 * (cam.aspect < 1 ? 1.4 : 1) + clamp((plane.speed - 80) / 60, -0.5, 3)) * K;
    cPos.set(0, 3.9 * K, d).applyQuaternion(q).add(P); cam.position.copy(cPos);
    const g = Math.max(0, plane.pos.y < 400 ? heightAt(cPos.x, cPos.z) : 0) + 1.2; if (cam.position.y < g) cam.position.y = g;
    cam.quaternion.copy(q); if (!side && !look.t) cam.rotateX(0.05);
  }
  if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (camMode === 3 ? 1 : Math.min(1, dt * 3)); cam.updateProjectionMatrix(); }
  if (shake > 0) { const a = shake * shake * 0.035; cam.rotateX((Math.random() - 0.5) * a); cam.rotateY((Math.random() - 0.5) * a); cam.rotateZ((Math.random() - 0.5) * a); shake = Math.max(0, shake - dt * 1.3); }
  cam.updateMatrixWorld();
}
let mt = 2.2;
function menuScene(dt) {      // Фон меню: літак кружляє біля арки
  mt += dt * 0.11; const boat = plane.spec.boat, R = boat ? 190 : 620, x = boat ? -2050 + Math.cos(mt) * R : ARCH.x + Math.cos(mt) * R, z = boat ? -3000 + Math.sin(mt) * R : ARCH.z + Math.sin(mt) * R;
  plane.pos.set(x, boat ? 0.2 + Math.sin(mt * 22) * 0.07 : 92 + Math.sin(mt * 2) * 8, z); plane.q.setFromEuler(e3.set(boat ? 0.07 + Math.sin(mt * 25) * 0.012 : 0.02, -mt - Math.PI, boat ? -0.06 : -0.32, 'YXZ')); if (boat) plane.throttle = 0.5; plane.axes(); plane.vel.copy(plane.fwd).multiplyScalar(70); plane.speed = boat ? 24 : 70; plane.throttle = 0.6; plane.group.visible = true; plane.effects(dt);
  const far = innerHeight < 480 ? 1.5 : innerWidth > 700 ? Math.max(1, 1.75 / cam.aspect) : Math.max(1, 1.05 / cam.aspect);
  cam.position.copy(plane.pos).addScaledVector(plane.fwd, 7 * plane.spec.cam).add(tmp.set(Math.cos(mt), 0, Math.sin(mt)).multiplyScalar(15 * plane.spec.cam * far)); cam.position.y += 3.4 * plane.spec.cam * far;
  cam.up.set(0, 1, 0); cam.fov = 50; cam.updateProjectionMatrix(); cam.lookAt(plane.pos.x, plane.pos.y + 1.5 * plane.spec.cam, plane.pos.z);
  const wide = innerWidth > 700, t = Math.tan(cam.fov * Math.PI / 360);      // літак — у вільній частині сторінки
  cam.rotateY(Math.atan((wide ? 0.4 : 0) * t * cam.aspect)); cam.rotateX(-Math.atan((wide ? innerHeight < 480 ? 0.5 : 0.12 : 0.34) * t));
}

// ---------- Прилади ----------
let nt = 0; function note(t, s) { $('note').textContent = t; $('note').classList.add('on'); nt = s; }
const set = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
const DIR = ['Пн', 'ПнСх', 'Сх', 'ПдСх', 'Пд', 'ПдЗх', 'Зх', 'ПнЗх'];
const mapImg = new Image(); mapImg.src = 'map.webp'; const MK = 0.066, MX = -12600, MZ = -11100, MW = 1412, MH = 1571, mx = (x) => (x - MX) * MK, mz = (z) => (z - MZ) * MK;
function hud(dt) {
  if (nt > 0 && (nt -= dt) <= 0) $('note').classList.remove('on');
  const P = plane.pos, h = (plane.heading() * 180 / Math.PI + 360) % 360;
  set('spd', String(Math.round(plane.speed * 3.6))); set('alt', String(Math.max(0, Math.round(P.y - 2)))); set('thrN', String(Math.round(plane.throttle * 100))); $('thr').style.transform = `scaleX(${plane.throttle})`;
  set('agl', plane.damaged() ? 'крило пошкоджене' : plane.onWater ? 'на воді' : plane.ground > 0 ? 'до землі ' + Math.max(0, Math.round(P.y - plane.ground)) + ' м' : 'над водою'); set('hdg', `курс ${String(Math.round(h) % 360).padStart(3, '0')}° ${DIR[Math.round(h / 45) % 8]}`);
  set('taskName', modeName()); set('taskInfo', mode === 'cost' ? `Витрачено ${money(spent)} · арки ${arches.map((a) => Math.round(a.done * 100) + '\u00a0%').join(' і ')} · ППО ${flak.alive().length} · корпус ${Math.max(0, Math.round(flak.hull))}\u00a0%` : mode === 'sea' ? `Хвиля ${Math.max(1, battle.wave + 1)} з ${battle.total()} · ворогів ${battle.left()} · дронів ${Math.max(0, battle.drones)} · ${fmt(clock)}` : '');
  if (mode === 'sea') { set('alt', String(Math.max(0, Math.round(battle.hull)))); set('altN', '% корпусу'); } else set('altN', 'м над морем');
  // Куди дивиться ніс
  const bomb = plane.spec.bombs && dead <= 0; if (!bomb || !missiles.aim(plane, tmp)) tmp.copy(P).addScaledVector(plane.fwd, 600); tmp.project(cam); $('cross').classList.toggle('bomb', !!bomb); const cr = $('cross'); set('ammo', mode === 'sea' ? battle.load > 0 ? 'Перезаряджання' : `Набої ${battle.belt} з ${BELT}` : plane.spec.missiles ? `${plane.spec.bombs ? 'Бомби' : 'Ракети'} ${plane.ammo} з ${plane.spec.missiles}` : ''); cr.style.display = !plane.spec.boat && dead <= 0 && camMode < 2 && tmp.z > -1 && tmp.z < 1 && !look.t ? '' : 'none'; cr.style.transform = `translate(${(tmp.x + 1) / 2 * innerWidth}px,${(1 - tmp.y) / 2 * innerHeight}px)`;
  const g = goal(), el = $('target'); el.style.display = g ? '' : 'none';
  if (g) {
    const v = tmp.copy(g.p).applyMatrix4(cam.matrixWorldInverse), behind = v.z > 0; v.applyMatrix4(cam.projectionMatrix); let x = v.x, y = v.y; if (behind) { x = -x; y = -y; }
    const inside = !behind && Math.abs(x) < 0.9 && Math.abs(y) < 0.82; if (!inside) { const k = 1 / Math.max(Math.abs(x) / 0.88, Math.abs(y) / 0.62, 1e-3); x *= k; y *= k; }
    el.style.transform = `translate(${(x + 1) / 2 * innerWidth}px,${(1 - y) / 2 * innerHeight}px)`; $('arrow').style.display = inside ? 'none' : ''; $('mark').style.display = inside ? '' : 'none'; $('arrow').setAttribute('transform', `rotate(${Math.atan2(x * innerWidth, y * innerHeight) * 180 / Math.PI})`);
    const d = g.p.distanceTo(P); set('dist', (g.name ? g.name + ' ' : '') + (d > 1000 ? (d / 1000).toFixed(1).replace('.', ',') + ' км' : Math.round(d / 10) * 10 + ' м'));
  }
  mini();
}
const mc = $('mini').getContext('2d');
const dot = (c, x, z, r, f) => { c.beginPath(); c.arc(mx(x), mz(z), r, 0, 7); c.fillStyle = f; c.fill(); c.lineWidth = r * 0.35; c.strokeStyle = '#10232b'; c.stroke(); };
function marks(c, r) {
  if (mode === 'cost') for (const s of flak.alive()) { c.beginPath(); c.arc(mx(s.o.x), mz(s.o.z), flak.reach(plane, s) * MK, 0, 7); c.fillStyle = s.sam ? '#ff4a3412' : '#ff4a3426'; c.fill(); c.lineWidth = r * 0.18; c.strokeStyle = '#ff4a34'; c.stroke(); dot(c, s.o.x, s.o.z, s.sam ? r : r * 0.7, s.sam ? '#ff9d2e' : '#ff4a34'); }
  if (mode === 'cost') for (const q of flak.rockets) dot(c, q.g.position.x, q.g.position.z, r * 0.6, '#ffffff');
  if (mode === 'cost') for (const a of arches) dot(c, a.at.x, a.at.z, r, a.done < 1 ? '#ffc928' : '#8fa3a8');
  if (mode === 'sea') for (const s of battle.foes) if (s.state === 'ok') dot(c, s.o.x, s.o.z, s.id === 'corvette' ? r * 1.3 : r, '#ff4a34');
}
const arrow = (c, r) => { c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.7, r * 0.8); c.lineTo(0, r * 0.4); c.lineTo(-r * 0.7, r * 0.8); c.closePath(); c.fillStyle = '#d8351f'; c.fill(); c.lineWidth = r * 0.16; c.strokeStyle = '#fff'; c.stroke(); };
function mini() {
  const c = mc; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#2f7f92'; c.fillRect(0, 0, 360, 360);
  c.translate(180, 180); c.rotate(-plane.heading()); const zoom = mode === 'cost' ? 2.4 : 0.86; c.scale(zoom, zoom); c.translate(-mx(plane.pos.x), -mz(plane.pos.z)); if (mapImg.complete) c.drawImage(mapImg, 0, 0, MW, MH); marks(c, 6 / zoom);
  c.setTransform(1, 0, 0, 1, 180, 180); arrow(c, 24);
}
// ---------- Мапа і вибір старту ----------
const HEIGHTS = [['water', 'З води'], ['100', '100 м'], ['300', '300 м'], ['1000', '1000 м']];
const SPOTS = [['Біля арки', -2560, -2730, -0.98], ['Керч', -9200, -4300, 0.55], ['Тузла', 200, 1300, 2.3], ['Єні-Кале', 6500, -6000, -0.83], ['Правий берег', 6300, 10600, -0.51]];
const pick = Object.assign({ x: -1300, z: 900, h: -0.72, alt: '300' }, store.get('start', {})); let picking = false, fresh = false, pdrag = null;
if (![pick.x, pick.z, pick.h].every(Number.isFinite) || pick.x < -11200 || pick.x > 7400 || pick.z < -9700 || pick.z > 11300) Object.assign(pick, { x: -1300, z: 900, h: -0.72 });
const overWater = () => (plane.spec.water || plane.spec.boat) && heightAt(pick.x, pick.z) < -1.2;
function launch(p) {
  const y = heightAt(p.x, p.z);
  if (p.alt === 'water' && plane.spec.water && y < -1.2) { plane.reset(V3(p.x, 2.05, p.z), p.h, 0); plane.throttle = 0; plane.onWater = true; }
  else if (plane.spec.boat) plane.reset(V3(p.x, 0, p.z), p.h, 10);
  else plane.reset(V3(p.x, Math.max(0, y) + (+p.alt || 300), p.z), p.h, 110);
}
function openPick(isNew) { picking = true; fresh = isNew; $('map').hidden = false; keys.clear(); drawPick(); $('pickGo').focus({ preventScroll: true }); }
function closeMap() { $('map').hidden = true; picking = false; keys.clear(); document.activeElement?.blur(); }
function toggleMap() {
  if (!$('map').hidden) closeMap();
  else if (mode === 'free') { Object.assign(pick, { x: plane.pos.x, z: plane.pos.z, h: plane.heading() }); openPick(false); }
  else { $('map').hidden = false; drawPick(); keys.clear(); }
}
function flyFromPick() {
  if (pick.alt === 'water' && !(plane.spec.water && overWater())) pick.alt = '300';
  store.set('start', pick); const isNew = fresh || dead > 0; closeMap();
  if (isNew) begin('free', pick); else { launch(pick); safe = null; camReady = false; }
}
function drawPick() {
  $('pickGo').textContent = plane.spec.boat ? 'Пливти звідси' : 'Летіти звідси'; $('pickBar').hidden = !picking; $('segAlt').hidden = !!plane.spec.boat; $('mapHint').textContent = picking ? plane.spec.boat ? overWater() ? 'Торкнись води, щоб обрати старт. Потягни, щоб задати напрям' : 'Тут суходіл: дрон стартує з найближчої води' : 'Торкнись мапи, щоб обрати старт. Потягни від точки, щоб задати напрям' : 'Жовті позначки — твої цілі';
  if (picking) {
    const w = plane.spec.water && overWater(); if (pick.alt === 'water' && !w) pick.alt = '300';
    $('segAlt').replaceChildren(...HEIGHTS.map(([id, t]) => { const b = document.createElement('button'); b.id = 'alt-' + id; b.textContent = t; b.disabled = id === 'water' && !w; b.setAttribute('aria-pressed', pick.alt === id); b.onclick = () => { pick.alt = id; drawPick(); }; return b; }));
  }
  drawBig();
}
$('spots').replaceChildren(...SPOTS.map(([t, x, z, h]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { Object.assign(pick, { x, z, h }); drawPick(); }; return b; }));
function drawBig() {
  const c = $('big').getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(mapImg, 0, 0, MW, MH); if (!picking) marks(c, 14);
  const k = clamp(MW / Math.max(300, $('big').clientWidth), 1, 3.6); c.font = `600 ${15 * k}px "Fira Sans Condensed","Arial Narrow",sans-serif`; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 4 * k;
  for (const [t, x, z] of PLACES) { const w = c.measureText(t).width / 2 + 6 * k, px = clamp(mx(x), w, MW - w); c.strokeStyle = '#10232b'; c.fillStyle = '#fff'; c.strokeText(t, px, mz(z)); c.fillText(t, px, mz(z)); }
  const x = picking ? pick.x : plane.pos.x, z = picking ? pick.z : plane.pos.z, h = picking ? pick.h : plane.heading();
  c.translate(mx(x), mz(z)); c.rotate(h);
  if (picking) { c.strokeStyle = '#ffc928'; c.setLineDash([9 * k, 6 * k]); c.beginPath(); c.moveTo(0, -24 * k); c.lineTo(0, -78 * k); c.lineWidth = 3.4 * k; c.stroke(); c.setLineDash([]); c.beginPath(); c.arc(0, 0, 22 * k, 0, 7); c.lineWidth = 3 * k; c.stroke(); }
  arrow(c, 13 * k);
}
mapImg.addEventListener('load', () => { if (!$('map').hidden) drawBig(); });
{ const big = $('big'), world = (e) => { const b = big.getBoundingClientRect(); return [clamp((e.clientX - b.left) / b.width * MW / MK + MX, L.x0 + 500, L.x1 - 500), clamp((e.clientY - b.top) / b.height * MH / MK + MZ, L.z0 + 500, L.z1 - 500)]; };
  big.addEventListener('pointerdown', (e) => { if (!picking) return; big.setPointerCapture(e.pointerId); [pick.x, pick.z] = world(e); pdrag = [e.clientX, e.clientY]; drawPick(); });
  big.addEventListener('pointermove', (e) => { if (!pdrag) return; const x = e.clientX - pdrag[0], y = e.clientY - pdrag[1]; if (Math.hypot(x, y) > 14) { pick.h = Math.atan2(x, -y); drawBig(); } });
  for (const ev of ['pointerup', 'pointercancel']) big.addEventListener(ev, () => (pdrag = null)); }
$('pickGo').onclick = flyFromPick;

// ---------- Звук ----------
const audio = {
  start() {
    if (!opt.snd) return; if (this.c) { this.c.resume(); return; }
    try { const c = this.c = new (window.AudioContext || window.webkitAudioContext)(); this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(c.destination);
      this.eng = c.createGain(); this.eng.gain.value = 0.16; const f = this.f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; this.eng.connect(f); f.connect(this.out);
      this.o = [1, 1.01, 0.5].map((k, i) => { const o = c.createOscillator(); o.type = i === 2 ? 'square' : 'sawtooth'; o.frequency.value = 60 * k; o.connect(this.eng); o.start(); return [o, k]; });
      const b = this.nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const n = c.createBufferSource(); n.buffer = b; n.loop = true; this.wf = c.createBiquadFilter(); this.wf.type = 'bandpass'; this.wf.Q.value = 0.5; this.w = c.createGain(); this.w.gain.value = 0; n.connect(this.wf); this.wf.connect(this.w); this.w.connect(this.out); n.start(); } catch { this.c = null; }
  },
  update() { if (!this.c) return; const t = this.c.currentTime, on = opt.snd && state === 'fly' && dead <= 0 && $('turn').hidden; this.out.gain.setTargetAtTime(on ? 0.55 : 0, t, 0.12); const r = (48 + plane.throttle * 46 + plane.speed * 0.1) * plane.spec.engine; for (const [o, k] of this.o) o.frequency.setTargetAtTime(r * k, t, 0.1); this.f.frequency.setTargetAtTime(260 + plane.throttle * 700, t, 0.1); this.wf.frequency.setTargetAtTime(300 + plane.speed * 5, t, 0.1); this.w.gain.setTargetAtTime(clamp(plane.speed / 260, 0, 1) ** 2 * 0.5 + (plane.spec.jet ? 0.15 + plane.throttle * 0.35 : 0), t, 0.1); this.eng.gain.setTargetAtTime(plane.spec.jet ? 0.05 : 0.16, t, 0.1); },
  whistle() { if (!this.c || !opt.snd) return; const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(1500, t + 0.15); o.frequency.exponentialRampToValueAtTime(480, t + 2.6); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 2.7); },
  launch() { if (!this.c || !opt.snd) return; this.noise(3000, 420, 1.3, 0.45, 'bandpass'); this.noise(500, 120, 0.7, 0.5); },
  tone(f, at, len, v) { const c = this.c, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.01); g.gain.exponentialRampToValueAtTime(0.001, at + len); o.connect(g); g.connect(c.destination); o.start(at); o.stop(at + len); },
  chime(n) { if (!this.c || !opt.snd) return; const t = this.c.currentTime; [[660, 990], [523, 659, 784], [523, 659, 784, 1047]][n - 1].forEach((f, i) => this.tone(f, t + i * 0.1, 0.5, 0.2)); },
  rumble(k) { if (!this.c || !opt.snd) return; setTimeout(() => { this.noise(420, 45, k === 'full' ? 6 : 3.5, 0.8); this.noise(1500, 200, 2.2, 0.3, 'bandpass'); if (k === 'full' || k === 'arch') [310, 233, 415, 180].forEach((f, i) => this.tone(f, this.c.currentTime + 0.2 + i * 0.35, 1.1, 0.12)); }, 350); },
  noise(f0, f1, len, v, type = 'lowpass') { const c = this.c, t = c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.nb; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); n.connect(f); f.connect(g); g.connect(c.destination); n.start(t, Math.random()); n.stop(t + len); },
  gun(v) { if (!this.c || !opt.snd) return; const t = this.c.currentTime; if (t < (this.gt || 0)) return; this.gt = t + 0.07; this.noise(1900, 240, 0.12, v * 1.6); },
  beep() { if (this.c && opt.snd) this.tone(1250, this.c.currentTime, 0.07, 0.12); },
  crack() { if (!this.c || !opt.snd) return; this.noise(3200, 500, 0.4, 0.5, 'bandpass'); this.tone(150, this.c.currentTime, 0.25, 0.4); },
  boom(water, k = 1) { if (!this.c || !opt.snd) return; const t = this.c.currentTime; if (water) this.noise(2600, 300, 1.6, k * 0.4); this.noise(900, 40, 3.2, k * 1); this.noise(1800, 60, 1.4, k * 0.7); this.noise(4200, 900, 0.5, k * 0.35, 'bandpass'); this.tone(52, t, 0.9, k * 0.7); this.tone(230, t + 0.05, 0.3, k * 0.12); },
};

// Кадр для картинки результату: після місії з мостом камера дивиться на арки збоку
function postcard() {
  const c = cam.clone(); c.aspect = 1200 / 630; c.clearViewOffset();
  if (mode === 'cost') { c.fov = 50; c.position.copy(ARCH).addScaledVector(ACROSS, 300).add(tmp.set(-ACROSS.z * 20, 50, ACROSS.x * 20)); c.up.set(0, 1, 0); c.lookAt(ARCH.x - ACROSS.z * 105, 40, ARCH.z + ACROSS.x * 105); }
  c.updateProjectionMatrix(); c.updateMatrixWorld(); cullChunks(c.position, distScale); const seen = plane.group.visible; if (mode === 'cost') plane.group.visible = false;
  updateWorld(0, c.position, plane.pos); renderer.setPixelRatio(1); renderer.setSize(1200, 630, false); renderer.render(scene, c); const out = document.createElement('canvas'); out.width = 1200; out.height = 630; out.getContext('2d').drawImage(renderer.domElement, 0, 0);
  plane.group.visible = seen; resize(); cullChunks(cam.position, distScale); updateWorld(0, cam.position, plane.pos); renderer.render(scene, cam); return out;
}
// ---------- Меню ----------
for (const [id, k] of [['sInv', 'inv'], ['sSnd', 'snd'], ['sHigh', 'high']]) { $(id).checked = opt[k]; $(id).onchange = (e) => { opt[k] = e.target.checked; store.set('opt', opt); if (k === 'high') applyQuality(); }; }
$('bCam').onclick = nextCam; $('bMap').onclick = toggleMap; $('mapClose').onclick = closeMap; $('bTime').onclick = nextTime; $('bPause').onclick = pause;
$('bHelp').onclick = () => $('dHelp').showModal(); $('bSet').onclick = () => $('dSet').showModal(); $('bPrice').onclick = () => $('dPrice').showModal();
$('prices').append(priceTable(Object.fromEntries(Object.entries(CRAFT).map(([k, v]) => [k, v.name]))));
$('bShare').onclick = () => openShare(postcard, result); $('bResume').onclick = go; $('bRestart').onclick = () => (mode === 'free' ? openPick(true) : begin(mode));
document.querySelectorAll('#tools button').forEach((b) => b.addEventListener('click', () => b.blur()));
bindBridge(plane.puffs, (k) => audio.rumble(k)); pickCraft(plane.type);
 drawTimes(); pickTime(timeId);

// ---------- Головний цикл ----------
let last = performance.now(), acc = 0, cull = 0, fpsT = 0, fpsN = 0, edge = 0;
function tick(dt) {
  if (state === 'fly' && $('map').hidden && $('turn').hidden) {
    if (dead > 0) { dead -= dt; plane.puffs.update(dt); if (dead < 0.35) $('fade').style.opacity = 1; if (dead <= 0) respawn(); }
    else {
      const inp = input(); acc = Math.min(acc + dt, 0.1);
      while (acc >= 1 / 120 && dead <= 0) { acc -= 1 / 120; let why = plane.step(1 / 120, inp); if (battle.on) { const h = battle.ram(plane); if (h) { plane.hit = h; why = 'Таран'; } } if (why) crash(why); if (plane.events.length) damage(); }
      const P = plane.pos; safeT += dt; if (dead <= 0 && plane.spec.boat) { if (safeT > 3) { safeT = 0; safe = { p: P.clone(), h: plane.heading(), old: safe && { p: safe.p, h: safe.h } }; } } else if (safeT > 3 && P.y > Math.max(0, plane.ground) + 60) { safeT = 0; safe = { p: P.clone(), h: plane.heading() }; }
      if (P.x < L.x0 || P.x > L.x1 || P.z < L.z0 || P.z > L.z1) { const want = Math.atan2(-1900 - P.x, P.z - 800), d = Math.atan2(Math.sin(want - plane.heading()), Math.cos(want - plane.heading())); plane.q.premultiply(tq.setFromAxisAngle(tmp.set(0, 1, 0), -clamp(d, -1, 1) * dt * 0.9)); if ((edge -= dt) <= 0) { edge = 4; note('Край карти. Повертаємо назад', 2.5); } }
    }
    rules(dt); battle.update(dt, plane, keys.has('KeyF') || pad.fire || pad.gp, dead <= 0 && !over, sea); flak.update(dt, plane, dead <= 0 && !over, guns); warn(dt); missiles.update(dt, missileHit); wreck.update(dt); updateBridge(dt); updateShips(dt); plane.puffs.m.material.uniforms.lit.value = 1 - U.night.value * 0.72; plane.puffs.m.material.uniforms.px.value = renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360));
    camera(dt); hud(dt);
  } else if (!started) { if (ready) menuScene(dt); }
  updateWorld(state === 'fly' || !started ? dt : 0, cam.position, plane.pos);
  if ((cull -= dt) <= 0) { cull = 0.2; cullChunks(cam.position, distScale); }
  audio.update();
}
function frame(now) {
  requestAnimationFrame(frame); if (window.varta.stop) return;
  const raw = (now - last) / 1000, dt = Math.min(raw, 0.05); last = now;
  tick(dt); renderer.render(scene, cam);
  // Підлаштування якості під пристрій
  if (state === 'fly' && raw < 0.5) { fpsT += raw; fpsN++; if (fpsT > 2.5) { const f = fpsN / fpsT; fpsT = fpsN = 0; if (f < 40) { if (ratio > 0.55) { ratio *= 0.82; resize(); } else if (opt.high) { opt.high = false; $('sHigh').checked = false; applyQuality(); } else distScale = Math.max(0.45, distScale * 0.85); } } }
}
window.varta = { postcard, bridgeInfo, shipsInfo, missiles, fire, pickCraft, CRAFT, wreck, plane, cam, renderer, scene, begin, tick, pickTime, battle, flak, archState, info: () => ({ mode, clock, state, dead, over, won, spent, lost, overText }), shot() { renderer.render(scene, cam); return renderer.domElement.toDataURL('image/jpeg', 0.85); }, setCam: (i) => { camMode = i; camReady = false; } };
cam.position.set(-3800, 160, -1500); cam.lookAt(-3105, 50, -2361);
requestAnimationFrame(frame);

(async () => {
  const bar = $('loadBar'), text = $('loadText'), prog = (p) => { bar.style.transform = `scaleX(${p})`; text.textContent = `Завантажую протоку: ${Math.round(p * 100)}%`; };
  try {
    const br = loadBridge('bridge.json');
    await loadPart('core.json', 6029109, prog);
    window.varta.bridge = await br; ready = true; pickTime(timeId); drawModes(); text.textContent = 'Можна летіти. Місто й дерева з’являться за мить';
    await loadPart('detail.json', 9399086, (p) => { bar.style.transform = `scaleX(${p})`; });
    window.varta.ships = buildShips(plane.puffs); pickTime(timeId); $('load').hidden = true; window.varta.loaded = true; drawModes();
  } catch (e) { console.error(e); text.textContent = 'Не вдалося завантажити карту. Перевірте з’єднання й оновіть сторінку.'; }
})();
