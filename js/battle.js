// «Варта»: морський бій. Хвилі ворожих катерів, дронів і корвет; кулемет гравця сам наводиться на ціль попереду.
import * as THREE from 'three';
import { scene } from './world.js';
import { kit, hull, mat } from './models.js';
import { ships, strike, clean } from './ships.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a = 1) => (Math.random() - 0.5) * 2 * a, clamp = THREE.MathUtils.clamp, UP = V(0, 1, 0), Z = V(0, 0, -1), t1 = V(), t2 = V();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const FIELD = { x: -500, z: -3500, r: 1250 };          // відкрита вода між мостом і Тузлою
export const DRONES = 5, BELT = 70;
// hp — у рівнях сили апарата, gun — скільки шкоди робить одна черга влучань кулеметом
const KIND = {
  boat: { name: 'Патрульний катер', len: 19, beam: 5, top: 6, hp: 2, gun: 0.14, v: 14, turn: 0.55, keep: 210, burst: 5, rest: 2.1, hurt: 5 },
  drone: { name: 'Ворожий дрон', len: 8, beam: 2.4, top: 1.8, hp: 1, gun: 0.25, v: 25, turn: 0.85, keep: 0, ram: 40 },
  corvette: { name: 'Корвет', len: 68, beam: 10, top: 17, hp: 7, gun: 0.025, v: 7, turn: 0.13, keep: 330, burst: 9, rest: 1.7, hurt: 6 },
};
const WAVES = [['boat', 'boat', 'boat'], ['drone', 'drone', 'drone', 'boat', 'boat'], ['corvette', 'boat', 'drone', 'drone']];

function shell(k, L, B, D, F, m) {
  const st = [[-0.5, 0.6 * F, 0.01, 0.65 * F, 0.02, 0.95 * F, 0.015, 1.3 * F], [-0.36, -0.3 * D, 0.28, 0.1 * F, 0.46, 0.85 * F, 0.45, 1.22 * F], [-0.18, -D, 0.72, 0, 0.84, 0.72 * F, 0.85, 1.1 * F], [0.05, -D, 0.92, 0, 1, 0.65 * F, 1, F], [0.5, -D, 0.88, 0, 0.96, 0.62 * F, 0.95, F]];
  hull(st.map(([z, a, w1, b, w2, c, w3, d]) => [z * L, a, w1 * B / 2, b, w2 * B / 2, c, w3 * B / 2, d]), m.low, m.side, m.deck, k);
}
let look = null;
const mats = () => look ??= { low: mat('#6e2620'), side: mat('#737d84', { shininess: 40 }), deck: mat('#565f64', { shininess: 20 }), up: mat('#8b959b', { shininess: 40 }), glass: mat('#0d1318', { shininess: 200, specular: '#9cf' }), dark: mat('#23292d'), red: mat('#c22a20') };
function gun(k, m, s, y, z) { k.add(new THREE.SphereGeometry(0.55 * s, 16, 10, 0, 6.3, 0, 1.6), m.up, 0, y, z); k.tube([0, y + 0.25 * s, z - 0.4 * s], [0, y + 0.45 * s, z - 2.2 * s], 0.08 * s, m.dark); }
function build(kind) {
  const k = kit(), m = mats(), S = KIND[kind], L = S.len;
  if (kind === 'drone') { shell(k, L, S.beam, 0.4, 0.8, { ...m, side: m.dark, deck: m.dark }); k.box(1.1, 0.35, 2.4, m.dark, 0, 1, 0.8); k.box(0.12, 0.05, 5, m.red, 0, 0.98, -0.6); k.tube([0, 1.1, 1.8], [0, 2.4, 2], 0.03, m.dark); }
  else if (kind === 'boat') {
    shell(k, L, S.beam, 0.9, 1.7, m); k.box(3.1, 1.9, 5.4, m.up, 0, 2.6, 1.2); k.box(2.7, 1.3, 3, m.up, 0, 4.1, 1); k.box(2.76, 0.6, 2.4, m.glass, 0, 4.25, 0.72); k.box(3.14, 0.5, 2.6, m.glass, 0, 2.95, 0.2);
    k.tube([0, 4.7, 1.9], [0, 7.4, 2.2], 0.07, m.dark); k.box(1.9, 0.18, 0.3, m.dark, 0, 5.7, 1.8); k.box(0.05, 0.6, 1, m.red, 0, 6.8, 2.7); gun(k, m, 1, 1.85, -4.4); for (const s of [-1, 1]) { k.box(0.06, 0.5, L * 0.7, m.dark, s * 2.32, 2, 1.6); k.box(0.5, 0.5, 1.2, m.dark, s * 1.1, 1.9, 6.6); }
  } else {
    shell(k, L, S.beam, 2.4, 4.4, m); k.box(7.6, 4, 24, m.up, 0, 6.2, 4); k.box(7, 3, 9, m.up, 0, 9.6, -3); k.box(7.1, 1, 6, m.glass, 0, 10.2, -4.6); k.box(4.4, 3, 6, m.up, 0, 9.4, 8); k.tube([0, 11, 0], [0, 17, 0.6], 0.5, m.up, 'body', 0.2); k.box(4.4, 0.3, 0.7, m.dark, 0, 14.6, 0.3); k.add(new THREE.SphereGeometry(1.2, 18, 12), m.up, 0, 12.4, -2); k.box(0.1, 1.4, 2.4, m.red, 0, 16, 2);
    gun(k, m, 2.6, 4.9, -17); gun(k, m, 1.6, 8.2, 14); k.box(5, 0.4, 10, m.dark, 0, 4.5, 25); for (const s of [-1, 1]) for (const z of [-9, 11]) k.box(1.1, 1.1, 4.6, m.dark, s * 3, 5, z);
  }
  const g = new THREE.Group(); g.add(...k.g.children); return g;
}

export class Battle {
  constructor(puffs) {
    this.puffs = puffs; this.foes = []; this.shots = []; this.on = false; this.rad = 1.7;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.16, 7).translate(0, 0, 3.5), new THREE.MeshBasicMaterial({ fog: false }), 220); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 6; scene.add(this.mesh);
    this.cols = [new THREE.Color('#ffe08a'), new THREE.Color('#ff5a3a')]; for (let i = 0; i < 220; i++) this.mesh.setColorAt(i, this.cols[0]);
  }
  start() { this.stop(); this.on = true; this.rad = 1.7; this.wave = -1; this.gap = 2.2; this.drones = DRONES; this.sunk = 0; this.arm(); }
  arm() { this.hull = 100; this.belt = BELT; this.load = 0; this.cool = 0; }
  stop() { this.on = false; for (const s of this.foes) { scene.remove(s.group); const i = ships.indexOf(s); if (i >= 0) ships.splice(i, 1); } this.foes = []; this.shots = []; this.mesh.count = 0; }
  left() { return this.foes.filter((s) => s.state === 'ok').length; }
  total() { return WAVES.length; }
  spawn(P) {
    const base = Math.atan2(P.x - FIELD.x, P.z - FIELD.z) + Math.PI, list = WAVES[this.wave];
    list.forEach((id, i) => {
      const S = KIND[id], a = base + (i - (list.length - 1) / 2) * 0.36, r = FIELD.r * (id === 'drone' ? 0.98 : 0.8), o = V(FIELD.x + Math.sin(a) * r, 0, FIELD.z + Math.cos(a) * r), group = build(id), h = Math.atan2(P.x - o.x, -(P.z - o.z));
      const s = { foe: true, id, S, group, mesh: { userData: {} }, o, axis: V(), side: V(), head: new THREE.Quaternion(), len: S.len, top: S.top, barge: false, hp: S.hp, h, v: S.v * 0.6, w: 0, dir: i % 2 ? 1 : -1, wait: 2.5 + Math.random() * 2, left: 0 };
      clean(s); scene.add(group); this.turn(s); group.position.copy(o); group.quaternion.copy(s.head); this.foes.push(s); ships.push(s);
    });
  }
  turn(s) { s.head.setFromAxisAngle(UP, -s.h); s.axis.set(Math.sin(s.h), 0, -Math.cos(s.h)); s.side.set(-s.axis.z, 0, s.axis.x); }
  // Точка всередині корпусу судна (із запасом)
  inside(p, m = 0) {
    for (const s of this.foes) { if (s.state !== 'ok' || p.y > s.top + m) continue; t1.subVectors(p, s.o); const u = t1.dot(s.axis), v = Math.abs(t1.dot(s.side)), e = s.len / 2; if (Math.abs(u) > e + m) continue; if (v < s.S.beam / 2 * (u > e * 0.4 ? Math.max(0.12, (e - u) / (e * 0.6)) : 1) + m) return s; }
    return null;
  }
  // Таран: ніс дрона торкнувся борту
  ram(pl) { const p = t2.copy(pl.pos).addScaledVector(pl.fwd, pl.spec.nose * 0.8).setY(0.8), s = this.inside(p, 0.5) || this.inside(p.copy(pl.pos).setY(0.8), 0.8); return s && { point: p.clone(), normal: pl.vel.clone().negate().normalize(), name: 'ships_hull', ship: s }; }
  // Ціль у секторі перед дроном
  aim(pl) {
    let b = null, bd = 1e9; for (const s of this.foes) { if (s.state !== 'ok') continue; const dx = s.o.x - pl.pos.x, dz = s.o.z - pl.pos.z, d = Math.hypot(dx, dz), a = Math.abs(wrap(Math.atan2(dx, -dz) - pl.heading())); if (d > 620 || a > 0.95) continue; const k = d * (1 + a) * (s.id === 'corvette' ? 1.5 : 1); if (k < bd) { bd = k; b = s; } }
    return b;
  }
  shot(p, dir, v, foe, hurt) { if (this.shots.length > 215) this.shots.shift(); this.shots.push({ p, d: dir, v, foe, hurt, t: 0 }); this.puffs.add(p.clone(), dir.clone().multiplyScalar(6), 0.09, 1.3, '#ffd98a', { grow: 0.5, a: 0.9 }); }
  sink(s, p, on) { if (strike(s, p, s.hp, null) === 'sink') { this.sunk++; on.kill(s, p); } }
  update(dt, pl, fire, alive, on) {
    if (!this.on || dt <= 0) return;
    // Хвилі
    if (!this.left()) { if (this.wave === WAVES.length - 1) { if (!this.won) { this.won = true; on.win(); } } else if ((this.gap -= dt) <= 0) { this.wave++; this.gap = 5; this.won = false; if (this.wave) this.hull = Math.min(100, this.hull + 35); this.spawn(pl.pos); on.wave(this.wave + 1); } }
    // Кулемет гравця
    const T = this.target = alive ? this.aim(pl) : null; this.cool -= dt;
    if (this.load > 0 && (this.load -= dt) <= 0) this.belt = BELT;
    if (fire && alive && this.belt > 0 && this.load <= 0 && this.cool <= 0) {
      this.cool = 0.1; if (--this.belt <= 0) this.load = 2.6; const p = pl.pos.clone().addScaledVector(pl.fwd, 0.6).setY(1.9), to = V();
      if (T) { const d = T.o.distanceTo(p); to.copy(T.o).addScaledVector(T.axis, T.v * d / 430).setY(T.top * 0.3); } else to.copy(pl.fwd).setY(0).normalize().multiplyScalar(500).add(p).setY(0.4);
      const d = to.distanceTo(p); to.add(t1.set(rnd(1 + d * 0.006), rnd(0.5 + d * 0.002), rnd(1 + d * 0.006))); this.shot(p, to.sub(p).normalize(), 430, false, 0); on.shoot(true, 0);
    }
    for (const s of this.foes) if (s.state === 'ok') this.think(s, dt, pl, alive, on);
    for (let i = this.foes.length - 1; i >= 0; i--) if (this.foes[i].state === 'sunk') { const s = this.foes[i], k = ships.indexOf(s); if (k >= 0) ships.splice(k, 1); scene.remove(s.group); this.foes.splice(i, 1); }
    this.fly(dt, pl, alive, on);
  }
  think(s, dt, pl, alive, on) {
    const S = s.S, dx = pl.pos.x - s.o.x, dz = pl.pos.z - s.o.z, d = Math.hypot(dx, dz), to = Math.atan2(dx, -dz); let want = to, v = S.v;
    if (S.keep) { const k = clamp((d - S.keep) / 260, -1, 1); want = to + s.dir * (Math.PI / 2) * (1 - Math.max(0, k)) + (k < 0 ? s.dir * -k * 0.7 : 0); }
    else if (d < 90) { want = Math.atan2(dx + pl.vel.x * d / 40, -(dz + pl.vel.z * d / 40)); v *= 1.25; }
    const cx = FIELD.x - s.o.x, cz = FIELD.z - s.o.z; if (Math.hypot(cx, cz) > FIELD.r * 1.05) { want = Math.atan2(cx, -cz); }
    for (const q of this.foes) if (q !== s && q.state === 'ok') { const ex = s.o.x - q.o.x, ez = s.o.z - q.o.z, e = Math.hypot(ex, ez), R = (s.len + q.len) * 0.7 + 14; if (e < R) want += wrap(Math.atan2(ex, -ez) - want) * (1 - e / R) * 1.2; }
    s.w += (clamp(wrap(want - s.h) * 1.4, -1, 1) * S.turn - s.w) * Math.min(1, dt * 2); s.h = wrap(s.h + s.w * dt); s.v += (v - s.v) * dt * 0.5; this.turn(s); s.o.addScaledVector(s.axis, s.v * dt);
    if (!s.dmg) { s.wantP = -Math.min(0.06, 0.9 / s.len); s.wantR = 0; } if (Math.random() < dt * (s.id === 'corvette' ? 26 : 18)) { const e = Math.random() < 0.6 ? -1 : 0.7, q = s.o.clone().addScaledVector(s.axis, s.len * 0.48 * e).addScaledVector(s.side, rnd(S.beam * 0.4)); q.y = 0.3; this.puffs.add(q, V(rnd(2), 1.6 + Math.random() * 2, rnd(2)), 1.5, 1 + S.beam * 0.12, '#e6f1f3', { g: 5, grow: 2, a: 0.5 }); }
    if (!alive) return;
    if (S.ram && d < 5.5) { const p = s.o.clone().setY(0.8); this.sink(s, p, on); on.hurt(S.ram, p, true); return; }
    if (!S.burst || d > 560) return;
    if ((s.wait -= dt) > 0) return;
    if (s.left <= 0) s.left = S.burst; s.left--; s.wait = s.left > 0 ? 0.13 : S.rest * (0.8 + Math.random() * 0.6);
    const p = s.o.clone().addScaledVector(s.axis, s.len * 0.24).setY(s.top * 0.38), f = d / 250, q = pl.pos.clone().addScaledVector(pl.vel, f * 0.94), e = 2.2 + d * 0.016; q.y = 0.7; q.x += rnd(e); q.z += rnd(e); q.y += rnd(0.7); this.shot(p, q.sub(p).normalize(), 250, true, S.hurt); on.shoot(false, d);
  }
  fly(dt, pl, alive, on) {
    const was = (this.was ??= pl.pos.clone()), at = V(); if (was.distanceTo(pl.pos) > 60) was.copy(pl.pos);
    const M = this.mesh, m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = V(0.6, 0.6, 1);
    this.shots = this.shots.filter((b) => {
      const n = Math.max(1, Math.ceil(b.v * dt / 3)); b.t += dt; if (b.t > 2.6) return false;
      for (let i = 0; i < n; i++) {
        b.p.addScaledVector(b.d, b.v * dt / n);
        if (b.foe) { at.lerpVectors(was, pl.pos, (i + 1) / n); if (alive && t1.subVectors(b.p, at).setY((b.p.y - at.y - (pl.spec.boat ? 0.6 : 0)) * 1.2).lengthSq() < this.rad * this.rad) { this.spark(b.p); on.hurt(b.hurt, b.p, false); return false; } }
        else { const s = this.inside(b.p, 0.3); if (s) { this.spark(b.p); s.dmg += s.S.gun; s.wantR = 0.1 * s.dmg / s.hp; if (s.dmg >= s.hp) this.sink(s, b.p.clone(), on); return false; } }
        if (b.p.y < 0) { b.p.y = 0.2; for (let k = 0; k < 2; k++) this.puffs.add(b.p.clone(), V(rnd(1), 3 + Math.random() * 3, rnd(1)), 0.7, 0.7, '#e9f3f5', { g: 9, grow: 1.6, a: 0.6 }); return false; }
      }
      return true;
    });
    this.shots.forEach((b, i) => { M.setMatrixAt(i, m.compose(b.p, q.setFromUnitVectors(Z, b.d), one)); M.setColorAt(i, this.cols[b.foe ? 1 : 0]); }); M.count = this.shots.length; M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true; was.copy(pl.pos);
  }
  spark(p) { for (let i = 0; i < 4; i++) this.puffs.add(p.clone(), V(rnd(6), 2 + Math.random() * 5, rnd(6)), 0.35, 0.5, '#ffc45a', { g: 9, grow: 0.3, a: 1, fade: '#ff6a1c' }); }
}
