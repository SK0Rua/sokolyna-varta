// Бомби падають вільно зі швидкістю літака. Ракети літака: летять за прицілом, легко доводяться на судно поблизу лінії вогню.
import * as THREE from 'three';
import { hitSolid, heightAt, inCut } from './world.js';
import { archRay, floorAt, deckAt } from './bridge.js';
import { buildBomb } from './models.js';
import { ships } from './ships.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Z = V(0, 0, -1), A = V(), B = V(), C = V();
export class Missiles {
  constructor(scene, puffs) {
    this.bomb = buildBomb(); this.side = 1; this.floor = 0; this.seen = 0;
    this.scene = scene; this.puffs = puffs; this.list = []; this.next = 1;
    const w = new THREE.MeshPhongMaterial({ color: '#eceeec', shininess: 80 }), d = new THREE.MeshPhongMaterial({ color: '#33383c' });
    this.proto = new THREE.Group(); const add = (g, m, z) => { const o = new THREE.Mesh(g, m); o.position.z = z; this.proto.add(o); return o; };
    add(new THREE.CylinderGeometry(0.1, 0.1, 2.6, 12).rotateX(Math.PI / 2), w, 0); add(new THREE.ConeGeometry(0.1, 0.45, 12).rotateX(-Math.PI / 2), d, -1.52);
    for (const a of [0.785, 2.356]) for (const [z, s] of [[1.1, 0.75], [-0.2, 0.55]]) add(new THREE.BoxGeometry(s, 0.02, 0.3), w, z).rotation.z = a;
    add(new THREE.ConeGeometry(0.16, 1.6, 12, 1, true).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffb45a', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }), 2.1);
  }
  fire(pl) {
    if (!pl.ammo) return false; pl.ammo--; pl.reload = 0;
    if (pl.spec.bombs) {
      const g = this.bomb.clone(), s = this.side = -this.side; g.position.copy(pl.pos).addScaledVector(pl.right, s * 0.95).addScaledVector(pl.up, -1.2); g.quaternion.copy(pl.q); this.scene.add(g);
      const v = pl.vel.clone().addScaledVector(pl.up, -1.5); this.list.push({ g, dir: v.clone().normalize(), v: v.length(), vel: v, bomb: true, t: 0, power: pl.spec.bombs, d: 0 }); return true;
    }
    const s = this.next = -this.next, S = pl.spec, g = this.proto.clone();
    g.position.copy(pl.pos).addScaledVector(pl.right, s * S.span * 0.62).addScaledVector(pl.up, -0.7).addScaledVector(pl.fwd, 1); g.quaternion.copy(pl.q); this.scene.add(g);
    const aim = pl.pos.clone().addScaledVector(pl.fwd, 1800), dir = aim.sub(g.position).normalize(); let lock = null, best = Math.cos(0.09);
    for (const q of ships) { if (q.state !== 'ok') continue; const to = q.o.clone().setY(q.top * 0.25).sub(pl.pos), L = to.length(); if (L > 5000) continue; const c = to.divideScalar(L).dot(pl.fwd); if (c > best) { best = c; lock = q; } }
    this.list.push({ g, dir, v: pl.speed + 60, t: 0, lock, power: S.power, d: 0 }); return true;
  }
  // Куди впаде бомба, якщо скинути її зараз
  aim(pl, out) {
    // Точка падіння рахується формулою; висоту землі під нею перевіряємо лише кілька разів на секунду, бо промінь по рельєфу дорогий
    const p = A.copy(pl.pos).addScaledVector(pl.up, -1.2), v = B.copy(pl.vel).addScaledVector(pl.up, -1.5), at = (y) => { const d = v.y * v.y + 19.6 * (p.y - y); if (d < 0) return false; const t = (v.y + Math.sqrt(d)) / 9.8; out.set(p.x + v.x * t, y, p.z + v.z * t); return t > 0 && t < 26; };
    for (let y = Math.min(44, p.y - 1); y > 3; y -= 4) { if (!at(y)) continue; const k = deckAt(out.x, out.z); if (k && k.y >= y && k.y < y + 6 && !inCut(C.set(out.x, k.y - 0.5, out.z))) return at(k.y); }   // полотно мосту: дешева перевірка без променів
    if (!at(this.floor)) { this.floor = 0; if (!at(0)) return false; }
    const now = performance.now(); if (now - this.seen > 120) { this.seen = now; out.y += 3; const f = Math.max(0, floorAt(out)); out.y -= 3; if (Math.abs(f - this.floor) > 0.3) { this.floor = f; if (!at(f)) return false; } }
    return true;
  }
  clear() { this.list.forEach((m) => this.scene.remove(m.g)); this.list.length = 0; }
  update(dt, onHit) {
    for (const m of [...this.list]) {
      m.t += dt; if (m.bomb) { m.vel.y -= 9.8 * dt; m.v = m.vel.length(); m.dir.copy(m.vel).divideScalar(m.v); } else m.v = Math.min(m.v + 420 * dt, 760); const a = m.g.position.clone();
      if (m.lock?.state === 'ok' && m.t > 0.25) { const to = m.lock.o.clone().setY(m.lock.top * 0.25).sub(a).normalize(); if (to.dot(m.dir) > 0.7) m.dir.lerp(to, Math.min(1, dt * 3.5)).normalize(); }
      const b = a.clone().addScaledVector(m.dir, m.v * dt); let hit = archRay(a, b) || hitSolid(a, b, false);
      if (!hit) { const h = heightAt(b.x, b.z); if (h > 0 && b.y < h) hit = { point: b.clone().setY(h), normal: V(0, 1, 0), name: 'terrain' }; else if (h <= 0 && b.y < 0) { const k = a.y / Math.max(0.01, a.y - b.y); hit = { point: a.clone().lerp(b, k).setY(0.2), normal: V(0, 1, 0), name: '', water: true }; } }
      m.g.position.copy(b); m.g.quaternion.setFromUnitVectors(Z, m.dir);
      if (!m.bomb) for (let s = 9 - m.d; s < m.v * dt; s += 9) this.puffs.add(a.clone().addScaledVector(m.dir, s - 2), V((Math.random() - 0.5) * 2, 0.4, (Math.random() - 0.5) * 2), 1.7, 0.9, '#d9dcdd', { g: 0, grow: 2.2, a: 0.42 }); m.d = (m.d + m.v * dt) % 9;
      if (hit || m.t > (m.bomb ? 40 : 9)) { this.scene.remove(m.g); this.list.splice(this.list.indexOf(m), 1); if (hit) onHit(hit, m.power, m.dir.clone().multiplyScalar(m.bomb ? m.v * 0.25 : 110)); }
    }
  }
}
