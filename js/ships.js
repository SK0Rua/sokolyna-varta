// Кораблі та баржі: кожне судно — окреме тіло, яке кренить, горить і тоне.
import * as THREE from 'three';
import { scene, takeMeshes, putSolid, breakable, heightAt, moveHole } from './world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), t1 = V(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
export const ships = [];
let puffs = null;

// Розбирає спільні меші моделі на окремі судна за близькістю трикутників
export function buildShips(p) {
  puffs = p; if (ships.length) return ships.length;
  const list = takeMeshes(/^(ships|barges|wakes)_/), tris = [], foam = [];
  for (const m of list) {
    const G = m.geometry, P = G.attributes.position, N = G.attributes.normal, I = G.index, n = I ? I.count : P.count, wake = m.name.startsWith('wakes'), col = m.material.color;
    for (let i = 0; i < n; i += 3) {
      const t = { p: [], n: [], col, barge: m.name.startsWith('barges'), lo: [1e9, 1e9], hi: [-1e9, -1e9] };
      for (let k = 0; k < 3; k++) { const j = I ? I.getX(i + k) : i + k, a = V().fromBufferAttribute(P, j).applyMatrix4(m.matrixWorld); t.p.push(a); if (N) t.n.push(V().fromBufferAttribute(N, j).transformDirection(m.matrixWorld)); t.lo[0] = Math.min(t.lo[0], a.x); t.hi[0] = Math.max(t.hi[0], a.x); t.lo[1] = Math.min(t.lo[1], a.z); t.hi[1] = Math.max(t.hi[1], a.z); }
      (wake ? foam : tris).push(t);
    }
    if (wake) foam.mat = m.material;
  }
  const cl = [];
  for (const t of tris) {
    const D = t.barge ? 1.5 : 3; let c = null;
    for (let i = cl.length - 1; i >= 0; i--) { const q = cl[i]; if (q.barge !== t.barge || t.lo[0] > q.hi[0] + D || t.hi[0] < q.lo[0] - D || t.lo[1] > q.hi[1] + D || t.hi[1] < q.lo[1] - D) continue; if (!c) c = q; else { c.t.push(...q.t); for (const j of [0, 1]) { c.lo[j] = Math.min(c.lo[j], q.lo[j]); c.hi[j] = Math.max(c.hi[j], q.hi[j]); } cl.splice(i, 1); } }
    if (!c) cl.push(c = { t: [], lo: [1e9, 1e9], hi: [-1e9, -1e9], barge: t.barge });
    c.t.push(t); for (const j of [0, 1]) { c.lo[j] = Math.min(c.lo[j], t.lo[j]); c.hi[j] = Math.max(c.hi[j], t.hi[j]); }
  }
  const mat = breakable(new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 45, specular: '#333' }), 'solid');
  for (const c of cl) {
    const o = V((c.lo[0] + c.hi[0]) / 2, 0, (c.lo[1] + c.hi[1]) / 2), pos = [], nor = [], col = []; let xx = 0, zz = 0, xz = 0, top = 0, m = 0;
    for (const t of c.t) t.p.forEach((a, i) => { const x = a.x - o.x, z = a.z - o.z; pos.push(x, a.y, z); if (t.n.length) nor.push(...t.n[i].toArray()); col.push(t.col.r, t.col.g, t.col.b); xx += x * x; zz += z * z; xz += x * z; top = Math.max(top, a.y); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); if (nor.length === pos.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals();
    const a = 0.5 * Math.atan2(2 * xz, xx - zz), axis = V(Math.cos(a), 0, Math.sin(a)); for (let i = 0; i < pos.length; i += 3) m = Math.max(m, Math.abs(pos[i] * axis.x + pos[i + 2] * axis.z));
    const mesh = new THREE.Mesh(g, mat), group = new THREE.Group(); mesh.name = c.barge ? 'barges_barge' : 'ships_hull'; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); group.position.copy(o); group.updateMatrixWorld(true); scene.add(group);
    const s = { group, mesh, o, axis, side: V(-axis.z, 0, axis.x), len: m * 2, top, barge: c.barge, hp: c.barge ? 2 : m * 2 < 45 ? 1 : m * 2 < 75 ? 2 : 4 }; mesh.userData.ship = s; clean(s); ships.push(s); putSolid(mesh, c.barge ? 14000 : 20000);
  }
  // Кільватерна піна йде за своїм судном
  const wakes = new Map(); for (const t of foam) { const x = (t.lo[0] + t.hi[0]) / 2, z = (t.lo[1] + t.hi[1]) / 2; let b = null, d = 1e9; for (const s of ships) { if (s.barge) continue; const q = Math.hypot(s.o.x - x, s.o.z - z); if (q < d) { d = q; b = s; } } if (!wakes.has(b)) wakes.set(b, []); for (const a of t.p) wakes.get(b).push(a.x, a.y, a.z); }
  for (const [s, p] of wakes) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); s.wake = new THREE.Mesh(g, foam.mat.clone()); s.wake.renderOrder = 2; s.wake.position.y = 0.25; scene.add(s.wake); }
  return ships.length;
}
export function clean(s) { s.dmg = 0; s.state = 'ok'; s.t = 0; s.roll = s.pitch = s.wantR = s.wantP = 0; s.down = 0; s.holes = []; s.fires = []; }
export function resetShips() { for (const s of ships) { if (s.foe) continue; clean(s); s.group.visible = true; s.mesh.userData.off = false; s.group.position.copy(s.o); s.group.quaternion.identity(); s.group.updateMatrixWorld(true); if (s.wake) { s.wake.visible = true; s.wake.material.opacity = 0.75; } } }

// Влучання: пробоїна, пожежа, крен у бік удару. Повертає 'sink' | 'ship'
export function strike(s, p, power, hole) {
  const l = s.group.worldToLocal(p.clone()), q = s.foe ? p.clone().sub(s.o) : l, u = q.dot(s.axis) / (s.len / 2), v = Math.sign(q.dot(s.side)) || 1;
  if (hole) s.holes.push([hole, l.clone()]); if (s.fires.length < 3) s.fires.push({ l: l.clone(), e: 0, k: 0.6 + power * 0.25 });
  if (s.state !== 'ok') return 'ship';
  s.dmg += power; const k = Math.min(1, s.dmg / s.hp); s.wantR = v * 0.16 * k; s.wantP = u * 0.03 * k; s.down = -0.12 * k * Math.min(8, s.top);
  if (s.dmg < s.hp) return 'ship';
  s.state = 'sink'; s.t = 0; s.v = v; s.u = Math.abs(u) > 0.25 ? Math.sign(u) : (Math.random() < 0.5 ? -1 : 1); s.dur = 9 + Math.min(9, s.len * 0.07); s.depth = Math.max(6, -heightAt(s.o.x, s.o.z)); return 'sink';
}
export const shipsInfo = () => ({ n: ships.filter((s) => !s.foe).length, sunk: ships.filter((s) => s.state === 'sunk').length, sinking: ships.filter((s) => s.state === 'sink').length });

export function updateShips(dt) {
  if (dt <= 0) return;
  for (const s of ships) {
    if (s.state === 'sunk' || (s.state === 'ok' && !s.dmg && !s.foe)) continue; let y = s.down;
    if (s.state === 'sink') {              // спершу крен і осідання, потім занурення одним кінцем
      s.t += dt; const k = Math.min(1, s.t / s.dur), late = Math.max(0, (k - 0.16) / 0.84), far = Math.min(s.depth + 4, s.top + 6 + s.len * 0.2);
      s.wantR = s.v * (0.16 + 0.5 * Math.min(1, k * 1.6)); s.wantP = s.u * (0.03 + Math.min(0.5, 26 / s.len + 0.06) * late); y = s.down - s.top * 0.3 * k - far * late * late * 1.15;
      if (s.wake) { s.wake.material.opacity = 0.75 * Math.max(0, 1 - s.t / 6); s.wake.visible = s.t < 6; }
      if (Math.random() < dt * 26) { const a = (Math.random() - 0.5) * s.len; puffs.add(V(s.o.x + s.axis.x * a + (Math.random() - 0.5) * 10, 0.2, s.o.z + s.axis.z * a + (Math.random() - 0.5) * 10), V((Math.random() - 0.5) * 3, 2 + Math.random() * 4 * (0.4 + late), (Math.random() - 0.5) * 3), 1.6, 1.4 + late * 1.8, '#e6f1f3', { g: 5, grow: 1.8, a: 0.5 }); }
      if (k >= 1) { s.state = 'sunk'; s.group.visible = false; s.mesh.userData.off = true; for (const [h] of s.holes) moveHole(h, t1.set(0, -900, 0)); continue; }
    }
    const f = 1 - Math.exp(-dt * 0.9); s.roll += (s.wantR - s.roll) * f; s.pitch += (s.wantP - s.pitch) * f; s.y = (s.y || 0) + (y - (s.y || 0)) * (1 - Math.exp(-dt * 1.5));
    // додатний pitch опускає кінець у напрямку axis, додатний roll — борт у напрямку side
    s.group.quaternion.copy(qa.setFromAxisAngle(s.side, -s.pitch)).multiply(qb.setFromAxisAngle(s.axis, s.roll)); if (s.head) s.group.quaternion.multiply(s.head); s.group.position.set(s.o.x, s.y, s.o.z); s.group.updateMatrixWorld(true);
    for (const [h, l] of s.holes) moveHole(h, s.group.localToWorld(t1.copy(l)));
    for (const q of s.fires) { if ((q.e -= dt) > 0) continue; q.e = 0.12; const w = s.group.localToWorld(V().copy(q.l)); if (w.y < 0.3) { if (s.state === 'sink') q.e = 0.5; continue; }
      puffs.add(w.clone().add(V((Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2)), V(1.7, 5 + Math.random() * 2, 1), 5, 2.4 * q.k, '#242428', { g: -0.25, grow: 3.4, a: 0.5 }); puffs.add(w, V((Math.random() - 0.5), 2.5 + Math.random() * 1.6, (Math.random() - 0.5)), 0.7, 1.9 * q.k, Math.random() < 0.6 ? '#ff8a24' : '#ffc64d', { g: -1, grow: 0.6, a: 0.85, fade: '#5a2a16' }); }
  }
}
