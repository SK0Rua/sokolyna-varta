// Руйнування: частини літака, уламки, дим і вогонь після удару.
import * as THREE from 'three';
import { addHole } from './world.js';
import { floorAt, impact, breakLight } from './bridge.js';
import { strike } from './ships.js';

const SCALE = [0.6, 0.62, 1, 1.3, 1.65];      // розмір вибуху за рівнем сили

const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a, V = (x, y, z) => new THREE.Vector3(x, y, z);
const tmp = V(0, 0, 0), dq = new THREE.Quaternion(), M = new THREE.Matrix4();

// Що саме розбивається: радіус пробоїни, кількість і кольори уламків
const KINDS = [
  [/^trees/, { r: 6, n: 46, size: 0.45, cols: ['#4d6b24', '#38551c', '#5b3d22'], dust: '#6f7d4a', wood: true }],
  [/^village/, { r: 5, n: 90, size: 0.7, cols: ['#c9bda6', '#a9543c', '#8d8372', '#5d6168'], dust: '#c5b9a4' }],
  [/^town/, { r: 4.6, n: 100, size: 0.8, cols: ['#c4bba9', '#a59c8c', '#7d7a75', '#39424d'], dust: '#c2b8a8' }],
  [/^(bridge|piers|rails)/, { r: 1.5, n: 40, size: 0.4, cols: ['#a7a49c', '#85837d', '#5e6166'], dust: '#b5b1a8' }],
  [/^arch/, { r: 2, n: 46, size: 0.45, cols: ['#e6eaed', '#c3cbd1', '#8d979e'], dust: '#a9adb0', wood: true }],
  [/^(ships|port|industry|barges)/, { r: 2, n: 45, size: 0.5, cols: ['#6d7378', '#8b3a2a', '#c5c8ca'], dust: '#8e9194' }],
];
const EARTH = { r: 0, n: 50, size: 0.4, cols: ['#6b5a3c', '#857250', '#4f4530'], dust: '#a08e6b' };
const kindOf = (name) => (KINDS.find(([re]) => re.test(name || '')) || [0, EARTH])[1];

export class Wreck {
  constructor(scene, puffs) {
    this.scene = scene; this.puffs = puffs; this.parts = []; this.fires = [];
    this.N = 320; this.next = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: '#fff' }), this.N);
    this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = true;
    this.bits = Array.from({ length: this.N }, (_, i) => { this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); this.mesh.setColorAt(i, new THREE.Color('#fff')); return { p: V(0, 0, 0), v: V(0, 0, 0), q: new THREE.Quaternion(), ax: V(1, 0, 0), w: 0, s: V(0, 0, 0), g: 0, on: false }; });
    scene.add(this.mesh);
    // Спалах і ударна хвиля існують завжди, щоб під час вибуху не перезбирались шейдери
    this.light = new THREE.PointLight('#ffb060', 0, 420, 1.6); scene.add(this.light); this.boomT = 9;
    this.wave = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff3df', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    this.wave.renderOrder = 5; this.wave.visible = false; scene.add(this.wave);
  }
  // Вибух пального: спалах, вогняна куля, грибок диму, іскри
  explode(p, vel, S = 1) {
    this.S = S;
    this.boomT = 0; this.light.position.copy(p).add(tmp.set(0, 6, 0)); this.wave.position.copy(p).add(tmp.set(0, 1.2, 0));
    const n = (k) => Math.round(k * Math.min(1.35, S)), drift = vel.clone().multiplyScalar(0.12), ball = () => { const a = Math.random() * 6.28, u = Math.random() * 1.3 - 0.3, c = Math.sqrt(1 - Math.min(1, u * u)); return V(Math.cos(a) * c, u, Math.sin(a) * c); };
    for (let i = 0; i < n(46); i++) { const d = ball(); this.puffs.add(p.clone().addScaledVector(d, 2.5 * S).add(V(0, 2 * S, 0)), d.multiplyScalar((3 + Math.random() * 5) * S).add(drift).add(V(0, (7 + Math.random() * 6) * S, 0)), 4 + Math.random() * 3, (5 + Math.random() * 4) * S, i % 3 ? '#2b2a2c' : '#4a4542', { g: 0.5, grow: 2.2, a: 0.6 }); }
    for (let i = 0; i < 6; i++) this.puffs.add(p.clone().add(tmp.set(rnd(1.5), 1 + rnd(1), rnd(1.5))), V(0, 2, 0), 0.22, 16 * S, '#fff4cf', { grow: 0.8, a: 0.95, fade: '#ffc860' });
    for (let i = 0; i < n(90); i++) { const d = ball(); this.puffs.add(p.clone().addScaledVector(d, 1 + Math.random() * 2.5), d.multiplyScalar((5 + Math.random() * 13) * S).add(drift).add(V(0, 5, 0)), 0.8 + Math.random() * 1.1, (4 + Math.random() * 5) * S, ['#ff7a1c', '#ffa52e', '#ffd766'][i % 3], { g: -4, grow: 1.5, a: 0.9, fade: '#2c1c16' }); }
    for (let i = 0; i < n(70); i++) { const d = ball(); d.y = Math.abs(d.y); this.puffs.add(p.clone(), d.multiplyScalar((18 + Math.random() * 30) * S), 1 + Math.random() * 1.3, 0.35 + Math.random() * 0.4, '#ffd27a', { g: 13, grow: 0, a: 1, fade: '#ff6a1c' }); }
  }
  clear() {
    this.parts.forEach((b) => this.scene.remove(b.g)); this.parts.length = 0; this.fires.length = 0; this.boomT = 9; this.light.intensity = 0; this.wave.visible = false;
    this.bits.forEach((b, i) => { b.on = false; this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); }); this.mesh.instanceMatrix.needsUpdate = true;
  }
  debris(p, n, vel, k, count, ground) {
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const j = this.next = (this.next + 1) % this.N, b = this.bits[j], s = k.size * (0.35 + Math.random() ** 3 * 2.4);
      b.on = true; b.p.copy(p).add(tmp.set(rnd(k.r * 0.6 + 0.6), rnd(k.r * 0.5 + 0.4), rnd(k.r * 0.6 + 0.6)));
      b.v.copy(n).multiplyScalar(3 + Math.random() * 9).add(tmp.set(rnd(6), Math.random() * 8, rnd(6))).addScaledVector(vel, Math.random() * 0.16);
      if (k.wood) b.s.set(s * 0.35, s * 0.35, s * 2.2); else b.s.set(s, s * (0.3 + Math.random() * 0.7), s * (0.5 + Math.random()));
      b.q.setFromAxisAngle(tmp.set(rnd(), rnd(), rnd()).normalize(), Math.random() * 6); b.ax.set(rnd(), rnd(), rnd()).normalize(); b.w = rnd(9); b.g = ground;
      this.mesh.setColorAt(j, c.set(k.cols[Math.random() * k.cols.length | 0]).multiplyScalar(0.8 + Math.random() * 0.4));
    }
    this.mesh.instanceColor.needsUpdate = true;
  }
  dust(p, k, n, spread) {
    for (let i = 0; i < n; i++) this.puffs.add(p.clone().add(tmp.set(rnd(spread), rnd(spread * 0.5), rnd(spread))), V(rnd(5), 1 + Math.random() * 4, rnd(5)), 2 + Math.random() * 2.2, 2 + Math.random() * 2, k.dust, { g: 0.2, grow: 3, a: 0.42 });
  }
  // Відокремлює частини моделі та кидає їх за інерцією
  detach(plane, names, vel, scatter) {
    const groups = new Map();
    for (const o of plane.group.children) { const n = o.userData.part; if (!names.includes(n) || !o.visible) continue; if (!groups.has(n)) groups.set(n, []); groups.get(n).push(o); }
    plane.group.updateMatrixWorld(true);
    for (const [name, list] of groups) {
      const box = new THREE.Box3(); list.forEach((o) => { if (o.geometry) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().translate(o.position)); } else box.expandByPoint(o.position); });
      const c = box.getCenter(V(0, 0, 0)), g = new THREE.Group();
      list.forEach((o) => { const m = o.clone(); m.position.sub(c); g.add(m); });
      g.position.copy(c).applyMatrix4(plane.group.matrixWorld); g.quaternion.copy(plane.q); this.scene.add(g);
      const out = g.position.clone().sub(plane.pos);
      this.parts.push({ g, name, v: vel.clone().multiplyScalar(name === 'body' ? 0.45 : 0.6 + Math.random() * 0.5).addScaledVector(out, scatter * 0.9).add(V(rnd(scatter), Math.random() * scatter * (name === 'body' ? 0.45 : 1), rnd(scatter))), ax: V(rnd(), rnd(), rnd()).normalize(), w: rnd(scatter * 0.8 + 1), t: 0, wet: false, rest: false, r: (name === 'body' ? 0.7 : name.startsWith('float') ? 0.4 : 0.25) * (plane.spec.cam < 1 ? 0.4 : 1) });
    }
    while (this.parts.length > 24) this.scene.remove(this.parts.shift().g);
  }
  // Крило зачепило перешкоду: відлітає консоль
  clip(plane, side, hit) {
    const k = kindOf(hit.name), wood = k.wood;
    this.detach(plane, [side < 0 ? 'tipL' : 'tipR'], plane.vel.clone().multiplyScalar(0.45), 5);
    if (hit.beam) breakLight(hit.point); else addHole(hit.point, wood ? k.r : k.r * 0.42, 0);
    this.debris(hit.point, hit.normal, plane.vel, { ...k, r: k.r * 0.4 }, wood ? 34 : 26, floorAt(hit.point)); this.dust(hit.point, k, 8, 1.5);
  }
  crash(plane, hit) {
    const v = plane.vel.clone(), n = hit.normal, vn = v.dot(n);
    if (vn < 0) v.addScaledVector(n, -vn * 1.22);                       // удар гасить рух у бік перешкоди
    v.multiplyScalar(hit.water ? 0.25 : 0.3);
    this.detach(plane, ['body', 'wingL', 'wingR', 'tipL', 'tipR', 'tail', 'floatL', 'floatR', 'prop'], v, hit.water ? 8 : 9);
    for (const b of this.parts) if (b.t === 0 && !b.name.startsWith('float')) { b.hot = b.name === 'body' ? 12 : 3 + Math.random() * 4; b.g.traverse((o) => { if (o.isMesh) o.material = this.burnt(o.material); }); }
    plane.trails.forEach((t) => t.clear()); this.blast(hit, plane.spec.power, plane.vel, v, plane.spec.paint);
    if (!hit.water) { this.fires.push({ b: this.parts.find((b) => b.name === 'body' && b.t === 0), t: 0, e: 0 }); while (this.fires.length > 5) this.fires.shift(); }
  }
  // Вибух із наслідками: power — ігровий рівень 1–4
  blast(hit, power, vel, drift, paint) {
    const p = hit.point, n = hit.normal, S = SCALE[power]; this.explode(p.clone().addScaledVector(n, 2), drift, S);
    const broke = hit.water || hit.ship ? null : impact(hit, power), g = hit.water || hit.ship ? -30 : floorAt(p); this.broke = broke;
    if (hit.water) {
      for (let i = 0; i < 90 + 30 * power; i++) { const a = Math.random() * 6.28, s = Math.random(); this.puffs.add(p.clone().add(V(Math.cos(a) * 2.5 * S, 0.2, Math.sin(a) * 2.5 * S)), V(Math.cos(a) * s * 11, 6 + Math.random() * 20 * (1 - s * 0.6), Math.sin(a) * s * 11).multiplyScalar(S).addScaledVector(drift, 0.35), 1.6 + Math.random() * 1.2, (1.2 + Math.random() * 1.6) * S, '#e9f3f5', { g: 9, grow: 1.6, a: 0.55 }); }
      if (paint) this.debris(p, n, vel, { size: 0.3, r: 1, cols: paint }, 26, -30); return;
    }
    const k = kindOf(hit.name), chip = !broke && /^(bridge|piers|rails)/.test(hit.name), R = (chip ? 1.5 : k.r) * (chip ? 1 : S);
    const hole = addHole(p, broke && broke !== 'col' ? 0 : broke ? 0 : R, k.wood && !broke ? 4 : (broke ? 11 : 7) * S);
    if (hit.ship) { this.broke = strike(hit.ship, p, power, hole); this.ship = hit.ship; }
    if (broke) this.dust(p, k, 40, 8);
    this.debris(p, n, vel, k, Math.round(k.n * Math.min(1.3, S)), g); if (paint) this.debris(p, n, vel, { size: 0.35, r: 1, cols: paint }, 30, g);
    this.dust(p, k, Math.round(26 * S), k.r * 0.7 + 1.5);
    for (let i = 0; i < 30; i++) this.puffs.add(p.clone().addScaledVector(n, 1.5).add(V(rnd(2), rnd(1.5), rnd(2))), n.clone().multiplyScalar(4 + Math.random() * 6).add(V(rnd(5), 2 + Math.random() * 7, rnd(5))), 0.7 + Math.random() * 0.7, (1.8 + Math.random() * 2) * S, Math.random() < 0.5 ? '#ff9a2e' : '#ffcf5a', { g: -2, grow: 2.2, a: 0.8, fade: '#3a2a22' });
    if (!hit.ship && !k.wood && (k.r > 3 || !paint)) this.fires.push({ p: p.clone().addScaledVector(n, -1), t: 8, e: 0 });
    while (this.fires.length > 5) this.fires.shift();
  }
  burnt(m) {
    this.char ??= new Map(); if (this.char.has(m)) return this.char.get(m);
    const c = m.clone(); c.color.multiplyScalar(0.3); if (m.isMeshPhongMaterial) c.specular.set('#111');
    if (Object.hasOwn(m, 'customProgramCacheKey')) { const f = m.onBeforeCompile, key = m.customProgramCacheKey(); c.onBeforeCompile = (s, r) => { f(s, r); s.fragmentShader = s.fragmentShader.replace('diffuseColor.rgb=c;', 'diffuseColor.rgb=c*.32;'); }; c.customProgramCacheKey = () => key + 'burnt'; }
    this.char.set(m, c); return c;
  }
  update(dt) {
    if (dt <= 0) return;
    if (this.boomT < 3) {
      const t = this.boomT += dt; this.light.intensity = t < 1.6 ? 5000 * this.S * Math.exp(-t * 3.4) * (0.85 + Math.random() * 0.3) : 0;
      this.wave.visible = t < 0.75; this.wave.scale.setScalar((4 + t * 95) * this.S); this.wave.material.opacity = 0.5 * Math.max(0, 1 - t / 0.75) ** 2;
    }
    for (const b of this.parts) {
      b.t += dt;
      if (b.hot && b.t < b.hot && !b.wet && Math.random() < dt * 34) {        // уламок горить і тягне за собою дим
        const q = b.g.position; this.puffs.add(q.clone(), b.v.clone().multiplyScalar(0.25 + Math.random() * 0.3).add(V(rnd(0.8), 1.5, rnd(0.8))), 1.9, 1.3, '#2d2c2e', { g: -0.4, grow: 3, a: 0.5 });
        this.puffs.add(q.clone(), b.v.clone().multiplyScalar(0.3 + Math.random() * 0.4).add(V(rnd(0.6), 1.4, rnd(0.6))), 0.45, 1.4, '#ff9430', { g: -1, grow: 0.5, a: 0.9, fade: '#5a2a16' });
      }
      if (b.rest) continue;
      const P = b.g.position; b.v.y -= 9.8 * dt; P.addScaledVector(b.v, dt); b.g.quaternion.premultiply(dq.setFromAxisAngle(b.ax, b.w * dt));
      if (!((b.k = (b.k || 0) + 1) % 5) || b.h === undefined) b.h = floorAt(P);  // висоту під уламком досить оновлювати зрідка
      const g = b.h;
      if (g < -0.3) {
        if (P.y < 0.2) {                                                // на воді: легке плаває, корпус повільно тоне
          if (!b.wet) { b.wet = true; for (let i = 0; i < 12; i++) this.puffs.add(P.clone().setY(0.3), V(rnd(4), 3 + Math.random() * 7, rnd(4)), 1.1, 1, '#e9f3f5', { g: 9, grow: 1.5, a: 0.5 }); }
          const f = Math.exp(-dt * 2.6); b.v.multiplyScalar(f); b.w *= f;
          b.v.y += (b.name === 'body' || b.name === 'prop' ? (b.t > 3 ? 9.1 : 11 - P.y * 4) : 9.8 + (0.05 - P.y) * 9) * dt;
          if (P.y < -14) { b.rest = true; b.g.visible = false; }
        }
      } else if (P.y < g + b.r) {
        P.y = g + b.r; if (b.v.y < 0) b.v.y *= -0.2; const f = Math.exp(-dt * 3); b.v.x *= f; b.v.z *= f; b.w *= Math.exp(-dt * 4);
        const sp = Math.hypot(b.v.x, b.v.z); if (sp > 7 && Math.random() < dt * 22) this.puffs.add(P.clone(), V(rnd(2), 1.5, rnd(2)), 1.4, 1.4, EARTH.dust, { g: 0.1, grow: 2.5, a: 0.35 });
        if (sp < 0.5 && Math.abs(b.v.y) < 0.6) b.rest = true;
      }
    }
    let moved = false;
    for (let i = 0; i < this.N; i++) {
      const b = this.bits[i]; if (!b.on) continue; moved = true;
      b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); b.q.premultiply(dq.setFromAxisAngle(b.ax, b.w * dt));
      const wet = b.g < -0.3, fl = wet ? -3 : b.g + b.s.y * 0.4;
      if (wet && b.p.y < 0) b.v.multiplyScalar(Math.exp(-dt * 4));
      if (b.p.y < fl) { b.p.y = fl; if (Math.abs(b.v.y) < 1.2 || wet) b.on = false; b.v.set(b.v.x * 0.55, -b.v.y * 0.3, b.v.z * 0.55); b.w *= 0.5; }
      this.mesh.setMatrixAt(i, M.compose(b.p, b.q, b.s));
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
    for (const f of this.fires) {
      if (!f.b && !f.p) { f.t = 99; continue; }
      if ((f.t += dt) > 45) continue; const P = f.b ? f.b.g.position : f.p; if (f.b && f.b.wet) { f.t = 99; continue; }
      if ((f.e -= dt) > 0) continue; f.e = 0.11;
      const s = 1 - f.t / 45, w = 1.6;
      this.puffs.add(P.clone().add(V(rnd(1), 0.8, rnd(1))), V(w + rnd(0.7), 4 + Math.random() * 2, w * 0.6 + rnd(0.7)), 4.5, 1.6 + s * 1.6, '#26262a', { g: -0.25, grow: 3.4, a: 0.5 * s + 0.08 });
      if (f.t < 22) this.puffs.add(P.clone().add(V(rnd(1.2), 0.3, rnd(1.2))), V(rnd(0.6), 2.2 + Math.random() * 1.6, rnd(0.6)), 0.65, 1.3 + Math.random(), Math.random() < 0.6 ? '#ff8a24' : '#ffc64d', { g: -1, grow: 0.5, a: 0.85, fade: '#5a2a16' });
    }
  }
}
