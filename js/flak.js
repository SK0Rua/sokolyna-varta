// ППО у завданні з мостом: вигадані плавучі платформи, які стріляють чергами. Розташування, дальність і влучність підібрані лише під ігровий баланс.
import * as THREE from 'three';
import { scene, putSolid } from './world.js';
import { kit, mat } from './models.js';
import { ships, strike, clean } from './ships.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a = 1) => (Math.random() - 0.5) * 2 * a, clamp = THREE.MathUtils.clamp;
// [ключ, назва, кількість платформ, розкид: більше — менш влучно, кількість ракетних комплексів]
export const LEVELS = [['easy', 'Легко', 2, 1.4, 0], ['mid', 'Середньо', 4, 1.05, 0], ['hard', 'Важко', 7, 0.95, 2]];
// Нижче LOW метрів ціль помічають значно пізніше: так можна проскочити
export const FAR = 520, NEAR = 270, LOW = 25;
const SPOTS = [[260, -170], [280, 210], [-260, -60], [520, -160], [-250, 240], [150, -400], [-330, -330]];   // [упоперек мосту, уздовж мосту] від арки
const SAMS = [[400, 330], [-420, 110]];
// Зенітна ракета: вигадані швидкість, маневреність і час між пусками
const SAM = { far: 1350, near: 220, lock: 2.4, reload: 9, gap: 4.5, v: 340, turn: 0.8, life: 7, fuse: 6 };
const HURT = { drone: 34, rocket: 34, air: 17, sea: 11 };

export class Flak {
  constructor(battle, puffs, proto) { this.battle = battle; this.puffs = puffs; this.proto = proto; this.rockets = []; this.sams = []; this.pool = []; this.list = []; this.vel = V(); this.hull = 100; }
  build([a, b], arch, across, sam) {
    const k = kit(), hullM = mat('#5d6468', { shininess: 20 }), deck = mat('#7c8488', { shininess: 20 }), gun = mat('#4d5a44'), dark = mat('#20262a'), red = mat('#c22a20'), glow = new THREE.MeshBasicMaterial({ color: '#ff3a24' });
    k.box(13, 1.7, 13, hullM, 0, 0.5, 0); k.box(12.2, 0.2, 12.2, deck, 0, 1.42, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(1.2, 0.5, 1.2, red, x * 5.4, 1.7, z * 5.4);
    k.box(3, 2.2, 3.4, gun, -3.6, 2.6, 3.4); k.tube([-3.6, 3.7, 3.4], [-3.6, 8.4, 3.4], 0.12, dark); k.add(new THREE.SphereGeometry(0.28, 12, 8), glow, -3.6, 8.6, 3.4);
    const radar = new THREE.Group(); radar.position.set(-3.6, 6.6, 3.4); { const m = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.1, 0.18), deck); m.position.z = 0.4; radar.add(m); } k.g.add(radar);
    k.add(new THREE.CylinderGeometry(2, 2.3, 0.9, 20), dark, 0.6, 1.9, -0.6);
    const top = new THREE.Group(), arm = new THREE.Group(); top.position.set(0.6, 2.4, -0.6); arm.position.y = 1.5; top.add(arm); const part = (g, m, to, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); to.add(o); };
    if (sam) {                                          // пускова: чотири контейнери, підняті над платформою
      part(new THREE.BoxGeometry(2.2, 1.2, 2.6), gun, top, 0, 0.4, 0); arm.rotation.x = 0.62; for (const x of [-0.72, 0.72]) for (const y of [0, 1.35]) { part(new THREE.BoxGeometry(1.25, 1.2, 6.4), gun, arm, x, y, -0.8); part(new THREE.BoxGeometry(1.05, 1, 0.1), red, arm, x, y, -4.05); }
    } else part(new THREE.BoxGeometry(2.6, 1.9, 3), gun, top, 0, 0.9, 0.3); if (!sam) for (const s of [-1, 1]) { part(new THREE.BoxGeometry(0.7, 0.8, 2), gun, arm, s * 1.75, 0, 0); for (const y of [-0.17, 0.17]) part(new THREE.CylinderGeometry(0.09, 0.11, 4.4, 10).rotateX(Math.PI / 2), dark, arm, s * 1.75, y, -2.9); } k.g.add(top);
    const g = new THREE.Group(); g.add(...k.g.children); g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const o = V(arch.x + across.x * a - across.z * b, 0, arch.z + across.z * a + across.x * b); g.position.copy(o); scene.add(g);
    // Невидимий корпус для зіткнень
    const box = new THREE.Mesh(new THREE.BoxGeometry(13, 5, 13).translate(0, 2.2, 0), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })); box.name = 'ships_flak'; g.add(box); g.updateMatrixWorld(true);
    const s = { foe: true, aa: true, group: g, mesh: box, o, axis: V(0, 0, -1), side: V(1, 0, 0), head: new THREE.Quaternion(), len: 13, top: 5, barge: false, hp: 1, radar, gun: top, arm, sam }; box.userData.ship = s; putSolid(box, 20000); return s;
  }
  start([, , n, spread, m], arch, across) {
    this.stop(); this.spread = spread; while (this.pool.length < n) this.pool.push(this.build(SPOTS[this.pool.length], arch, across));
    while (this.sams.length < m) this.sams.push(this.build(SAMS[this.sams.length], arch, across, true));
    this.list = [...this.pool.slice(0, n), ...this.sams.slice(0, m)]; for (const s of this.list) { clean(s); s.y = 0; s.group.visible = true; s.mesh.userData.off = false; s.group.position.copy(s.o); s.group.quaternion.identity(); s.group.updateMatrixWorld(true); s.wait = 1 + Math.random(); s.left = 0; s.lock = 0; s.dead = false; ships.push(s); }
    this.arm();
  }
  arm() { this.hull = 100; this.vel.set(0, 0, 0); this.seen = false; for (const r of this.rockets) scene.remove(r.g); this.rockets = []; for (const s of this.sams) s.lock = 0; }
  stop() { this.arm(); for (const s of [...this.pool, ...this.sams]) { s.group.visible = false; s.mesh.userData.off = true; const i = ships.indexOf(s); if (i >= 0) ships.splice(i, 1); } this.list = []; this.battle.shots = []; this.battle.mesh.count = 0; }
  alive() { return this.list.filter((s) => s.state === 'ok'); }
  // Вибух поруч теж виводить платформу з ладу
  near(p, power) { for (const s of this.alive()) if (Math.hypot(s.o.x - p.x, s.o.z - p.z) < 12 && p.y < 12) strike(s, p, power, null); }
  reach(pl, s) { if (s?.sam) return pl.spec.boat || pl.type === 'fpv' ? 0 : pl.pos.y < LOW ? SAM.near * (1 + clamp((pl.speed - 90) / 150, 0, 1) * 3) : SAM.far; return (pl.pos.y < LOW ? NEAR : FAR) * (1 + clamp((pl.speed - 90) / 200, 0, 0.9)); }   // швидку ціль зустрічають раніше, інакше ракети пролітали б без жодного пострілу
  update(dt, pl, alive, on) {
    if (!this.list.length || dt <= 0) return;
    this.vel.lerp(pl.vel, 1 - Math.exp(-dt * 2.6));          // наведення запізнюється: різкий поворот збиває приціл
    const R = this.reach(pl);
    for (const s of this.list) {
      if (s.state !== 'ok') { if (!s.dead) { s.dead = true; on.kill(s); } continue; }
      s.radar.rotation.y += dt * 2.4; const dx = pl.pos.x - s.o.x, dz = pl.pos.z - s.o.z, d = Math.hypot(dx, dz, pl.pos.y); if (s.sam) this.battery(s, dt, pl, d, dx, dz, alive, on); if (!alive || d > R * 1.25) continue;
      if (s.sam) continue;
      const f = d / 420, q = pl.pos.clone().addScaledVector(this.vel, f), yaw = Math.atan2(-(q.x - s.o.x), -(q.z - s.o.z)); s.gun.rotation.y += Math.atan2(Math.sin(yaw - s.gun.rotation.y), Math.cos(yaw - s.gun.rotation.y)) * Math.min(1, dt * 5); s.arm.rotation.x = clamp(Math.atan2(q.y - 4, Math.hypot(q.x - s.o.x, q.z - s.o.z)), -0.05, 1.3);
      if (d > R || (s.wait -= dt) > 0) continue; if (!this.seen) { this.seen = true; on.seen(); }
      if (s.left <= 0) s.left = 7; s.left--; s.wait = s.left ? 0.12 : (1.2 + Math.random() * 0.8) * this.spread;
      const e = (1.4 + d * 0.0105) * this.spread; q.x += rnd(e); q.y = Math.max(0.4, q.y + rnd(e * 0.8)); q.z += rnd(e); const p = V(s.o.x + 0.6, 4.4, s.o.z - 0.6), v = q.sub(p).normalize(); p.addScaledVector(v, 4.5); this.battle.shot(p, v, 420, true, HURT[pl.spec.cat] * (pl.type === 'fpv' ? 1.5 : 1)); on.shoot(d);
    }
    this.chase(dt, pl, alive, on);
    this.battle.rad = pl.type === 'fpv' ? 1.25 : pl.spec.boat ? 1.45 : Math.max(1.75, pl.spec.span * 0.45) + Math.max(0, pl.speed - 90) * 0.022; this.battle.fly(dt, pl, alive, on);
  }
  // Ракетний комплекс: захоплює ціль, пускає ракету, перезаряджається
  battery(s, dt, pl, d, dx, dz, alive, on) {
    s.wait -= dt; if (!alive || d > this.reach(pl, s)) { s.lock = Math.max(0, s.lock - dt * 2); return; }
    const yaw = Math.atan2(-dx, -dz); s.gun.rotation.y += Math.atan2(Math.sin(yaw - s.gun.rotation.y), Math.cos(yaw - s.gun.rotation.y)) * Math.min(1, dt * 4);
    if ((s.lock += dt) < (pl.speed > 150 ? 0.6 : SAM.lock) || s.wait > 0) return; s.wait = SAM.reload * (0.9 + Math.random() * 0.3); for (const o of this.sams) if (o !== s) o.wait = Math.max(o.wait, SAM.gap);
    const g = this.proto.clone(), dir = V(dx, 0, dz).normalize().multiplyScalar(0.8).setY(0.6).normalize(); g.scale.setScalar(1.7); g.position.set(s.o.x, 7, s.o.z).addScaledVector(dir, 4); scene.add(g); this.rockets.push({ g, dir, v: 120, t: 0, d: 0 }); on.launch(d);
    for (let i = 0; i < 16; i++) this.puffs.add(g.position.clone(), V(rnd(5), 1 + Math.random() * 3, rnd(5)), 2, 2.4, '#d9dcdd', { g: 0, grow: 2.6, a: 0.5 });
  }
  // Ракети женуться за ціллю, але повертають повільніше за неї: різкий віраж поруч змушує промахнутися
  chase(dt, pl, alive, on) {
    this.near1 = 1e9;
    this.rockets = this.rockets.filter((r) => {
      r.t += dt; r.v = Math.min(SAM.v, r.v + 260 * dt); const p = r.g.position, to = pl.pos.clone().sub(p), d = to.length();
      if (alive && !r.lost) {
        to.addScaledVector(pl.vel, Math.min(1.6, d / Math.max(80, r.v - pl.vel.dot(to) / d)) * 0.95).normalize(); const a = r.dir.angleTo(to), jink = d < 520 ? clamp((Math.abs(pl.bank()) - 0.55) / 0.3, 0, 1) : 0, max = SAM.turn * dt * (1 - 0.97 * jink) * (r.t < 0.7 ? 2.4 : pl.pos.y < LOW ? (pl.speed > 150 ? 0.5 : 0.4) : 1); r.dir.lerp(to, a > max ? max / a : 1).normalize();
        if (r.t > 1 && d < 160 && r.dir.dot(pl.pos.clone().sub(p).normalize()) < 0.2) r.lost = true; this.near1 = Math.min(this.near1, r.lost ? 1e9 : d);
      }
      // Відносний рух за крок, щоб підрив не залежав від частоти кадрів
      const a = p.clone(), was = this.prev || pl.pos; p.addScaledVector(r.dir, r.v * dt); r.g.quaternion.setFromUnitVectors(V(0, 0, -1), r.dir);
      const u = a.sub(was), w = p.clone().sub(pl.pos).sub(u), k = clamp(-u.dot(w) / Math.max(1e-6, w.lengthSq()), 0, 1), miss = u.addScaledVector(w, k).length();
      for (let q = 9 - r.d; q < r.v * dt; q += 9) this.puffs.add(p.clone().addScaledVector(r.dir, -q), V(rnd(1), 0.4, rnd(1)), 3, 2.4, '#eceeef', { g: 0, grow: 2.2, a: 0.85 }); r.d = (r.d + r.v * dt) % 9;
      const hit = alive && miss < SAM.fuse; if (!hit && r.t < SAM.life && p.y > 0.3) return true;
      scene.remove(r.g); on.burst(p.clone(), hit); if (hit) on.hurt(pl.spec.cat === 'air' ? 60 : 100, p, true); return false;
    });
    (this.prev ??= V()).copy(pl.pos);
  }
}
