// Соколина варта: цикл гри, керування, завдання, прилади.
import * as THREE from 'three';
import { scene, sun, TIMES, setTime, updateWorld, cullChunks, loadPart, loadWaves, heightAt, clearHoles, U } from './world.js';
import { Plane } from './plane.js';
import { CRAFT, CATS } from './models.js';
import { buildShips, resetShips, updateShips, shipsInfo } from './ships.js';
import { Missiles } from './missiles.js';
import { Wreck } from './wreck.js';
import { loadBridge, bindBridge, updateBridge, resetBridge, bridgeInfo, deckAt } from './bridge.js';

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
const plane = new Plane(scene), wreck = new Wreck(scene, plane.puffs), missiles = new Missiles(scene, plane.puffs);
{ const c = store.get('craft', 'falcon'); plane.setType(CRAFT[c] ? c : 'falcon'); }
let timeId = store.get('time', 'day'); if (!TIMES[timeId]) timeId = 'day';

// ---------- Завдання ----------
const ARCH = V3(-3105, 0, -2361), ACROSS = V3(0.829, 0, -0.559);
// Кільця: [x, z, висота над поверхнею, радіус]
const RACES = {
  bridge: { name: 'Під аркою', text: 'Уздовж мосту, під прогоном і до порту', start: [5400, 10300, 260], rings: [[4950, 8300, 130], [4250, 5500, 100], [3000, 4250, 85], [1450, 3050, 75], [-250, 1750, 75], [-1650, 200, 80], [-2900, -700, 65], [-3785, -1903, 36, 26], [-3105, -2361, 17, 16, 1], [-2360, -2863, 45, 32], [-2700, -4400, 90], [-4300, -5700, 100], [-5300, -7400, 90]] },
  city: { name: 'Вежі міста', text: 'Фортеця, дахи, порт і дальній форт', start: [-3700, -1500, 260], rings: [[-5550, -3290, 75], [-6170, -2740, 70], [-7600, -3700, 90], [-8700, -5300, 80], [-7700, -6900, 75], [-6500, -7900, 75], [-4700, -8450, 85], [-2200, -9200, 90], [1200, -8900, 90], [4300, -8000, 70], [6000, -9900, 90], [6900, -11700, 80]] },
};
const SHIPS = [[3440, -5803, 'патрульний катер'], [7309, -6020, 'моторний човен'], [6024, 16770, 'контейнеровоз біля порту'], [8597, -15478, 'суховантаж на півночі'], [-860, 3441, 'буксир біля Тузли'], [-2741, -2563, 'контейнеровоз біля арки'], [-2363, 15910, 'суховантаж на півдні'], [-4412, -1628, 'судно біля барж'], [-4730, 10320, 'суховантаж на рейді']];
const PLACES = [['Керч', -8600, -6900], ['Острів Тузла', 900, 3300], ['Арка мосту', 1700, -3300], ['Керченська фортеця', -11500, -1700], ['Фортеця Єні-Кале', 4300, -8000], ['Коса Чушка', 12500, -9500], ['Тамань', 15500, 9500], ['Порт Тамань', 9300, 16000], ['Озеро Тобечицьке', -15500, 11900], ['Озеро Чокрацьке', -17500, -17000], ['Азовське море', 5000, -20500], ['Чорне море', -1500, 21500]];

let mode = 'free', rings = [], idx = 0, clock = 0, found = [], state = 'menu', started = false, ready = false, over = false;
const ringGroup = new THREE.Group(); scene.add(ringGroup);
const mRing = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, fog: false, depthWrite: false });
const RM = { next: mRing('#ffc21a', 1), later: mRing('#ffffff', 0.42), done: mRing('#ffffff', 0) };

function buildRings() {
  ringGroup.clear(); rings = [];
  if (!RACES[mode]) return;
  const L = RACES[mode].rings;
  L.forEach(([x, z, h, r = 42, arch], i) => {
    const p = V3(x, Math.max(0, heightAt(x, z)) + h, z), a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)];
    const d = arch ? ACROSS.clone() : V3(b[0] - a[0], 0, b[1] - a[1]).normalize();
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, r > 30 ? 2.2 : 1.1, 10, 56), RM.later);
    m.position.copy(p); m.lookAt(p.clone().add(d)); m.renderOrder = 6; ringGroup.add(m);
    rings.push({ p, d, r, m });
  });
  paintRings();
}
function paintRings() { rings.forEach((r, i) => { r.m.visible = i >= idx && i < idx + 4; r.m.material = i === idx ? RM.next : RM.later; }); }

function begin(id, from) {
  mode = id; idx = 0; clock = 0; found = []; over = false; started = true;
  wreck.clear(); missiles.clear(); clearHoles(); resetBridge(); resetShips(); dead = 0; bigScreen(); $('fade').style.opacity = 0;
  buildRings();
  if (RACES[id]) { const [x, z, h] = RACES[id].start, r = rings[0].p; plane.reset(V3(x, Math.max(0, heightAt(x, z)) + h, z), Math.atan2(r.x - x, -(r.z - z)), 115); }
  else if (id === 'watch') plane.reset(V3(-1500, 260, -400), -0.9, 110);
  else launch(from || pick);
  safe = null; camReady = false; look.x = look.y = 0;
  go();
  note(plane.spec.bombs && id === 'free' ? touch ? 'Кнопка «Бомба» скидає бомбу, приціл показує, куди вона впаде' : 'Клавіша F скидає бомбу, приціл показує, куди вона впаде' : plane.spec.boat ? touch ? 'Кнопка «Газ» розганяє, джойстик повертає' : 'Shift додає газу, A і D повертають' : plane.spec.missiles && id === 'free' ? touch ? 'Кнопка «Вогонь» пускає ракету' : 'Клавіша F пускає ракету' : id === 'free' ? plane.onWater ? 'Дай повний газ і тягни S, щоб злетіти' : 'Небо твоє. Лети куди хочеш' : id === 'watch' ? 'Знайди всі дев’ять суден: підлети до кожного ближче 350 м' : 'Лети крізь жовті кільця', 3.5);
}
// На телефоні: весь екран і горизонтальне положення, якщо браузер дозволяє
function bigScreen() {
  if (!touch) return; const e = document.documentElement, lock = () => screen.orientation?.lock?.('landscape').catch(() => {});
  if (document.fullscreenElement) lock(); else try { (e.requestFullscreen?.({ navigationUI: 'hide' }) || Promise.reject()).then(lock).catch(() => {}); } catch {}
  if (innerHeight > innerWidth) setTimeout(() => { if (state === 'fly' && innerHeight > innerWidth) note('Поверни телефон горизонтально: так зручніше', 3); }, 3800);
}
function go() { state = 'fly'; document.body.classList.remove('menu'); $('view').focus?.(); audio.start(); document.activeElement?.blur(); }
function pause() {
  if (state !== 'fly') return; state = 'menu'; document.body.classList.add('menu');
  $('title').textContent = over ? 'Готово' : 'Пауза'; $('sub').textContent = over ? overText : modeName() + (mode === 'free' ? '' : ', ' + fmt(clock));
  $('resume').hidden = false; $('lead').hidden = true; drawModes(); keys.clear(); $('panel').scrollTop = 0;
}
const freeName = () => plane.spec.boat ? 'Вільне плавання' : 'Вільний політ';
const modeName = () => mode === 'free' ? freeName() : mode === 'watch' ? 'Варта' : RACES[mode].name;
const fmt = (t) => Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0').replace('.', ',');
let overText = '';
function finish() {
  const best = store.get('best', {}), old = best[mode], rec = !old || clock < old; if (rec) { best[mode] = clock; store.set('best', best); }
  overText = `${modeName()}: ${fmt(clock)}. ` + (rec ? (old ? 'Новий рекорд!' : 'Перший результат записано.') : 'Рекорд ' + fmt(old) + '.');
  over = true; audio.chime(3); note(overText, 5); const m = mode; setTimeout(() => { if (over && mode === m) pause(); }, 3200);
}
function drawModes() {
  const best = store.get('best', {});
  const list = [['free', freeName(), 'Обери на мапі, звідки стартувати'], ['bridge', RACES.bridge.name, RACES.bridge.text], ['city', RACES.city.name, RACES.city.text], ['watch', 'Варта', 'Знайди дев’ять суден на час']];
  $('bResume').textContent = plane.spec.boat ? 'Пливти далі' : over ? 'Літати далі' : 'Продовжити політ'; if (started && !over) $('sub').textContent = modeName() + (mode === 'free' ? '' : ', ' + fmt(clock));
  $('lead').textContent = plane.spec.boat ? 'Пливи Керченською протокою' : 'Лети над Керченською протокою';
  $('modes').replaceChildren(...list.map(([id, n, t]) => {
    const b = document.createElement('button'), h = document.createElement('b'), s = document.createElement('span'); b.id = 'm-' + id; h.textContent = n; s.textContent = t; b.append(h, s);
    if (best[id]) { const e = document.createElement('em'); e.textContent = fmt(best[id]); b.append(e); }
    const dry = plane.spec.boat && RACES[id]; if (dry) s.textContent = 'Лише для літальних апаратів'; b.disabled = !ready || dry; b.onclick = () => (id === 'free' ? openPick(true) : begin(id)); return b;
  }));
}
// ---------- Вибір транспорту ----------
let cat = plane.spec.cat; const thumbs = new Map();
function pickCraft(id) {
  plane.setType(id); store.set('craft', id); camReady = false; cat = plane.spec.cat; document.body.classList.toggle('armed', !!plane.spec.missiles); $('pFire').textContent = plane.spec.bombs ? 'Бомба' : 'Вогонь'; document.body.classList.toggle('boat', !!plane.spec.boat);
  if (plane.spec.boat && RACES[mode]) { mode = 'free'; over = false; buildRings(); $('sub').textContent = modeName(); }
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
    p.title = 'Сила руйнувань: ' + FORCE[t.power]; p.setAttribute('role', 'img'); p.setAttribute('aria-label', p.title); p.append('Сила'); for (let i = 1; i <= 4; i++) { const u = document.createElement('u'); if (i <= t.power) u.className = 'on'; p.append(u); }
    b.setAttribute('aria-pressed', id === plane.type); b.append(thumb(id), h, s, p); b.onclick = () => pickCraft(id); return b;
  })); $('craft').scrollLeft = at;
  const on = $('craft').querySelector('[aria-pressed=true]'), w = $('craft'); if (on) { if (on.offsetLeft - w.offsetLeft < w.scrollLeft) w.scrollLeft = on.offsetLeft - w.offsetLeft - 8; else if (on.offsetLeft - w.offsetLeft + on.offsetWidth > w.scrollLeft + w.clientWidth) w.scrollLeft = on.offsetLeft - w.offsetLeft + on.offsetWidth - w.clientWidth + 40; }
}
$('craft').addEventListener('wheel', (e) => { const w = $('craft'); if (w.scrollWidth <= w.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; w.scrollLeft += e.deltaY; e.preventDefault(); }, { passive: false });
function goal() {
  if (over) return null;
  if (rings.length) return rings[idx] && { p: rings[idx].p };
  if (mode === 'watch') { let b = null, d = 1e9; SHIPS.forEach((s, i) => { if (found.includes(i)) return; const k = Math.hypot(s[0] - plane.pos.x, s[1] - plane.pos.z); if (k < d) { d = k; b = { p: V3(s[0], 18, s[1]) }; } }); return b; }
  return null;
}
const rel = new THREE.Vector3(); let lastSide = 0;
function rules(dt, prev) {
  if (over || mode === 'free') return;
  clock += dt;
  if (rings.length) {
    const r = rings[idx], a = rel.subVectors(prev, r.p).dot(r.d), b = rel.subVectors(plane.pos, r.p).dot(r.d);
    if (a * b <= 0 && a !== b) {
      const hit = prev.clone().lerp(plane.pos, a / (a - b)).distanceTo(r.p);
      if (hit < r.r + 5) { idx++; audio.chime(1); paintRings(); if (idx >= rings.length) finish(); else if (r.r < 20) note('Чисто під аркою!', 2); }
      else if (hit < 350) note('Повз кільце. Розвертайся', 2);
    }
  } else SHIPS.forEach((s, i) => {
    if (found.includes(i) || Math.hypot(s[0] - plane.pos.x, plane.pos.y - 10, s[1] - plane.pos.z) > 350) return;
    found.push(i); audio.chime(2); note('Знайдено: ' + s[2], 2.6); if (found.length === SHIPS.length) finish();
  });
}

// ---------- Аварія та повернення ----------
let safe = null, safeT = 0, dead = 0;
let DEAD = 4.6; let shake = 0; const cc = { p: V3(), a: 0, r: 0 };
const OUTCOME = (br) => ({ full: 'Арка падає!', arch: 'Влучання в арку', deck: 'Прогін мосту обвалився', pier: 'Опора впала разом із прогоном', col: 'Колону опори зруйновано', sink: wreck.ship?.barge ? 'Баржа тоне' : 'Корабель тоне', ship: 'Влучання! Судно ще тримається' })[br];
function fire() {
  if (state !== 'fly' || dead > 0 || !$('map').hidden || !plane.spec.missiles) return;
  if (missiles.fire(plane)) plane.spec.bombs ? audio.whistle() : audio.launch(); else note(plane.spec.bombs ? 'Нові бомби вже підвішують' : 'Ракети перезаряджаються', 1.2);
}
function missileHit(hit, power, drift) {
  wreck.blast(hit, power, drift, drift.clone().multiplyScalar(0.15), null); const d = hit.point.distanceTo(plane.pos), t = OUTCOME(wreck.broke); if (t) note(t, 2.2); shake = Math.max(shake, clamp(1 - d / 500, 0, 0.8)); audio.boom(hit.water, clamp(1.1 - d / 2600, 0.12, 1));
}
function crash(why) {
  wreck.crash(plane, plane.hit); const br = wreck.broke, boat = br === 'sink' || br === 'ship'; dead = DEAD = br === 'full' ? 9.5 : br === 'sink' ? 13 : br ? 7.5 : 4.6; shake = 1 + plane.spec.power * 0.25; note(OUTCOME(br) || (/^(bridge|piers)/.test(plane.hit.name) ? 'Бетон витримав удар' : why), 2.6);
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
  if (plane.spec.boat) { const b = safe?.old || safe; plane.reset(b ? b.p : plane.pos, b ? b.h : plane.heading()); camReady = false; safe = null; return; }
  let p = safe ? safe.p.clone() : plane.pos.clone(), h = safe ? safe.h : plane.heading();
  if (rings.length && !over) { const r = rings[Math.min(idx, rings.length - 1)]; const d = rings[idx - 1] ? rings[idx - 1].p : r.p.clone().addScaledVector(r.d, -900); p = d.clone(); h = Math.atan2(r.p.x - p.x, -(r.p.z - p.z)); }
  p.y = Math.max(p.y, Math.max(0, heightAt(p.x, p.z)) + (rings.length ? 130 : 180)); plane.reset(p, h, 110); camReady = false;
}
const L = { x0: -21800, x1: 30000, z0: -21800, z1: 23800 };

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
  if (!e.repeat) { if (e.code === 'KeyF') fire(); if (e.code === 'KeyC') nextCam(); if (e.code === 'KeyM') toggleMap(); if (e.code === 'KeyT') nextTime(); if (e.code === 'KeyR' && !dead) { dead = 0.01; } else if (dead > 0 && dead < DEAD - 0.8 && /^(KeyR|Space|Enter)$/.test(e.code)) dead = Math.min(dead, 0.35); }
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
const mapImg = new Image(); mapImg.src = 'map.webp'; const MW = 1680, MH = 1500, mx = (x) => (x + 24000) / 56000 * MW, mz = (z) => (z + 24000) / 50000 * MH;
function hud(dt) {
  if (nt > 0 && (nt -= dt) <= 0) $('note').classList.remove('on');
  const P = plane.pos, h = (plane.heading() * 180 / Math.PI + 360) % 360;
  set('spd', String(Math.round(plane.speed * 3.6))); set('alt', String(Math.max(0, Math.round(P.y - 2)))); set('thrN', String(Math.round(plane.throttle * 100))); $('thr').style.transform = `scaleX(${plane.throttle})`;
  set('agl', plane.damaged() ? 'крило пошкоджене' : plane.onWater ? 'на воді' : plane.ground > 0 ? 'до землі ' + Math.max(0, Math.round(P.y - plane.ground)) + ' м' : 'над водою'); set('hdg', `курс ${String(Math.round(h) % 360).padStart(3, '0')}° ${DIR[Math.round(h / 45) % 8]}`);
  set('taskName', modeName()); set('taskInfo', mode === 'free' ? '' : (rings.length ? `Кільце ${Math.min(idx + 1, rings.length)} з ${rings.length}` : `Знайдено ${found.length} з ${SHIPS.length}`) + ' · ' + fmt(clock));
  // Куди дивиться ніс
  const bomb = plane.spec.bombs && dead <= 0; if (!bomb || !missiles.aim(plane, tmp)) tmp.copy(P).addScaledVector(plane.fwd, 600); tmp.project(cam); $('cross').classList.toggle('bomb', !!bomb); const cr = $('cross'); set('ammo', plane.spec.missiles ? `${plane.spec.bombs ? 'Бомби' : 'Ракети'} ${plane.ammo} з ${plane.spec.missiles}` : ''); cr.style.display = !plane.spec.boat && dead <= 0 && camMode < 2 && tmp.z > -1 && tmp.z < 1 && !look.t ? '' : 'none'; cr.style.transform = `translate(${(tmp.x + 1) / 2 * innerWidth}px,${(1 - tmp.y) / 2 * innerHeight}px)`;
  const g = goal(), el = $('target'); el.style.display = g ? '' : 'none';
  if (g) {
    const v = tmp.copy(g.p).applyMatrix4(cam.matrixWorldInverse), behind = v.z > 0; v.applyMatrix4(cam.projectionMatrix); let x = v.x, y = v.y; if (behind) { x = -x; y = -y; }
    const inside = !behind && Math.abs(x) < 0.9 && Math.abs(y) < 0.82; if (!inside) { const k = 1 / Math.max(Math.abs(x) / 0.88, Math.abs(y) / 0.62, 1e-3); x *= k; y *= k; }
    el.style.transform = `translate(${(x + 1) / 2 * innerWidth}px,${(1 - y) / 2 * innerHeight}px)`; $('arrow').style.display = inside ? 'none' : ''; $('mark').style.display = inside ? '' : 'none'; $('arrow').setAttribute('transform', `rotate(${Math.atan2(x * innerWidth, y * innerHeight) * 180 / Math.PI})`);
    const d = g.p.distanceTo(P); set('dist', d > 1000 ? (d / 1000).toFixed(1).replace('.', ',') + ' км' : Math.round(d / 10) * 10 + ' м');
  }
  mini();
}
const mc = $('mini').getContext('2d');
const dot = (c, x, z, r, f) => { c.beginPath(); c.arc(mx(x), mz(z), r, 0, 7); c.fillStyle = f; c.fill(); c.lineWidth = r * 0.35; c.strokeStyle = '#10232b'; c.stroke(); };
function marks(c, r) {
  if (rings.length && !over) { c.beginPath(); rings.slice(idx).forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](mx(q.p.x), mz(q.p.z))); c.lineWidth = r * 0.45; c.strokeStyle = '#ffc928'; c.stroke(); rings.slice(idx).forEach((q, i) => dot(c, q.p.x, q.p.z, i ? r * 0.6 : r, '#ffc928')); }
  if (mode === 'watch') SHIPS.forEach((s, i) => dot(c, s[0], s[1], r, found.includes(i) ? '#8fa3a8' : '#ffc928'));
}
const arrow = (c, r) => { c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.7, r * 0.8); c.lineTo(0, r * 0.4); c.lineTo(-r * 0.7, r * 0.8); c.closePath(); c.fillStyle = '#d8351f'; c.fill(); c.lineWidth = r * 0.16; c.strokeStyle = '#fff'; c.stroke(); };
function mini() {
  const c = mc; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#2f7f92'; c.fillRect(0, 0, 360, 360);
  c.translate(180, 180); c.rotate(-plane.heading()); c.scale(1.9, 1.9); c.translate(-mx(plane.pos.x), -mz(plane.pos.z)); if (mapImg.complete) c.drawImage(mapImg, 0, 0, MW, MH); marks(c, 7);
  c.setTransform(1, 0, 0, 1, 180, 180); arrow(c, 24);
}
// ---------- Мапа і вибір старту ----------
const HEIGHTS = [['water', 'З води'], ['100', '100 м'], ['300', '300 м'], ['1000', '1000 м']];
const SPOTS = [['Біля арки', -2560, -2730, -0.98], ['Керч', -9200, -4300, 0.55], ['Тузла', 200, 1300, 2.3], ['Порт', 7200, 14200, 2.2], ['Чушка', 11500, -9800, 0.7]];
const pick = Object.assign({ x: -1300, z: 900, h: -0.72, alt: '300' }, store.get('start', {})); let picking = false, fresh = false, pdrag = null;
if (![pick.x, pick.z, pick.h].every(Number.isFinite)) Object.assign(pick, { x: -1300, z: 900, h: -0.72 });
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
  for (const [t, x, z] of PLACES) { c.strokeStyle = '#10232b'; c.fillStyle = '#fff'; c.strokeText(t, mx(x), mz(z)); c.fillText(t, mx(x), mz(z)); }
  const x = picking ? pick.x : plane.pos.x, z = picking ? pick.z : plane.pos.z, h = picking ? pick.h : plane.heading();
  c.translate(mx(x), mz(z)); c.rotate(h);
  if (picking) { c.strokeStyle = '#ffc928'; c.setLineDash([9 * k, 6 * k]); c.beginPath(); c.moveTo(0, -24 * k); c.lineTo(0, -78 * k); c.lineWidth = 3.4 * k; c.stroke(); c.setLineDash([]); c.beginPath(); c.arc(0, 0, 22 * k, 0, 7); c.lineWidth = 3 * k; c.stroke(); }
  arrow(c, 13 * k);
}
mapImg.addEventListener('load', () => { if (!$('map').hidden) drawBig(); });
{ const big = $('big'), world = (e) => { const b = big.getBoundingClientRect(); return [clamp((e.clientX - b.left) / b.width * 56000 - 24000, L.x0 + 500, L.x1 - 500), clamp((e.clientY - b.top) / b.height * 50000 - 24000, L.z0 + 500, L.z1 - 500)]; };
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
  update() { if (!this.c) return; const t = this.c.currentTime, on = opt.snd && state === 'fly' && dead <= 0; this.out.gain.setTargetAtTime(on ? 0.55 : 0, t, 0.12); const r = (48 + plane.throttle * 46 + plane.speed * 0.1) * plane.spec.engine; for (const [o, k] of this.o) o.frequency.setTargetAtTime(r * k, t, 0.1); this.f.frequency.setTargetAtTime(260 + plane.throttle * 700, t, 0.1); this.wf.frequency.setTargetAtTime(300 + plane.speed * 5, t, 0.1); this.w.gain.setTargetAtTime(clamp(plane.speed / 260, 0, 1) ** 2 * 0.5 + (plane.spec.jet ? 0.15 + plane.throttle * 0.35 : 0), t, 0.1); this.eng.gain.setTargetAtTime(plane.spec.jet ? 0.05 : 0.16, t, 0.1); },
  whistle() { if (!this.c || !opt.snd) return; const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(1500, t + 0.15); o.frequency.exponentialRampToValueAtTime(480, t + 2.6); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 2.7); },
  launch() { if (!this.c || !opt.snd) return; this.noise(3000, 420, 1.3, 0.45, 'bandpass'); this.noise(500, 120, 0.7, 0.5); },
  tone(f, at, len, v) { const c = this.c, o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + 0.01); g.gain.exponentialRampToValueAtTime(0.001, at + len); o.connect(g); g.connect(c.destination); o.start(at); o.stop(at + len); },
  chime(n) { if (!this.c || !opt.snd) return; const t = this.c.currentTime; [[660, 990], [523, 659, 784], [523, 659, 784, 1047]][n - 1].forEach((f, i) => this.tone(f, t + i * 0.1, 0.5, 0.2)); },
  rumble(k) { if (!this.c || !opt.snd) return; setTimeout(() => { this.noise(420, 45, k === 'full' ? 6 : 3.5, 0.8); this.noise(1500, 200, 2.2, 0.3, 'bandpass'); if (k === 'full' || k === 'arch') [310, 233, 415, 180].forEach((f, i) => this.tone(f, this.c.currentTime + 0.2 + i * 0.35, 1.1, 0.12)); }, 350); },
  noise(f0, f1, len, v, type = 'lowpass') { const c = this.c, t = c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = this.nb; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); n.connect(f); f.connect(g); g.connect(c.destination); n.start(t, Math.random()); n.stop(t + len); },
  crack() { if (!this.c || !opt.snd) return; this.noise(3200, 500, 0.4, 0.5, 'bandpass'); this.tone(150, this.c.currentTime, 0.25, 0.4); },
  boom(water, k = 1) { if (!this.c || !opt.snd) return; const t = this.c.currentTime; if (water) this.noise(2600, 300, 1.6, k * 0.4); this.noise(900, 40, 3.2, k * 1); this.noise(1800, 60, 1.4, k * 0.7); this.noise(4200, 900, 0.5, k * 0.35, 'bandpass'); this.tone(52, t, 0.9, k * 0.7); this.tone(230, t + 0.05, 0.3, k * 0.12); },
};

// ---------- Меню ----------
for (const [id, k] of [['sInv', 'inv'], ['sSnd', 'snd'], ['sHigh', 'high']]) { $(id).checked = opt[k]; $(id).onchange = (e) => { opt[k] = e.target.checked; store.set('opt', opt); if (k === 'high') applyQuality(); }; }
$('bCam').onclick = nextCam; $('bMap').onclick = toggleMap; $('mapClose').onclick = closeMap; $('bTime').onclick = nextTime; $('bPause').onclick = pause;
$('bHelp').onclick = () => $('dHelp').showModal(); $('bSet').onclick = () => $('dSet').showModal();
$('bResume').onclick = go; $('bRestart').onclick = () => (mode === 'free' ? openPick(true) : begin(mode));
document.querySelectorAll('#tools button').forEach((b) => b.addEventListener('click', () => b.blur()));
bindBridge(plane.puffs, (k) => audio.rumble(k)); pickCraft(plane.type);
 drawTimes(); pickTime(timeId);

// ---------- Головний цикл ----------
let last = performance.now(), acc = 0, cull = 0, fpsT = 0, fpsN = 0, edge = 0; const prev = V3();
function tick(dt) {
  if (state === 'fly' && $('map').hidden) {
    if (dead > 0) { dead -= dt; plane.puffs.update(dt); if (dead < 0.35) $('fade').style.opacity = 1; if (dead <= 0) respawn(); }
    else {
      const inp = input(); acc = Math.min(acc + dt, 0.1);
      while (acc >= 1 / 120 && dead <= 0) { acc -= 1 / 120; prev.copy(plane.pos); const why = plane.step(1 / 120, inp); if (why) crash(why); else rules(1 / 120, prev); if (plane.events.length) damage(); }
      const P = plane.pos; safeT += dt; if (dead <= 0 && plane.spec.boat) { if (safeT > 3) { safeT = 0; safe = { p: P.clone(), h: plane.heading(), old: safe && { p: safe.p, h: safe.h } }; } } else if (safeT > 3 && P.y > Math.max(0, plane.ground) + 60) { safeT = 0; safe = { p: P.clone(), h: plane.heading() }; }
      if (P.x < L.x0 || P.x > L.x1 || P.z < L.z0 || P.z > L.z1) { const want = Math.atan2(4000 - P.x, P.z - 1000), d = Math.atan2(Math.sin(want - plane.heading()), Math.cos(want - plane.heading())); plane.q.premultiply(tq.setFromAxisAngle(tmp.set(0, 1, 0), -clamp(d, -1, 1) * dt * 0.9)); if ((edge -= dt) <= 0) { edge = 4; note('Край карти. Повертаємо назад', 2.5); } }
    }
    missiles.update(dt, missileHit); wreck.update(dt); updateBridge(dt); updateShips(dt); plane.puffs.m.material.uniforms.lit.value = 1 - U.night.value * 0.72; plane.puffs.m.material.uniforms.px.value = renderer.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360));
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
window.varta = { bridgeInfo, shipsInfo, missiles, fire, pickCraft, CRAFT, wreck, plane, cam, renderer, scene, begin, tick, pickTime, rings: () => rings, info: () => ({ mode, idx, found, clock, state, dead, over }), shot() { renderer.render(scene, cam); return renderer.domElement.toDataURL('image/jpeg', 0.85); }, setCam: (i) => { camMode = i; camReady = false; } };
cam.position.set(-3800, 160, -1500); cam.lookAt(-3105, 50, -2361);
requestAnimationFrame(frame);

(async () => {
  const bar = $('loadBar'), text = $('loadText'), prog = (p) => { bar.style.transform = `scaleX(${p})`; text.textContent = `Завантажую протоку: ${Math.round(p * 100)}%`; };
  try {
    const br = loadBridge('bridge.json');
    await loadPart('core.json', 7430398, prog);
    window.varta.bridge = await br; ready = true; pickTime(timeId); drawModes(); text.textContent = 'Можна летіти. Місто й дерева з’являться за мить';
    await loadPart('detail.json', 14828380, (p) => { bar.style.transform = `scaleX(${p})`; });
    window.varta.ships = buildShips(plane.puffs); pickTime(timeId); $('load').hidden = true; window.varta.loaded = true;
  } catch (e) { console.error(e); text.textContent = 'Не вдалося завантажити карту. Перевірте з’єднання й оновіть сторінку.'; }
})();
