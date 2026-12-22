// Транспорт гравця: фізика польоту й ходу по воді, ефекти.
import * as THREE from 'three';
import { heightAt, hitSolid } from './world.js';
import { archSweep } from './bridge.js';
import { CRAFT } from './models.js';
export { CRAFT };

// Слід за кінцем крила
class Trail {
  constructor(scene) {
    this.n = 70; this.p = []; this.pos = new Float32Array(this.n * 6); this.al = new Float32Array(this.n * 2);
    const g = new THREE.BufferGeometry(), idx = [];
    for (let i = 0; i < this.n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('al', new THREE.BufferAttribute(this.al, 1));
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'attribute float al;varying float a;void main(){a=al;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'varying float a;void main(){gl_FragColor=vec4(1.,1.,1.,a);}' }));
    this.m.frustumCulled = false; this.m.renderOrder = 4; scene.add(this.m);
  }
  clear() { this.p.length = 0; this.al.fill(0); this.m.geometry.attributes.al.needsUpdate = true; }
  push(v, a, side) {                     // side — пласка піна на воді, інакше тонкий слід у повітрі
    this.p.unshift([v.x, v.y, v.z, a, side?.x, side?.z]); if (this.p.length > this.n) this.p.pop();
    for (let i = 0; i < this.n; i++) {
      const q = this.p[Math.min(i, this.p.length - 1)], f = i < this.p.length ? q[3] * (1 - i / this.n) : 0, w = side ? 0.7 + i * 0.06 : 0.05 + i * 0.004;
      this.pos.set(side && q[4] !== undefined ? [q[0] - q[4] * w, q[1], q[2] - q[5] * w, q[0] + q[4] * w, q[1], q[2] + q[5] * w] : [q[0], q[1] - w, q[2], q[0], q[1] + w, q[2]], i * 6); this.al[i * 2] = this.al[i * 2 + 1] = f;
    }
    this.m.geometry.attributes.position.needsUpdate = this.m.geometry.attributes.al.needsUpdate = true;
  }
}

// Бризки, дим, пил і вогонь
class Puffs {
  constructor(scene) {
    this.n = 1700; this.i = 0; this.d = Array.from({ length: this.n }, () => ({ t: 1, l: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1, c: new THREE.Color(), f: null, g: 0, w: 2, a: 0.5 }));
    const g = new THREE.BufferGeometry(), at = (k) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(this.n * 3), 3)); at('position'); at('q'); at('col'); g.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from({ length: this.n }, () => Math.random() * 60), 1));
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { px: { value: 900 }, lit: { value: 1 } },
      vertexShader: 'attribute vec3 q,col;attribute float seed;uniform float px;varying float k,e,z;varying vec3 c;void main(){z=seed;vec4 p=viewMatrix*vec4(position,1.);k=q.y;e=q.z;c=col;gl_PointSize=min(q.x*px/-p.z,900.);gl_Position=projectionMatrix*p;if(k<=0.)gl_Position=vec4(2.,2.,2.,1.);}',
      fragmentShader: `uniform float lit;varying float k,e,z;varying vec3 c;
        float h(vec2 p){p=fract(p*vec2(.1031,.1130)+.07);p+=dot(p,p.yx+33.33);return fract(p.x*p.y*7.);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){vec2 u=gl_PointCoord-.5;float r=z*.6,b=n(mat2(cos(r),sin(r),-sin(r),cos(r))*u*5.+z)*.62+n(u*12.+z*3.)*.38;
        float l=length(u)*2.+(b-.45)*1.05;float a=smoothstep(.95,.35,l)*smoothstep(1.,.8,length(u)*2.)*k;if(a<.01)discard;
        gl_FragColor=vec4(c*(.62+.75*b)*mix(lit*(1.-.35*smoothstep(-.3,.5,u.y)),1.3,e),a);
        #include <colorspace_fragment>
      }` }));
    this.m.frustumCulled = false; this.m.renderOrder = 5; scene.add(this.m);
  }
  add(p, v, life, size, col, o = {}) {
    const d = this.d[this.i = (this.i + 1) % this.n]; d.t = 0; d.l = life; d.p.copy(p); d.v.copy(v); d.s = size;
    if (typeof col === 'number') d.c.setScalar(col * 0.9); else d.c.set(col);
    d.f = o.fade ? new THREE.Color(o.fade) : null; d.g = o.g ?? (typeof col === 'number' ? 7 : 0); d.w = o.grow ?? 2; d.a = o.a ?? 0.5;
  }
  update(dt) {
    const { position: P, q: Q, col: C } = this.m.geometry.attributes;
    this.d.forEach((d, i) => {
      if (d.t > d.l) { if (Q.array[i * 3 + 1]) Q.array[i * 3 + 1] = 0; return; }
      d.t += dt; const k = Math.min(1, d.t / d.l), s = Math.exp(-dt * 0.7); d.v.y -= d.g * dt; d.v.x *= s; d.v.z *= s; d.p.addScaledVector(d.v, dt); P.setXYZ(i, d.p.x, d.p.y, d.p.z);
      Q.setXYZ(i, d.s * (1 + k * d.w), k < 1 ? d.a * (1 - k) : 0, d.f ? 1 : 0); const c = d.c, f = d.f; if (f) C.setXYZ(i, c.r + (f.r - c.r) * k * k, c.g + (f.g - c.g) * k * k, c.b + (f.b - c.b) * k * k); else C.setXYZ(i, c.r, c.g, c.b);
    });
    P.needsUpdate = Q.needsUpdate = C.needsUpdate = true;
  }
}

const X = new THREE.Vector3(1, 0, 0), Yv = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), dq = new THREE.Quaternion();
const clamp = THREE.MathUtils.clamp, FLOAT = 2.05;

export class Plane {
  constructor(scene) {
    const group = this.group = new THREE.Group(); scene.add(group); this.built = {}; this.setType('falcon');
    this.pos = group.position; this.q = group.quaternion; this.vel = new THREE.Vector3();
    this.fwd = new THREE.Vector3(); this.right = new THREE.Vector3(); this.up = new THREE.Vector3();
    this.trails = [new Trail(scene), new Trail(scene)]; this.puffs = new Puffs(scene);
    this.rate = { p: 0, r: 0, y: 0 }; this.throttle = 0.6; this.speed = 100; this.onWater = false; this.ground = -30; this.safe = []; this.tick = 0; this.lost = { L: false, R: false }; this.events = []; this.grace = 0; this.odd = false; this.from = new THREE.Vector3();
    this.reset(new THREE.Vector3(0, 200, 0), 0);
  }
  axes() { this.fwd.set(0, 0, -1).applyQuaternion(this.q); this.right.copy(X).applyQuaternion(this.q); this.up.copy(Yv).applyQuaternion(this.q); }
  model(id) { const b = this.built[id] ??= CRAFT[id].build(); b.parts ??= [...b.group.children]; return b; }
  setType(id) {
    const b = this.model(id), was = this.spec;
    this.type = id; this.spec = CRAFT[id]; this.group.clear(); this.group.add(...b.parts); this.prop = b.prop; this.flame = b.flame; this.spins = b.spins; this.trails?.forEach((t) => t.clear());
    this.ammo = this.spec.missiles || 0; if (this.lost) this.repair(); if (!was || !this.pos) return;
    if (this.spec.boat !== was.boat || (this.onWater && !this.spec.water)) { const p = this.pos.clone(); if (!this.spec.boat) p.y = Math.max(p.y, 0) + 80; this.reset(p, this.heading(), this.spec.boat ? 14 : 90); }
  }
  // Найближча вода навколо точки — для морських дронів
  water(p) {
    const ok = (x, z) => heightAt(x, z) < -1.4 && !hitSolid(new THREE.Vector3(x - 12, 0.6, z), new THREE.Vector3(x + 12, 0.6, z), false);
    for (let r = 0; r < 9000; r += r < 600 ? 60 : 240) for (let i = 0, n = r ? 10 : 1; i < n; i++) { const a = i / n * 6.283 + r, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (ok(x, z)) return p.set(x, 0, z); }
    return p.set(-1500, 0, -400);
  }
  repair() { this.lost.L = this.lost.R = false; this.group.children.forEach((o) => (o.visible = true)); }
  damaged() { return this.lost.L || this.lost.R; }
  reset(p, heading, speed = 105) {
    if (this.spec.boat) { p = this.water(p.clone()); speed = Math.min(speed, 14); }
    this.repair(); this.hit = null; this.grace = 0; this.from.copy(p);
    this.pos.copy(p); this.q.setFromAxisAngle(Yv, -heading); this.speed = speed; this.throttle = this.spec.boat ? 0.3 : 0.55; this.onWater = !!this.spec.boat; this.ammo = this.spec.missiles || 0; this.reload = 0;
    this.rate.p = this.rate.r = this.rate.y = 0; this.axes(); this.vel.copy(this.fwd).multiplyScalar(speed); this.trails.forEach((t) => t.clear()); this.safe.length = 0;
  }
  heading() { return Math.atan2(this.fwd.x, -this.fwd.z); }
  bank() { return Math.atan2(-this.right.y, this.up.y); }

  // Повертає null або причину аварії
  step(dt, inp) {
    const R = this.rate, k = Math.min(1, dt * 5);
    this.throttle = clamp(this.throttle + inp.thr * dt * 0.55, 0, 1);
    if (this.spec.boat) return this.stepBoat(dt, inp);
    if (this.ammo < (this.spec.missiles || 0) && (this.reload += dt) > 5) { this.reload = 0; this.ammo++; }
    const auth = clamp(this.speed / 70, 0.25, 1);
    R.p += (inp.pitch * this.spec.pitch * auth - R.p) * k; R.r += (inp.roll * this.spec.roll * auth - R.r) * k; R.y += (inp.yaw * 0.45 - R.y) * k;
    if (this.onWater) return this.stepWater(dt, inp);
    this.q.multiply(dq.setFromAxisAngle(X, R.p * dt)).multiply(dq.setFromAxisAngle(Z, -R.r * dt)).multiply(dq.setFromAxisAngle(Yv, -R.y * dt));
    this.axes();
    const bs = -this.right.y;                                    // крен → поворот
    this.q.premultiply(dq.setFromAxisAngle(Yv, -bs * dt * clamp(75 / Math.max(this.speed, 40), 0.3, 1.1)));
    if (this.up.y > 0) {                                         // м'яке самовирівнювання
      if (Math.abs(inp.roll) < 0.05) this.q.multiply(dq.setFromAxisAngle(Z, this.bank() * dt * 0.9));
      if (Math.abs(inp.pitch) < 0.05) this.q.multiply(dq.setFromAxisAngle(X, -this.fwd.y * dt * 0.45));
    }
    const side = (this.lost.R ? 1 : 0) - (this.lost.L ? 1 : 0), half = this.damaged();
    if (side) this.q.multiply(dq.setFromAxisAngle(Z, -side * 0.42 * auth * dt));    // без консолі літак валиться на бік
    const { min, top, stall, belly, span, stub, inner, wy } = this.spec, target = min + this.throttle * top * (half ? 0.76 : 1);
    this.speed += ((target - this.speed) * 0.42 - this.fwd.y * 17) * dt;
    this.speed = clamp(this.speed, Math.min(18, this.spec.min), this.spec.vmax || 300);
    if (this.speed < stall && this.fwd.y > -0.25) this.q.multiply(dq.setFromAxisAngle(X, -(stall - this.speed) * 0.05 * dt)); // звалювання
    this.q.normalize(); this.axes();
    const want = this.fwd.clone().multiplyScalar(this.speed); if (this.speed < stall + 2) want.y -= (stall + 2 - this.speed) * 0.7;
    if (this.lost.L && this.lost.R) want.y -= 7;
    this.vel.lerp(want, Math.min(1, dt * 3.6));
    const was = this.pos.clone(); this.pos.addScaledVector(this.vel, dt);
    if (this.pos.y > 3500) { this.pos.y = 3500; }

    this.ground = heightAt(this.pos.x, this.pos.z);
    let crash = null; const UP = new THREE.Vector3(0, 1, 0), at = (y) => new THREE.Vector3(this.pos.x, y, this.pos.z);
    this.grace -= dt;
    if (this.ground > 0.2 && this.pos.y < this.ground + belly) { crash = 'Зіткнення із землею'; this.hit = { point: at(this.ground), normal: UP, name: 'terrain' }; }
    else if (this.pos.y < (this.spec.water ? FLOAT : belly)) {
      if (this.spec.water && this.vel.y > -13 && this.up.y > 0.82 && this.fwd.y > -0.24 && this.speed < 135) { this.onWater = true; this.splash(26); this.pos.y = FLOAT; }
      else { crash = this.spec.water ? 'Занадто різке приводнення' : 'Падіння у воду'; this.hit = { point: at(0.2), normal: UP, name: '', water: true }; }
    }
    // Арка: щокроку, всім силуетом літака
    const ar = !crash && archSweep(this, was);
    if (ar && ar.side === 0) { crash = 'Удар в арку'; this.hit = ar; }
    else if (ar && this.grace <= 0) {
      const N = ar.side < 0 ? 'L' : 'R';
      if (this.lost[N] || inner >= span) { crash = 'Удар в арку'; this.hit = ar; }
      else { this.lost[N] = true; this.grace = 0.3; this.events.push({ side: ar.side, hit: ar }); this.rate.r += ar.side * 2.2; this.rate.y += ar.side * 1.1; this.speed *= 0.8; }
    }
    // Перешкоди перевіряємо кожен другий крок: корпус і обидва крила окремо
    if ((this.odd = !this.odd) && !crash && this.pos.y < 330) {
      const from = this.from, trees = this.pos.y < Math.max(0, this.ground) + 26, h = hitSolid(from, this.pos.clone().addScaledVector(this.fwd, this.spec.nose - 0.4), trees);
      if (h) { crash = h.name.startsWith('trees') ? 'Удар об дерево' : 'Зіткнення з перешкодою'; this.hit = h; }
      else if (this.grace <= 0) for (const s of [-1, 1]) {
        const N = s < 0 ? 'L' : 'R', off = (p, k) => p.clone().addScaledVector(this.right, s * k).addScaledVector(this.up, wy - 0.1), k = Math.max(0.15, (this.lost[N] ? stub : span) - Math.min(0.6, span * 0.12)), t = hitSolid(off(from, k), off(this.pos, k), trees);
        if (!t) continue;
        if (inner >= span) { crash = 'Зіткнення з перешкодою'; this.hit = t; break; }
        if (this.lost[N]) { crash = 'Крило не витримало другого удару'; this.hit = t; break; }
        this.lost[N] = true; this.grace = 0.45; this.events.push({ side: s, hit: t }); this.rate.r += s * 1.6; this.rate.y += s * 0.6; this.speed *= 0.86; break;
      }
    }
    if (this.odd) this.from.copy(this.pos);
    this.effects(dt); return crash;
  }
  stepWater(dt, inp) {
    this.axes();
    const h = this.heading() + (inp.yaw * 0.8 + inp.roll * 0.5) * dt * clamp(this.speed / 14, 0, 1);
    const target = this.throttle < 0.06 ? 0 : 8 + this.throttle * 88;
    this.speed += (target - this.speed) * dt * (target > this.speed ? 0.17 : 0.45); if (this.speed < 0.05) this.speed = 0;
    this.wp = (this.wp || 0) + ((inp.pitch > 0 ? 0.13 * clamp(this.speed / 40, 0, 1) : 0.01) - (this.wp || 0)) * dt * 2.5;
    const bob = performance.now() / 1000;
    this.q.setFromEuler(new THREE.Euler(this.wp + Math.sin(bob * 1.1) * 0.008, -h, Math.sin(bob * 0.8) * 0.012, 'YXZ')); this.axes();
    this.vel.set(Math.sin(h), 0, -Math.cos(h)).multiplyScalar(this.speed);
    const prev = this.pos.clone(); this.pos.addScaledVector(this.vel, dt); this.pos.y = FLOAT + Math.sin(bob * 1.4) * 0.06;
    this.ground = heightAt(this.pos.x, this.pos.z);
    if (this.speed > 7 && Math.random() < this.speed * dt * 1.6) this.splash(2);
    if (this.speed > 50 && inp.pitch > 0.1) { this.onWater = false; this.pos.y = FLOAT + 0.5; this.vel.y = 5; this.wp = 0; }
    let crash = null;
    if (this.ground > -0.3 && this.speed > 14) { crash = 'Викинуло на берег'; this.hit = { point: this.pos.clone().setY(this.ground), normal: new THREE.Vector3(0, 1, 0), name: 'terrain' }; } else if (this.ground > -0.3) { this.speed = 0; this.pos.copy(prev); }
    const h2 = this.speed > 2 && hitSolid(prev, this.pos.clone().addScaledVector(this.fwd, 5), false); if (h2) { if (this.speed > 12) { crash = 'Зіткнення з перешкодою'; this.hit = h2; } else { this.speed = 0; this.pos.copy(prev); } }
    if (this.speed < 1 && this.damaged()) { this.repair(); this.events.push({ repaired: true }); }
    this.from.copy(this.pos);
    this.effects(dt); return crash;
  }
  // Морський дрон: глісує по воді, повертає кермом, вибухає від удару на ходу
  stepBoat(dt, inp) {
    this.axes(); const S = this.spec, back = this.throttle < 0.02 && inp.thr < 0, target = back ? -5 : this.throttle * S.top;
    this.speed += (target - this.speed) * dt * (target > this.speed ? 0.42 : 0.6);
    this.turn = (this.turn || 0) + (clamp(inp.roll + inp.yaw, -1, 1) - (this.turn || 0)) * Math.min(1, dt * 4);
    const h = this.heading() + this.turn * dt * clamp(this.speed / 9, -0.5, 1) * clamp(26 / Math.max(this.speed, 20), 0.55, 1.1), k = clamp(this.speed / S.top, 0, 1), t = this.bt = (this.bt || 0) + dt * (1 + k * 2.4), chop = 0.25 + k;
    this.vel.set(Math.sin(h), 0, -Math.cos(h)).multiplyScalar(this.speed); const was = this.pos.clone(); this.pos.addScaledVector(this.vel, dt);
    this.pos.y = Math.sin(t * 2.1) * 0.05 * chop + Math.sin(t * 5.3) * 0.035 * k + k * 0.2;
    this.q.setFromEuler(new THREE.Euler(0.02 + Math.sin(k * Math.PI) * 0.09 + k * 0.045 + Math.sin(t * 3.1) * 0.02 * chop, -h, -this.turn * 0.3 * k + Math.sin(t * 1.3) * 0.02, 'YXZ')); this.axes();
    this.ground = heightAt(this.pos.x, this.pos.z); let crash = null;
    if (this.ground > -0.7) { if (this.speed > 13) { crash = 'Викинуло на берег'; this.hit = { point: this.pos.clone().setY(Math.max(0, this.ground)), normal: new THREE.Vector3(0, 1, 0), name: 'terrain' }; } else { this.speed = 0; this.throttle = 0; this.pos.copy(was); } }
    if (!crash && Math.abs(this.speed) > 0.3) for (const s of [0, -0.8, 0.8]) {
      const side = this.right.clone().setY(0).multiplyScalar(s * S.span), a = was.clone().add(side).setY(0.7), b = this.pos.clone().addScaledVector(this.vel, S.nose * (1 - Math.abs(s) * 0.45) / Math.max(1, Math.abs(this.speed))).add(side).setY(0.7), o = hitSolid(a, b, false);
      if (!o) continue; if (this.speed > 7) { crash = 'Удар'; this.hit = o; } else { this.speed *= -0.3; this.pos.copy(was); } break;
    }
    if (this.speed > 5 && Math.random() < this.speed * dt * 2.2) for (const s of [-1, 1]) { const p = this.pos.clone().addScaledVector(this.fwd, S.nose * (0.1 + Math.random() * 0.4)).addScaledVector(this.right, s * S.span * 0.8); p.y = 0.25; this.puffs.add(p, this.right.clone().multiplyScalar(s * (2 + Math.random() * 4)).addScaledVector(this.vel, 0.45).setY(1 + Math.random() * 3.2 * k), 0.7, 0.45 + k * 0.4, 0.95); }
    if (this.speed > 3 && Math.random() < dt * 40) { const p = this.pos.clone().addScaledVector(this.fwd, -S.back); p.y = 0.2; this.puffs.add(p, this.vel.clone().multiplyScalar(0.3).setY(1 + k * 3.5), 0.9, 0.7 + k * 0.7, 0.95); }
    this.effects(dt); return crash;
  }
  splash(n) {
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const p = this.pos.clone().addScaledVector(this.right, s * 1.6).addScaledVector(this.fwd, 1 - Math.random() * 4); p.y = 0.3;
      this.puffs.add(p, this.right.clone().multiplyScalar(s * (2 + Math.random() * 5)).addScaledVector(this.vel, 0.25).setY(2 + Math.random() * 4 * Math.min(1, this.speed / 40)), 0.9, 0.8, 0.95);
    }
  }
  effects(dt) {
    if (this.prop) this.prop.rotation.z += dt * (18 + this.throttle * 40); if (this.spins) for (const [o, s] of this.spins) o.rotation.y += s * dt * (30 + this.throttle * 40);
    if (this.flame) this.flame.scale.set(1, 1, 0.25 + this.throttle * 1.5 * (0.88 + Math.random() * 0.24));
    this.puffs.update(dt);
    if (this.damaged() && Math.random() < dt * 26) for (const [N, s] of [['L', -1], ['R', 1]]) if (this.lost[N]) this.puffs.add(this.pos.clone().addScaledVector(this.right, s * this.spec.stub).addScaledVector(this.up, this.spec.wy), this.vel.clone().multiplyScalar(0.12), 1.5, 0.5, '#5a5d60', { g: -0.4, grow: 3, a: 0.45 });
    this.tick += dt;
    if (this.spec.boat) { if (this.tick > 0.08) { this.tick = 0; const p = this.pos.clone().addScaledVector(this.fwd, -this.spec.back * 0.8); p.y = 0.14; this.trails[0].push(p, clamp(this.speed / 60, 0, 0.5), this.right); } }
    else if (this.tick > 0.025) {
      this.tick = 0; const a = this.onWater ? 0 : clamp((Math.abs(this.bank()) - 0.55) * 0.9 + Math.max(0, this.rate.p) * 0.3 + (this.speed - 190) / 160, 0, 0.55);
      this.trails.forEach((t, i) => this.lost[i ? 'R' : 'L'] ? t.clear() : t.push(this.pos.clone().addScaledVector(this.right, (i ? 1 : -1) * this.spec.span).addScaledVector(this.up, this.spec.wy + 0.1).addScaledVector(this.fwd, -0.1), a));
    }
  }
}
