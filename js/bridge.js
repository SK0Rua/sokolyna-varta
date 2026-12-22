// Міст: змодельована арка з окремих балок і прогони, що ламаються.
import * as THREE from 'three';
import { scene, CN, CR, breakable, addCut, setCut, clearCuts, inCut, baseMaterial, heightAt } from './world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a = 1) => (Math.random() - 0.5) * 2 * a, UP = V(0, 1, 0);
const M = new THREE.Matrix4(), dq = new THREE.Quaternion(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0), t1 = V(), t2 = V(), t3 = V();
let puffs = null, onSound = () => {};
export function bindBridge(p, sound) { puffs = p; onSound = sound; }

// ---------- Полотно: осьові лінії автомобільного і залізничного прогонів ----------
const DECK = { road: { w: 17 }, rail: { w: 11 } }, grid = new Map(), GC = 64; let piers = [];
// Найближче полотно: {kind, y, lat, half, c, d}; margin — запас збоку
export function deckAt(x, z, margin = 0) {
  let best = null;
  for (const s of grid.get(Math.floor(x / GC) + ',' + Math.floor(z / GC)) || []) {
    const u = (x - s.a.x) * s.d.x + (z - s.a.z) * s.d.z; if (u < -0.5 || u > s.len + 0.5) continue;
    const lat = (x - s.a.x) * s.d.z - (z - s.a.z) * s.d.x, over = Math.abs(lat) - s.half; if (over > margin || (best && over >= best.over)) continue;
    best = { kind: s.kind, half: s.half, over, lat, y: s.a.y + (s.b.y - s.a.y) * u / s.len, d: s.d, c: V(s.a.x + s.d.x * u, 0, s.a.z + s.d.z * u) };
  }
  return best;
}
// Опора під уламком: ціле полотно мосту або земля
export function floorAt(p) { const k = deckAt(p.x, p.z); return k && p.y > k.y - 1.2 && !inCut(t3.set(p.x, k.y - 0.5, p.z)) ? k.y : heightAt(p.x, p.z); }

// ---------- Арка ----------
const beams = [], meshes = []; let box = new THREE.Box3(), hits = [], built = false;
const paint = (c, k) => breakable(new THREE.MeshPhongMaterial({ color: c, shininess: 40, specular: '#333', side: THREE.DoubleSide }), 'arch' + k);

// Коробчаста балка з полицями і ребрами; одиничний переріз, довжина 1 уздовж Z
function boxRib() {
  const s = new THREE.Shape(), p = [[-0.62, -0.56], [0.62, -0.56], [0.62, -0.45], [0.5, -0.45], [0.5, 0.45], [0.62, 0.45], [0.62, 0.56], [-0.62, 0.56], [-0.62, 0.45], [-0.5, 0.45], [-0.5, -0.45], [-0.62, -0.45]];
  p.forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y)); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -0.5); return g;
}
function iBeam() {
  const s = new THREE.Shape(), p = [[-0.6, -0.6], [0.6, -0.6], [0.6, -0.4], [0.16, -0.4], [0.16, 0.4], [0.6, 0.4], [0.6, 0.6], [-0.6, 0.6], [-0.6, 0.4], [-0.16, 0.4], [-0.16, -0.4], [-0.6, -0.4]];
  p.forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y)); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }); g.translate(0, 0, -0.5); return g;
}
function segDist(a, b, c, d) {          // відстань між відрізками; параметри в segDist.s / .t
  const d1 = t1.subVectors(b, a), d2 = t2.subVectors(d, c), r = t3.subVectors(a, c), A = d1.dot(d1), E = d2.dot(d2), f = d2.dot(r), C = d1.dot(r), B = d1.dot(d2), den = A * E - B * B;
  let s = den > 1e-6 ? THREE.MathUtils.clamp((B * f - C * E) / den, 0, 1) : 0, t = E > 1e-9 ? (B * s + f) / E : 0;
  if (t < 0) { t = 0; s = THREE.MathUtils.clamp(-C / Math.max(A, 1e-9), 0, 1); } else if (t > 1) { t = 1; s = THREE.MathUtils.clamp((B - C) / Math.max(A, 1e-9), 0, 1); }
  segDist.s = s; segDist.t = t; const x = r.x + d1.x * s - d2.x * t, y = r.y + d1.y * s - d2.y * t, z = r.z + d1.z * s - d2.z * t; return Math.sqrt(x * x + y * y + z * z);
}

export async function loadBridge(url) {
  const j = await (await fetch(url)).json();
  for (const kind of ['road', 'rail']) for (const q of j[kind]) {
    const a = V(q[0], q[1], q[2]), b = V(q[3], q[4], q[5]), d = V(b.x - a.x, 0, b.z - a.z), len = d.length(); if (len < 0.5) continue; d.divideScalar(len);
    const s = { kind, a, b, d, len, half: DECK[kind].w / 2 }, r = 26;
    for (let x = Math.floor((Math.min(a.x, b.x) - r) / GC); x <= Math.floor((Math.max(a.x, b.x) + r) / GC); x++) for (let z = Math.floor((Math.min(a.z, b.z) - r) / GC); z <= Math.floor((Math.max(a.z, b.z) + r) / GC); z++) { const k = x + ',' + z; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); }
  }
  piers = j.piers.map(([x, y, z, ...cols]) => ({ x, y, z, cols, pts: 0, gone: new Set() }));

  const white = paint('#e6eaed', 1), grey = paint('#c3cbd1', 2), dark = paint('#7f8b94', 3), cyl = new THREE.CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2), cube = new THREE.BoxGeometry(1, 1, 1);
  const groups = { rib: [], mid: [], rod: [] };
  j.beams.forEach((q) => {
    const a = V(q[0], q[1], q[2]), b = V(q[3], q[4], q[5]), w = q[6], h = q[7], y = V(q[8], q[9], q[10]), z = b.clone().sub(a), len = z.length(); z.divideScalar(len);
    const x = V().crossVectors(y, z).normalize(), kind = w > 1.4 ? 'rib' : w < 0.45 && h < 0.45 && Math.abs(z.y) > 0.35 ? 'rod' : 'mid';
    const e = { kind, a, b, len, rad: kind === 'rib' ? 1.25 : kind === 'mid' ? Math.max(w, h) * 0.65 : 0.2, home: new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(x, V().crossVectors(z, x), z)), p: a.clone().add(b).multiplyScalar(0.5), q: new THREE.Quaternion(), v: V(), ax: V(1, 0, 0), w: 0, state: 'ok', wait: 0, links: [], base: false };
    e.mid = e.p.clone(); e.q.copy(e.home);
    // кожна балка — набір деталей: [меш, масштаб, зсув уздовж осі]
    e.parts = kind === 'rib' ? [['rib', V(w * 1.08, h * 1.08, len + 0.5), 0], ['node', V(w * 1.5, h * 1.34, 1.5), -len / 2], ['stiff', V(w * 1.2, h * 1.02, 0.12), -len / 6], ['stiff', V(w * 1.2, h * 1.02, 0.12), len / 6]]
      : kind === 'mid' ? [['mid', V(Math.max(w, 0.5) * 1.15, Math.max(h, 0.5) * 1.15, len), 0]] : [['rod', V(0.2, 0.2, len), 0], ['clamp', V(0.42, 0.42, 1.1), (a.y < b.y ? -1 : 1) * (len / 2 - 0.6)]];
    beams.push(e); groups[kind].push(e); box.expandByPoint(a).expandByPoint(b);
  });
  box.expandByScalar(12);
  const defs = { rib: [boxRib(), white], node: [cube, grey], stiff: [cube, grey], mid: [iBeam(), white], rod: [cyl, grey], clamp: [cyl, dark] }, count = {};
  beams.forEach((e) => e.parts.forEach((p) => { count[p[0]] = (count[p[0]] || 0) + 1; }));
  for (const [k, [g, m]] of Object.entries(defs)) { const im = defs[k].im = new THREE.InstancedMesh(g, m, count[k]); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; im.n = 0; meshes.push(im); scene.add(im); }
  beams.forEach((e) => { e.parts = e.parts.map(([k, s, o]) => ({ im: defs[k].im, i: defs[k].im.n++, s, o })); place(e); });
  // Хто на кому тримається: кінець балки торкається іншої балки (ванти не несуть)
  const st = beams.filter((e) => e.kind !== 'rod');
  for (const e of beams) { for (const f of st) if (f !== e && (segDist(e.a, e.a, f.a, f.b) < 2 || segDist(e.b, e.b, f.a, f.b) < 2)) { e.links.push(f); if (e.kind !== 'rod') f.links.push(e); } e.base = e.kind !== 'rod' && Math.min(e.a.y, e.b.y) < 41.5; }
  let n = 0; for (const e of st) if (e.arch === undefined) { const q = [e]; e.arch = n; while (q.length) for (const f of q.pop().links) if (f.arch === undefined && f.kind !== 'rod') { f.arch = n; q.push(f); } n++; }
  for (const e of beams) if (e.kind === 'rod') e.arch = e.links[0]?.arch ?? 0;
  hits = new Array(n).fill(0); built = true; makeSpans(n);
  return { beams: beams.length, arches: n, kinds: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length])) };
}
function place(e) { for (const p of e.parts) { if (e.state === 'gone') M.copy(ZERO); else { M.compose(t1.set(0, 0, p.o).applyQuaternion(e.q).add(e.p), e.q, p.s); } p.im.setMatrixAt(p.i, M); p.im.instanceMatrix.needsUpdate = true; } }

// Чи торкається літак арки. Перевіряємо фюзеляж, хвіст і весь розмах крила, а не окремі точки
const fa = V(), fb = V(), wa = V(), wb = V(), ta = V(), tb = V();
// Проміжні точки між кроками, щоб на великій швидкості не проскочити крізь тонку балку
export function archSweep(pl, from) {
  if (!built || !box.containsPoint(pl.pos)) return null;
  const n = Math.max(1, Math.ceil(from.distanceTo(pl.pos) / 0.25));
  for (let i = 1; i <= n; i++) { const h = archHit(pl, sw.lerpVectors(from, pl.pos, i / n)); if (h) return h; }
  return null;
}
const sw = new THREE.Vector3();
// Ракета: відрізок проти балок
export function archRay(a, b) {
  if (!built || !(box.containsPoint(a) || box.containsPoint(b))) return null; let best = null, bs = 2;
  for (const e of beams) { if (e.state !== 'ok' || segDist(a, b, e.a, e.b) > e.rad + 0.3 || segDist.s >= bs) continue; bs = segDist.s; best = { point: V().lerpVectors(e.a, e.b, segDist.t), normal: V().subVectors(a, b).normalize(), name: 'arch', beam: e, side: 0 }; }
  return best;
}
export function archHit(pl, pos = pl.pos) {
  if (!built || !box.containsPoint(pos)) return null;
  const { fwd, right, up } = pl, S = pl.spec, L = pl.lost.L ? S.stub : S.span, R = pl.lost.R ? S.stub : S.span; let tip = null;
  fa.copy(pos).addScaledVector(fwd, S.nose); fb.copy(pos).addScaledVector(fwd, -S.back).addScaledVector(up, S.fin * 0.2);
  wa.copy(pos).addScaledVector(right, -L).addScaledVector(up, S.wy).addScaledVector(fwd, S.wz); wb.copy(pos).addScaledVector(right, R).addScaledVector(up, S.wy).addScaledVector(fwd, S.wz);
  ta.copy(pos).addScaledVector(up, S.fin).addScaledVector(fwd, -S.back * 0.9); tb.copy(pos).addScaledVector(up, -S.low).addScaledVector(fwd, S.nose * 0.14);
  for (const e of beams) {
    if (e.state !== 'ok' || e.mid.distanceToSquared(pos) > (e.len / 2 + 9) ** 2) continue;
    const hit = (side) => { const point = V().lerpVectors(e.a, e.b, segDist.t), normal = pos.clone().sub(point); if (normal.dot(pl.vel) > 0 || normal.lengthSq() < 0.01) normal.copy(pl.vel).negate(); return { point, normal: normal.normalize(), name: 'arch', beam: e, side }; };
    if (segDist(fa, fb, e.a, e.b) < e.rad + S.body || segDist(ta, tb, e.a, e.b) < e.rad + S.body * 0.4) return hit(0);
    if (segDist(wa, wb, e.a, e.b) < e.rad + 0.22) { const x = segDist.s * (L + R) - L; if (Math.abs(x) < S.inner) return hit(0); tip ??= hit(Math.sign(x)); }
  }
  return tip;
}

function release(e, wait, from, push) {
  if (e.state !== 'ok') return; e.state = 'wait'; e.wait = wait; e.wet = false; e.t = 0;
  e.v.copy(e.p).sub(from).normalize().multiplyScalar(push * (0.4 + Math.random())).add(t1.set(rnd(1.2), 0, rnd(1.2))); e.ax.set(rnd(), rnd() * 0.3, rnd()).normalize(); e.w = rnd(e.kind === 'rib' ? 0.7 : 1.5) + (push > 3 ? rnd(1.5) : 0);
}
function settle(from) { drop(from); hang(from); }
function drop(from) {                 // що втратило зв'язок з опорами — падає
  const held = new Set(beams.filter((e) => e.base && e.state === 'ok')), q = [...held];
  while (q.length) for (const f of q.pop().links) if (f.kind !== 'rod' && f.state === 'ok' && !held.has(f)) { held.add(f); q.push(f); }
  for (const e of beams) if (e.state === 'ok' && !(e.kind === 'rod' ? e.links.some((f) => held.has(f)) && !inCut(t1.copy(e.a.y < e.b.y ? e.a : e.b).setY(e.a.y < e.b.y ? e.a.y - 1 : e.b.y - 1)) : held.has(e))) release(e, 0.25 + e.p.distanceTo(from) / 30 + Math.random() * 0.4, from, 0.5);
}
export function breakLight(p) { for (const e of beams) if (e.state === 'ok' && e.kind !== 'rib' && segDist(p, p, e.a, e.b) < 1.4) release(e, 0, p, 3); settle(p); }
// Ігровий рівень сили: від кількох погнутих балок до падіння всієї арки
function smash(p, arch, power) {
  const n = hits[arch] = (hits[arch] || 0) + (power > 1 ? power : 0), R = [0, 0, 5, 6.5, 8][power], Q = [0, 6, 13.6, 16, 19][power];
  for (const e of beams) { if (e.state !== 'ok') continue; const d = segDist(p, p, e.a, e.b); if (d < (e.kind === 'rib' ? R : Q)) release(e, d * 0.02, p, 7); }
  if (n >= 4) for (const e of beams) if (e.arch === arch) release(e, 0.5 + e.p.distanceTo(p) / 26 + Math.random() * 0.35, p, 0.6);
  if (n >= 4) { const s = spans[arch]; if (s) { sag(s, p, 0, s.n - 1, 0.9); } }
  settle(p); return n >= 4;
}

// ---------- Прогони ----------
const cuts = [];                       // {objs, bodies}
const con = () => new THREE.MeshLambertMaterial({ color: '#aaa69c', side: THREE.DoubleSide });
let mat = null;
const mats = () => mat ??= { con: con(), raw: new THREE.MeshLambertMaterial({ color: '#77736b', side: THREE.DoubleSide }), steel: new THREE.MeshPhongMaterial({ color: '#39424c', side: THREE.DoubleSide }), bar: new THREE.MeshLambertMaterial({ color: '#4a2f22' }), road: new THREE.MeshLambertMaterial({ ...baseMaterial('road'), side: THREE.DoubleSide }), rail: new THREE.MeshLambertMaterial({ ...baseMaterial('rail'), side: THREE.DoubleSide }) };
const jag = (x, k) => Math.sin(x * 1.7 + k * 2.3) * 0.7 + Math.sin(x * 4.1 + k * 5.1) * 0.45 + Math.sin(x * 9.7 + k) * 0.22;
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; };
const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// Плита прогону з рваними краями: X — поперек, Y — вгору від проїзду, Z — уздовж
function slab(kind, x0, x1, z0, z1, k0, k1, bars = 9) {
  const m = mats(), W = DECK[kind].w, g = new THREE.Group(), s = new THREE.Shape(), N = Math.max(8, Math.round((x1 - x0) * 1.6)), zc = (z0 + z1) / 2, xc = (x0 + x1) / 2;
  for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * i / N; s[i ? 'lineTo' : 'moveTo'](x - xc, -(z0 + jag(x, k0) - zc)); }
  for (let i = N; i >= 0; i--) { const x = x0 + (x1 - x0) * i / N; s.lineTo(x - xc, -(z1 + jag(x, k1) - zc)); } s.closePath();
  const body = new THREE.ExtrudeGeometry(s, { depth: 1.05, bevelEnabled: false }).rotateX(-Math.PI / 2); body.translate(0, -1.08, 0); g.add(mesh(body, m.con));
  const top = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), P = top.attributes.position, U = top.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, (P.getX(i) + xc) / W + 0.5, (P.getZ(i) + zc) / 20); g.add(mesh(top, m[kind], 0, 0.02, 0));
  const L = z1 - z0 - 0.6;
  for (const c of [-W / 4, W / 4]) if (c > x0 && c < x1) { g.add(mesh(bx(W * 0.05, 2.3, L), m.steel, c - xc - W * 0.13, -2.2, 0), mesh(bx(W * 0.05, 2.3, L), m.steel, c - xc + W * 0.13, -2.2, 0), mesh(bx(W * 0.36, 0.14, L), m.steel, c - xc, -3.35, 0)); }
  for (const c of kind === 'road' ? [-W / 2, 0, W / 2] : [-W / 2, W / 2]) if (c >= x0 && c <= x1) g.add(mesh(bx(0.42, 0.95, L), m.con, c - xc - Math.sign(c) * 0.25, 0.45, 0));
  if (kind === 'rail') for (const c of [-3.4, -1.9, 1.9, 3.4]) if (c > x0 && c < x1) g.add(mesh(bx(0.12, 0.2, L + 1.4), m.steel, c - xc, 0.22, 0));
  for (const [z, k, e] of [[z0, k0, -1], [z1, k1, 1]]) for (let i = 0; i < bars; i++) { const x = x0 + (x1 - x0) * (i + 0.5) / bars; g.add(rebar(x - xc, z + jag(x, k) - zc, e)); }
  return { g, zc, xc, r: 1.1 };
}
function rebar(x, z, dir) { const l = 0.8 + Math.random() * 1.6, o = mesh(new THREE.CylinderGeometry(0.045, 0.045, l, 5), mats().bar, x, -0.4 - Math.random() * 0.4, z + dir * l * 0.42); o.rotation.x = Math.PI / 2 + dir * (0.1 + Math.random() * 0.7); o.rotation.z = rnd(0.3); return o; }
function torn(kind, dir, k) {          // зламаний торець, що лишився на місці
  const m = mats(), W = DECK[kind].w, g = new THREE.Group();
  for (let i = 0; i < 16; i++) { const x = -W / 2 + W * (i + 0.5) / 16, s = 0.7 + Math.random() * 0.8; const o = mesh(bx(W / 16 * 1.25, 1.05 * (0.6 + Math.random() * 0.45), s * 2), i % 3 ? m.raw : m.con, x, -0.6 - Math.random() * 0.12, dir * jag(x, k) * 0.5); o.rotation.set(rnd(0.15), rnd(0.3), rnd(0.1)); g.add(o); }
  for (let i = 0; i < 26; i++) g.add(rebar(-W / 2 + W * Math.random(), 0.3 * -dir, -dir));
  for (const c of [-W / 4, W / 4]) for (const e of [-1, 1]) { const o = mesh(bx(W * 0.05, 2.3, 2.6), m.steel, c + e * W * 0.13, -2.2, -dir * 0.3); o.rotation.set(rnd(0.12), rnd(0.25), 0); g.add(o); }
  return g;
}
function body(set, g, r, wait, spin) { scene.add(g); set.objs.push(g); set.bodies.push({ g, r, wait, v: V(rnd(0.8), 0, rnd(0.8)), ax: spin.clone().normalize(), w: spin.length(), t: 0, wet: false, rest: false }); }

function collapse(kind, c, d, y, hl, pier, py, bare) {
  const half = DECK[kind].w / 2, yaw = Math.atan2(d.x, d.z), set = { objs: [], bodies: [], n: pier ? 2 : 1 }, n = V(d.z, 0, -d.x);
  addCut({ x: c.x, z: c.z, dx: d.x, dz: d.z, hl, hw: half + 1.7, y0: y - 5.4, y1: y + 13 });
  if (bare) for (const q of cuts) for (const o of q.objs) if (o.torn && o.position.distanceTo(V(c.x, y, c.z)) < hl + 4) o.visible = false;   // між двома провалами торців не лишається
  const at = (x, yy, z) => V(c.x + n.x * x + d.x * z, y + yy, c.z + n.z * x + d.z * z);
  if (!bare) for (const e of [-1, 1]) { const t = torn(kind, e, e); t.torn = true; t.position.copy(at(0, 0, e * (hl + 0.2))); t.rotation.y = yaw; scene.add(t); set.objs.push(t); }
  // Ділянка ламається на п'ять плит: дві довгі по краях і розколота середина
  const q = hl * 0.36, list = [[-half, half, -hl, -q, -1, 7, 0.55, V(0.5, 0, rnd(0.1))], [-half, half, q, hl, 8, 1, 0.75, V(-0.5, 0, rnd(0.1))], [-half, 0, -q, q, 7, 8, 0.05, V(rnd(0.3), 0, 0.7)], [0, half, -q, q, 7, 8, 0.2, V(rnd(0.3), 0, -0.6)]];
  for (const [x0, x1, z0, z1, k0, k1, wait, spin] of list) { const s = slab(kind, x0, x1, z0, z1, k0, k1); s.g.position.copy(at(s.xc, 0, s.zc)); s.g.rotation.y = yaw; body(set, s.g, s.r, wait, spin.applyAxisAngle(UP, yaw)); }
  if (pier) {                          // опора: лишається рваний пеньок, решта падає
    const y0 = Math.max(py - 1, 2.6), top = pier.y; addCut({ x: pier.x, z: pier.z, dx: d.x, dz: d.z, hl: 5, hw: half + 1.7, y0, y1: y - 1 });
    for (const [ci, [cx, cz, r, , cy1]] of pier.cols.entries()) {
      if (pier.gone.has(ci)) continue;
      const st = mesh(new THREE.CylinderGeometry(r * 0.96, r, 1.6, 12), mats().raw, cx, y0 - 0.55, cz); scene.add(st); set.objs.push(st);
      for (let i = 0; i < 9; i++) { const b = rebar(0, 0, 1); b.position.set(cx + rnd(r * 0.8), y0 + 0.6, cz + rnd(r * 0.8)); b.rotation.set(rnd(0.5), 0, rnd(0.5)); scene.add(b); set.objs.push(b); }
      const H = cy1 - y0; if (H > 1.5) for (let i = 0; i < (H > 9 ? 2 : 1); i++) { const h = H / (H > 9 ? 2 : 1), p = mesh(new THREE.CylinderGeometry(r, r, h * 0.96, 12), mats().con, cx, y0 + h * (i + 0.5), cz); body(set, p, r, 0.1 + i * 0.12, V(rnd(1), 0, rnd(1))); }
    }
    const cap = mesh(bx(half * 1.5, 1.5, 3.2), mats().con, pier.x, top - 0.8, pier.z); cap.rotation.y = yaw; body(set, cap, 0.8, 0.25, V(rnd(0.6), 0, rnd(0.6)));
  }
  keep(set);
}
function keep(set) { cuts.push(set); while (cuts.reduce((a, q) => a + q.n, 0) > CN - CR) cuts.shift().objs.forEach((o) => scene.remove(o)); }

// Одна колона опори: рваний пеньок, два падаючі шматки й бетонна крихта. Полотно ще тримається на решті
function column(pr, i, d, y, py) {
  const [cx, cz, r, , cy1] = pr.cols[i], y0 = clamp(py - 1.8, 2.6, Math.max(2.6, cy1 - 5)), set = { objs: [], bodies: [], n: 1 }; pr.gone.add(i);
  addCut({ x: cx, z: cz, dx: d.x, dz: d.z, hl: r + 0.7, hw: r + 0.7, y0, y1: cy1 - 0.4 });
  for (const [yy, up] of [[y0 - 0.45, 1], [cy1 - 0.7, -1]]) { const st = mesh(new THREE.CylinderGeometry(r * (up > 0 ? 0.7 : 1), r * (up > 0 ? 1 : 0.6), 1.5, 9), mats().raw, cx, yy, cz); st.rotation.y = rnd(3); scene.add(st); set.objs.push(st);
    for (let q = 0; q < 10; q++) { const b = rebar(0, 0, 1); b.position.set(cx + rnd(r * 0.75), yy + up * 1.2, cz + rnd(r * 0.75)); b.rotation.set(rnd(0.6), 0, rnd(0.6)); scene.add(b); set.objs.push(b); } }
  const H = cy1 - y0 - 1, N = H > 8 ? 3 : 2; for (let q = 0; q < N; q++) body(set, mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, H / N * 0.93, 12), mats().con, cx, y0 + 0.6 + H / N * (q + 0.5), cz), r * 0.9, 0.05 + q * 0.14, V(rnd(1.3), rnd(0.3), rnd(1.3)));
  for (let q = 0; q < 9; q++) { const z = 0.4 + Math.random() * 0.8, b = mesh(bx(z, z * 0.8, z), q % 2 ? mats().raw : mats().con, cx + rnd(r), y0 + Math.random() * H, cz + rnd(r)); body(set, b, z * 0.4, 0, V(rnd(4), rnd(4), rnd(4))); set.bodies.at(-1).v.set(rnd(8), Math.random() * 4, rnd(8)); }
  keep(set);
}

// ---------- Прогін, підвішений до арки ----------
// Прогін поділено на ділянки. Ділянка тримається, доки ціла хоч третина її вант; без них падає, а коли валиться арка, полотно сиплеться хвилею від місця удару
const spans = [];
function makeSpans(n) {
  for (let a = 0; a < n; a++) {
    const rods = beams.filter((e) => e.arch === a && e.kind === 'rod'); if (!rods.length) { spans.push(null); continue; }
    const low = rods.map((e) => (e.a.y < e.b.y ? e.a : e.b)), mid = low.reduce((q, p) => q.add(p), V()).divideScalar(low.length), k = deckAt(mid.x, mid.z, 6); if (!k) { spans.push(null); continue; }
    const along = (p) => (p.x - k.c.x) * k.d.x + (p.z - k.c.z) * k.d.z; let z0 = 1e9, z1 = -1e9;
    for (const e of beams) if (e.arch === a && e.base) for (const p of [e.a, e.b]) { const u = along(p); z0 = Math.min(z0, u); z1 = Math.max(z1, u); }
    z0 += 5; z1 -= 5; const N = Math.round((z1 - z0) / 15), sp = { kind: k.kind, c: k.c, d: k.d, z0, step: (z1 - z0) / N, n: N, i: a, lo: -1, hi: -1, tl: -1, th: -1, wait: 0, ends: null, set: { objs: [], bodies: [] }, rods: Array.from({ length: N }, () => []) };
    rods.forEach((e, i) => { sp.rods[clamp(Math.floor((along(low[i]) - z0) / sp.step), 0, N - 1)].push(e); }); spans.push(sp);
  }
}
const part = (s, p) => clamp(Math.floor(((p.x - s.c.x) * s.d.x + (p.z - s.c.z) * s.d.z - s.z0) / s.step), 0, s.n - 1);
const spot = (s, u) => { const p = V(s.c.x + s.d.x * u, 0, s.c.z + s.d.z * u), k = deckAt(p.x, p.z, 4); p.y = k ? k.y : 39; return p; };
function sag(s, p, a, b, wait) {        // розширити зону падіння до ділянок a…b
  if (s.tl < 0) { s.from = clamp(part(s, p), a, b); s.tl = a; s.th = b; s.wait = wait; } else { s.tl = Math.min(s.tl, a); s.th = Math.max(s.th, b); }
}
function hang(p) {
  for (const s of spans) if (s) { let a = -1, b = -1; s.rods.forEach((r, i) => { if (r.length && r.filter((e) => e.state === 'ok').length < r.length / 3) { if (a < 0) a = i; b = i; } }); if (a >= 0 && (s.tl < 0 || a < s.tl || b > s.th)) sag(s, p, a, b, 0.5); }
}
function crumble(s, dt) {
  if (s.tl < 0 || (s.lo === s.tl && s.hi === s.th) || (s.wait -= dt) > 0) return; s.wait = 0.2 + Math.random() * 0.12;
  if (s.lo < 0) { s.lo = s.hi = s.from; shed(s, s.from, 0); } else { if (s.lo > s.tl) shed(s, --s.lo, 1); if (s.hi < s.th) shed(s, ++s.hi, -1); }
  const u0 = s.z0 + s.lo * s.step, u1 = s.z0 + (s.hi + 1) * s.step, m = spot(s, (u0 + u1) / 2), half = DECK[s.kind].w / 2, yaw = Math.atan2(s.d.x, s.d.z);
  setCut(s.i, { x: m.x, z: m.z, dx: s.d.x, dz: s.d.z, hl: (u1 - u0) / 2, hw: half + 1.7, y0: m.y - 5.4, y1: m.y + 13 });
  if (!s.ends) { s.ends = [-1, 1].map((e) => { const t = torn(s.kind, e, e); t.rotation.y = yaw; scene.add(t); s.set.objs.push(t); return t; }); onSound('deck'); }
  s.ends[0].position.copy(spot(s, u0 - 0.2)); s.ends[1].position.copy(spot(s, u1 + 0.2));
  for (const q of cuts) for (const o of q.objs) if (o.torn) { const u = (o.position.x - s.c.x) * s.d.x + (o.position.z - s.c.z) * s.d.z, l = Math.abs((o.position.x - s.c.x) * s.d.z - (o.position.z - s.c.z) * s.d.x); if (u > u0 - 2 && u < u1 + 2 && l < half) o.visible = false; }
  drop(m);
}
// Одна ділянка: провисає з боку обриву й падає; частина ділянок колеться навпіл
function shed(s, i, side) {
  const p = spot(s, s.z0 + (i + 0.5) * s.step), half = DECK[s.kind].w / 2, yaw = Math.atan2(s.d.x, s.d.z), h = s.step / 2; if (inCut(t3.set(p.x, p.y - 0.5, p.z))) return;
  for (const [x0, x1] of i % 3 === 1 ? [[-half, 0], [0, half]] : [[-half, half]]) {
    const q = slab(s.kind, x0, x1, -h, h, i, i + 1, 3); q.g.position.set(p.x + s.d.z * q.xc, p.y, p.z - s.d.x * q.xc); q.g.rotation.y = yaw;
    body(s.set, q.g, q.r, Math.random() * 0.12, V(side * (0.22 + Math.random() * 0.25) + rnd(0.05), 0, x0 && x1 ? rnd(0.12) : -Math.sign(x0 + x1) * 0.4).applyAxisAngle(UP, yaw));
  }
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Велика опора, на якій стоїть кінець арки: удар по ній знизу передається арці. Так арку можуть дістати й морські дрони
function footing(p) {
  let best = null, bd = 30;                // обидві арки стоять на спільній опорі: удар дістається тій, що ще тримається
  for (const e of beams) if (e.base && e.kind === 'rib' && hits[e.arch] < 4) { const at = e.a.y < e.b.y ? e.a : e.b, d = Math.hypot(at.x - p.x, at.z - p.z); if (d < bd) { bd = d; best = { at, arch: e.arch }; } }
  return best;
}
// Стан арок для завдання: частка руйнування 0…1, вид полотна і центр
export const archState = () => spans.map((s, a) => { if (!s) return null; let n = 0, k = 0; for (const e of beams) if (e.arch === a) { n++; if (e.state !== 'ok') k++; } return { kind: s.kind, at: V(s.c.x, 62, s.c.z), done: Math.min(1, Math.max(hits[a] / 4, k / n / 0.6)) }; }).filter(Boolean);

// Наслідки вибуху біля мосту. power 1–4. Повертає 'arch' | 'full' | 'deck' | 'pier' | 'col' | null (лише вибоїна)
export function impact(hit, power = 2) {
  const p = hit.point; let res = null;
  if (hit.beam) { res = smash(p, hit.beam.arch, power) ? 'full' : 'arch'; onSound(res); return res; }
  if (!/^(bridge|piers|rails)/.test(hit.name)) return null;
  const foot = power > 1 && p.y < 34 && footing(p); if (foot) { res = smash(foot.at, foot.arch, power) ? 'full' : 'arch'; onSound(res); return res; }
  const k = deckAt(p.x, p.z, 6); if (!k) return null;
  if (hit.name.startsWith('piers')) {
    const near = piers.map((q) => [Math.hypot(q.x - p.x, q.z - p.z), q]).filter((q) => q[0] < 95).sort((a, b) => a[0] - b[0]); if (!near.length || near[0][0] > 13) return null;
    const pr = near[0][1], e = deckAt(pr.x, pr.z, 4) || k, all = (q, f, y) => { collapse(f.kind, V(q.x, 0, q.z).copy(f.c), f.d, f.y, 15, q, y); q.cols.forEach((_, i) => q.gone.add(i)); };
    const left = pr.cols.map((c, i) => [Math.hypot(c[0] - p.x, c[1] - p.z), i]).filter(([, i]) => !pr.gone.has(i)).sort((a, b) => a[0] - b[0]); if (!left.length) return null;
    pr.pts += power; if (pr.pts < 2) return null;                 // слабкий удар лише вищерблює бетон
    if (power >= 3 || left.length < 2) {
      all(pr, e, p.y); res = 'pier';
      if (power >= 4) for (const [d, q] of near.slice(1)) { const f = deckAt(q.x, q.z, 4); if (d < 80 && f?.kind === e.kind && q.gone.size < q.cols.length) { all(q, f, 6); break; } }   // найсильніший удар забирає й сусідню опору
      for (const [d, q] of near.slice(1)) if (d < 80 && d > 34 && q.gone.size >= q.cols.length) {      // прогін між двома зниклими опорами не висить у повітрі
        const m = deckAt((pr.x + q.x) / 2, (pr.z + q.z) / 2, 4); if (m?.kind === e.kind && !inCut(V(m.c.x, m.y - 0.5, m.c.z))) collapse(m.kind, m.c, m.d, m.y, d / 2 - 11.4, null, 0, true);
      }
    } else { pr.pts -= 2; column(pr, left[0][1], e.d, e.y, p.y); res = 'col'; }
  } else { if (power < 2) return null; collapse(k.kind, k.c, k.d, k.y, [0, 0, 11.5, 16, 22][power]); res = 'deck';
    const sp = spans.find((q) => { if (!q || q.kind !== k.kind) return false; const u = (p.x - q.c.x) * q.d.x + (p.z - q.c.z) * q.d.z - q.z0, v = (p.x - q.c.x) * q.d.z - (p.z - q.c.z) * q.d.x; return u > 0 && u < q.n * q.step && Math.abs(v) < 14; });
    if (sp && hits[sp.i] < 4 && smash(p, sp.i, power)) res = 'full'; }   // удар у підвішений прогін дістається й арці
  settle(p); onSound(res); return res;
}

export function resetBridge() {
  for (const s of spans) if (s) { s.set.objs.forEach((o) => scene.remove(o)); s.set = { objs: [], bodies: [] }; s.lo = s.hi = s.tl = s.th = -1; s.ends = null; }
  cuts.splice(0).forEach((s) => s.objs.forEach((o) => scene.remove(o))); clearCuts(); hits.fill(0); for (const q of piers) { q.pts = 0; q.gone.clear(); }
  for (const e of beams) if (e.state !== 'ok') { e.state = 'ok'; e.p.copy(e.mid); e.q.copy(e.home); place(e); }
}

function splash(p, size) { for (let i = 0; i < 6 + size * 5; i++) puffs.add(V(p.x + rnd(size), 0.3, p.z + rnd(size)), V(rnd(2 + size), 4 + Math.random() * (4 + size * 2.4), rnd(2 + size)), 1.3 + Math.random(), 0.8 + size * 0.35, '#e9f3f5', { g: 9, grow: 1.8, a: 0.55 }); }
// Рух одного тіла; повертає true, коли його більше не треба рахувати
function fall(b, p, q, r, size, dt) {
  b.t += dt; b.v.y -= 9.8 * dt; p.addScaledVector(b.v, dt); q.premultiply(dq.setFromAxisAngle(b.ax, b.w * dt));
  if (!((b.k = (b.k || 0) + 1) % 6) || b.h === undefined) b.h = floorAt(p);
  if (b.h < -0.3 && p.y < 0.3) { if (!b.wet) { b.wet = true; splash(p, size); } const f = Math.exp(-dt * 1.9); b.v.multiplyScalar(f); b.w *= f; b.v.y += 6.6 * dt; }
  if (p.y < b.h + r) { p.y = b.h + r; if (Math.abs(b.v.y) > 6) for (let i = 0; i < 3 + size; i++) puffs.add(p.clone().add(t1.set(rnd(size), 0, rnd(size))), V(rnd(4), 1.5, rnd(4)), 2, 2 + size * 0.3, '#a9a397', { g: 0, grow: 2.6, a: 0.35 }); b.v.y *= -0.15; const f = Math.exp(-dt * 5); b.v.x *= f; b.v.z *= f; b.w *= Math.exp(-dt * 6); if (Math.abs(b.v.y) < 0.8 && Math.abs(b.w) < 0.06) return true; }
  return p.y < -9 || b.t > 40;
}
export function updateBridge(dt) {
  if (dt <= 0) return;
  for (const e of beams) {
    if (e.state === 'wait') { if ((e.wait -= dt) <= 0) { e.state = 'fall'; e.h = undefined; } else continue; }
    if (e.state !== 'fall') continue;
    if (fall(e, e.p, e.q, e.rad, e.kind === 'rib' ? 3 : 0.8, dt)) e.state = e.p.y < -8 ? 'gone' : 'rest'; place(e);
  }
  for (const s of spans) if (s) crumble(s, dt);
  for (const s of [...cuts, ...spans.map((q) => q?.set)]) for (const b of s?.bodies || []) {
    if (b.rest) continue; if (b.wait > 0) { b.wait -= dt; continue; }
    if (fall(b, b.g.position, b.g.quaternion, b.r, 5, dt)) { b.rest = true; if (b.g.position.y < -8) b.g.visible = false; }
    else if (b.t < 1.6 && Math.random() < dt * 14) puffs.add(b.g.position.clone().add(t1.set(rnd(5), 1, rnd(5))), V(rnd(1), 0.5, rnd(1)), 2.6, 2.6, '#b5b1a8', { g: 0, grow: 2.6, a: 0.36 });
  }
}
export const bridgeInfo = () => ({ ok: beams.filter((e) => e.state === 'ok').length, falling: beams.filter((e) => e.state === 'fall' || e.state === 'wait').length, total: beams.length, cuts: cuts.length, spans: spans.map((s) => s && (s.lo < 0 ? 0 : s.hi - s.lo + 1) + '/' + s.n), hits: [...hits] });
