// Моделі та характеристики транспорту.
import * as THREE from 'three';

const YEL = '#ffc928', BLU = '#1c5fb0', WHT = '#f3f1ea', INK = '#1a2226';
export const mat = (c, o = {}) => new THREE.MeshPhongMaterial({ color: c, shininess: 70, specular: '#555', side: THREE.DoubleSide, ...o });

// Ліврея рахується у шейдері, тому межі фарби завжди чіткі
function paint(code) {
  const m = mat('#fff'), v = (c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; };
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 lv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nlv=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 lv;')
      .replace('#include <color_fragment>', `{vec3 yel=${v(YEL)},blu=${v(BLU)},wht=${v(WHT)},c;${code}diffuseColor.rgb=c;}`);
  };
  m.customProgramCacheKey = () => code; return m;
}
// Корпус із перерізів: [z, висота центру, півширина, піввисота]
function loft(secs, seg, e = 0.78) {
  const pos = [], idx = [];
  secs.forEach(([z, y, w, h]) => {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, s = Math.sin(a), k = Math.cos(a);
      const px = Math.sign(k) * Math.abs(k) ** e * w, py = Math.sign(s) * Math.abs(s) ** e * h;
      pos.push(px, y + py, z);
    }
  });
  const n = seg + 1;
  for (let j = 0; j < secs.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * n + i, b = a + n; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// Крило: профіль уздовж осі, span — список [відстань, хорда, зсув z, товщина, підйом]
function wing(span, vertical) {
  const prof = [[0, 0], [0.08, 0.6], [0.3, 1], [0.65, 0.6], [1, 0.03], [0.65, -0.25], [0.3, -0.4], [0.08, -0.35], [0, 0]], pos = [], idx = [], n = prof.length;
  span.forEach(([s, ch, z, th, up]) => prof.forEach(([u, v]) => { const y = v * th; pos.push(...(vertical ? [y, s, z + u * ch] : [s, up + y, z + u * ch])); }));
  for (let j = 0; j < span.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  for (const j of [0, span.length - 1]) for (let i = 1; i < n - 2; i++) idx.push(j * n, j * n + i, j * n + i + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const f = g.toNonIndexed(); f.computeVertexNormals(); return f;
}
function strut(a, b, r = 0.055) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 8), mat('#d7dbdc'));
  m.position.copy(A).add(B).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return m;
}

function buildSeaplane() {
  const g = new THREE.Group(), add = (geo, m, x = 0, y = 0, z = 0, part = 'body') => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.userData.part = part; g.add(o); return o; };
  const bar = (part, ...list) => list.forEach((o) => { o.userData.part = part; g.add(o); });
  add(loft([[-4.1, 0.05, 0.05, 0.05], [-4.05, 0.05, 0.5, 0.5], [-3.7, 0.05, 0.68, 0.68], [-2.7, 0.08, 0.72, 0.74], [-2.0, 0.2, 0.74, 0.86], [-1.3, 0.36, 0.76, 1.04], [0.6, 0.38, 0.76, 1.04], [1.6, 0.36, 0.66, 0.86], [3.2, 0.42, 0.4, 0.5], [5.2, 0.55, 0.14, 0.24], [5.5, 0.58, 0.02, 0.1]], 32),
    paint('float s=lv.y-.05*max(lv.z-1.,0.);c=lv.z<-3.55?yel:s<.12?blu:s<.32?yel:wht;'));
  // Скло кабіни
  const glass = mat('#16303d', { shininess: 160, specular: '#bfe3f5' });
  const ws = add(new THREE.PlaneGeometry(0.95, 0.74), glass, 0, 1.25, -1.7); ws.rotation.x = -1.12; ws.rotation.y = Math.PI; ws.rotation.order = 'YXZ';
  for (const s of [-1, 1]) for (const [z, w] of [[-0.95, 0.8], [0, 0.8], [0.9, 0.7]]) { const m = add(new THREE.PlaneGeometry(w, 0.5), glass, s * (z > 0.8 ? 0.735 : 0.775), 0.85, z); m.rotation.y = s * Math.PI / 2 - (z > 0.8 ? -s * 0.08 : 0); }
  // Крило з жовтими кінцями
  const floats = paint('c=lv.y>-1.72?yel:blu;'), W = mat(WHT), B = mat(BLU), Y = mat(YEL);
  for (const s of [-1, 1]) {
    const N = s < 0 ? 'L' : 'R';
    add(wing([[s * 4.4, 1.75, -1.35, 0.2, 1.62], [s * 5.9, 1.55, -1.25, 0.17, 1.69], [s * 6.25, 0.9, -0.85, 0.08, 1.75]]), Y, 0, 0, 0, 'tip' + N);
    add(wing([[0, 1.9, -1.45, 0.24, 1.42], [s * 4.4, 1.75, -1.35, 0.2, 1.62]]), B, 0, 0, 0, 'wing' + N);
    bar('wing' + N, strut([s * 0.7, -0.35, -0.7], [s * 3.1, 1.5, -0.75], 0.07), strut([s * 0.7, -0.35, 0.1], [s * 3.1, 1.5, 0], 0.05));
    // Поплавці
    add(loft([[-3.9, -1.62, 0.04, 0.05], [-3.5, -1.72, 0.26, 0.2], [-2.6, -1.8, 0.38, 0.33], [-0.6, -1.84, 0.4, 0.38], [0.4, -1.82, 0.38, 0.36], [1.6, -1.72, 0.28, 0.24], [2.7, -1.6, 0.08, 0.1]], 20), floats, s * 1.45, 0, 0, 'float' + N);
    bar('float' + N, strut([s * 0.5, -0.5, -2], [s * 1.45, -1.5, -2.2]), strut([s * 0.5, -0.5, 0.5], [s * 1.45, -1.5, 0.7]), strut([s * 0.5, -0.5, -0.4], [s * 1.45, -1.5, -2.1], 0.04));
  }
  bar('floatL', strut([-1.45, -1.62, -2], [1.45, -1.62, -2]), strut([-1.45, -1.62, 0.6], [1.45, -1.62, 0.6]));
  add(wing([[-2.1, 0.75, 4.55, 0.07, 0.72], [0, 1.15, 4.25, 0.1, 0.68], [2.1, 0.75, 4.55, 0.07, 0.72]]), W, 0, 0, 0, 'tail');
  add(wing([[0.6, 1.7, 3.75, 0.09, 0], [2.15, 0.95, 4.75, 0.07, 0]], true), B, 0, 0, 0, 'tail');
  add(wing([[2.0, 1.02, 4.68, 0.075, 0], [2.45, 0.75, 4.95, 0.05, 0]], true), Y, 0, 0, 0, 'tail');
  // Двигун і гвинт
  add(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 20).rotateX(Math.PI / 2), mat(INK), 0, 0.05, -4.07);
  add(new THREE.ConeGeometry(0.2, 0.55, 18).rotateX(-Math.PI / 2), Y, 0, 0.05, -4.35);
  const prop = new THREE.Group(); prop.position.set(0, 0.05, -4.25);
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.35, 0.04), mat(INK)); b.position.y = 0.68; const h = new THREE.Group(); h.add(b); h.rotation.z = i * 2.094; prop.add(h); }
  const disc = new THREE.Mesh(new THREE.RingGeometry(0.25, 1.38, 40), new THREE.MeshBasicMaterial({ color: '#dfe6e8', transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
  prop.add(disc); prop.userData.part = 'prop'; g.add(prop);
  // Навігаційні вогні
  const lamp = (c, x, y, z) => add(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshBasicMaterial({ color: c }), x, y, z, x < 0 ? 'tipL' : x > 0 ? 'tipR' : 'tail');
  lamp('#ff3a2a', -6.25, 1.76, -0.5); lamp('#38ff7a', 6.25, 1.76, -0.5); lamp('#ffffff', 0, 0.6, 5.52);
  g.traverse((o) => { if (o.isMesh && o !== disc) o.castShadow = true; });
  return { group: g, prop };
}

// Безпілотник за зображеннями: пряме крило, дві балки, хвіст «дашком», штовхальний гвинт. Розмах 6 м
function buildDrone() {
  const g = new THREE.Group(), add = (geo, m, x = 0, y = 0, z = 0, part = 'body') => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.userData.part = part; g.add(o); return o; };
  const G = mat('#a3aba1', { shininess: 90, specular: '#777' }), C = mat('#15181a', { shininess: 30 }), E = mat('#2a2e33'), A = mat('#c9ced1', { shininess: 160, specular: '#fff' }), S = mat('#8f978e'), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const tube = (a, b, r, m, part, r2 = r) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), o = add(new THREE.CylinderGeometry(r2, r, p.distanceTo(q), 14), m, 0, 0, 0, part); o.position.copy(p).add(q).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize()); return o; };
  // Фюзеляж: округлий ніс, далі короб із заокругленими ребрами
  add(loft([[-1.42, -0.13, 0.01, 0.01], [-1.405, -0.13, 0.07, 0.08], [-1.35, -0.13, 0.13, 0.15], [-1.24, -0.13, 0.185, 0.205], [-1.08, -0.13, 0.215, 0.235], [-0.85, -0.13, 0.225, 0.245], [0.3, -0.13, 0.225, 0.245], [0.56, -0.11, 0.21, 0.22], [0.62, -0.1, 0.19, 0.2], [0.625, -0.1, 0.01, 0.01]], 36, 0.42), G);
  // Верхній гребінь зі скошеним переднім краєм
  { const h = new THREE.Shape(); h.moveTo(-1.02, 0); h.lineTo(-0.86, 0.1); h.lineTo(-0.28, 0.13); h.lineTo(-0.28, 0); h.closePath(); const e = new THREE.ExtrudeGeometry(h, { depth: 0.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }); e.translate(0, 0, -0.1).rotateY(-Math.PI / 2); add(e, G, 0, 0.09, 0); }
  for (const s of [-1, 1]) {
    const N = s < 0 ? 'L' : 'R';
    add(wing([[0, 0.67, -0.33, 0.066, 0.16], [s * 1.9, 0.67, -0.33, 0.066, 0.16]]), G, 0, 0, 0, 'wing' + N);
    add(wing([[s * 1.9, 0.67, -0.33, 0.066, 0.16], [s * 2.93, 0.67, -0.33, 0.066, 0.16], [s * 3, 0.6, -0.29, 0.03, 0.16]]), G, 0, 0, 0, 'tip' + N);
    add(box(1.0, 0.006, 0.012), S, s * 2.35, 0.196, 0.2, 'tip' + N);
    // Хвостові балки: вуглепластик зі світлими муфтами
    tube([s * 0.88, 0.07, -0.44], [s * 0.88, 0.05, 2.08], 0.031, C, 'tail'); tube([s * 0.88, 0.07, -0.47], [s * 0.88, 0.07, -0.3], 0.042, G, 'tail'); tube([s * 0.88, 0.065, 0.3], [s * 0.88, 0.065, 0.44], 0.04, S, 'tail'); tube([s * 0.88, 0.05, 1.66], [s * 0.88, 0.05, 2.12], 0.04, A, 'tail');
    add(wing([[0, 0.46, 1.79, 0.038, 0.55], [s * 1.25, 0.46, 1.79, 0.038, -0.17], [s * 1.28, 0.42, 1.81, 0.02, -0.187]]), G, 0, 0, 0, 'tail');
    const horn = add(box(0.012, 0.09, 0.03), C, s * 0.72, 0.21, 2.12, 'tail'); horn.rotation.z = -s * 0.52; tube([s * 0.72, 0.24, 2.12], [s * 0.72, 0.2, 1.94], 0.007, C, 'tail');
    // Люки, вентиляційні щілини, замки крила
    for (const [y, z] of [[-0.05, -1.0], [-0.22, -1.0], [-0.06, 0.42]]) add(box(0.012, 0.035, 0.1), C, s * 0.224, y, z);
    for (const z of [-0.36, 0.33]) add(box(0.03, 0.06, 0.05), C, s * 0.23, 0.07, z);
    // Глушники лежать поверх крила
    tube([s * 0.085, 0.31, -0.2], [s * 0.085, 0.31, 0.62], 0.047, A); tube([s * 0.085, 0.31, -0.23], [s * 0.085, 0.31, -0.2], 0.047, A, 'body', 0.03); tube([s * 0.085, 0.31, 0.62], [s * 0.085, 0.31, 0.7], 0.03, A, 'body', 0.022); tube([s * 0.085, 0.31, 0.69], [s * 0.19, 0.06, 0.79], 0.022, A);
    // Циліндри двигуна з ребрами охолодження
    tube([s * 0.06, -0.08, 0.76], [s * 0.27, -0.08, 0.76], 0.062, E); for (let i = 0; i < 5; i++) tube([s * (0.11 + i * 0.032), -0.08, 0.76], [s * (0.122 + i * 0.032), -0.08, 0.76], 0.085, C);
  }
  add(new THREE.CylinderGeometry(0.1, 0.12, 0.26, 14).rotateX(Math.PI / 2), E, 0, -0.08, 0.76); add(box(0.24, 0.24, 0.03), C, 0, -0.08, 0.64); tube([0, -0.18, 0.76], [0, -0.36, 0.76], 0.045, C);
  const prop = new THREE.Group(); prop.position.set(0, -0.08, 0.95); prop.userData.part = 'prop'; const wood = mat('#a5541f', { shininess: 80 });
  for (const s of [0, 1]) { const b = new THREE.Mesh(wing([[0.03, 0.05, -0.025, 0.018, 0], [0.2, 0.085, -0.045, 0.014, 0], [0.4, 0.07, -0.035, 0.009, 0], [0.49, 0.03, -0.015, 0.004, 0]]), wood), h = new THREE.Group(); b.rotation.x = 0.95; h.add(b); h.rotation.z = s * Math.PI; prop.add(h); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.09, 12).rotateX(Math.PI / 2), A); prop.add(hub);
  const disc = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.5, 40), new THREE.MeshBasicMaterial({ color: '#d9b591', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })); prop.add(disc); g.add(prop);
  g.traverse((o) => { if (o.isMesh && o !== disc) o.castShadow = true; });
  return { group: g, prop };
}

// Реактивний апарат за зображеннями: сигара з рожевим носом, коротке крило, двигун у гондолі над хвостом. Довжина 7,4 м
function buildJet() {
  const g = new THREE.Group(), add = (geo, m, x = 0, y = 0, z = 0, part = 'body') => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.userData.part = part; g.add(o); return o; };
  const v = (c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; }, line = (z) => `if(abs(lv.z-(${z}))<.009)c*=.55;`;
  const skin = paint(`c=lv.z<-2.15?${v('#d8387f')}:${v('#7f8990')};${line('-2.15')}${line('-.75')}${line('1.15')}${line('2.45')}`); skin.shininess = 120; skin.specular.set('#8a8f94');
  const G = mat('#7f8990', { shininess: 120, specular: '#8a8f94' }), D = mat('#6a747b', { shininess: 90 }), C = mat('#0d1012', { shininess: 20 }), M = mat('#4b4743', { shininess: 140, specular: '#aaa' });
  // Фюзеляж: загострений ніс, циліндр, звужена корма
  const body = [], R = 0.4; for (let i = 0; i <= 12; i++) { const t = i / 12, k = Math.max(0.012, R * Math.pow(Math.sin(t * Math.PI / 2), 0.86)); body.push([-4 + t * 2.1, 0, k, k]); }
  add(loft([...body, [-0.75, 0, R, R], [1.15, 0, R, R], [2.1, 0.01, 0.385, 0.385], [2.9, 0.04, 0.31, 0.31], [3.35, 0.06, 0.23, 0.23], [3.36, 0.06, 0.01, 0.01]], 40, 1), skin);
  // Гондола двигуна: порожнистий повітрозабірник, корпус, сопло
  const Y = 0.79, tube = (p, m, part = 'body') => add(new THREE.LatheGeometry(p.map(([q, z]) => new THREE.Vector2(q, z)), 36).rotateX(Math.PI / 2), m, 0, Y, 0, part);
  tube([[0.235, 1.72], [0.225, 1.42], [0.25, 1.34], [0.275, 1.345], [0.305, 1.42], [0.33, 1.75], [0.335, 2.3], [0.3, 2.9], [0.24, 3.3]], G);
  tube([[0.01, 1.74], [0.235, 1.72], [0.224, 1.43]], C); tube([[0.24, 3.3], [0.19, 3.56], [0.17, 3.56], [0.165, 3.3], [0.01, 3.28]], M);
  // Пілон між гондолою і корпусом
  { const h = new THREE.Shape(); h.moveTo(1.5, 0.3); h.lineTo(1.72, 0.56); h.lineTo(3.2, 0.62); h.lineTo(3.3, 0.2); h.closePath(); const e = new THREE.ExtrudeGeometry(h, { depth: 0.18, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }); e.translate(0, 0, -0.09).rotateY(-Math.PI / 2); add(e, G); }
  for (const s of [-1, 1]) {
    const N = s < 0 ? 'L' : 'R';
    add(wing([[s * 0.3, 0.98, -0.42, 0.07, -0.06], [s * 1.05, 0.84, -0.26, 0.055, -0.06]]), G, 0, 0, 0, 'wing' + N);
    add(wing([[s * 1.05, 0.84, -0.26, 0.055, -0.06], [s * 1.74, 0.71, -0.11, 0.042, -0.06], [s * 1.8, 0.6, -0.05, 0.02, -0.06]]), G, 0, 0, 0, 'tip' + N);
    add(new THREE.BoxGeometry(0.62, 0.006, 0.012), C, s * 1.36, -0.03, 0.42, 'tip' + N);
    // Похилі кілі під кормою, бокові гребені, люки
    add(wing([[s * 0.2, 0.86, 2.3, 0.05, -0.12], [s * 0.86, 0.52, 2.78, 0.032, -0.82], [s * 0.89, 0.42, 2.84, 0.015, -0.85]]), D, 0, 0, 0, 'tail');
    add(wing([[s * 0.3, 1.0, 2.2, 0.035, 0.1], [s * 0.78, 0.42, 2.85, 0.02, 0.14]]), G, 0, 0, 0, 'tail');
    for (const z of [-1.5, 0.95]) add(new THREE.BoxGeometry(0.012, 0.1, 0.24), D, s * 0.398, 0.05, z);
  }
  // Лопатки компресора за повітрозабірником
  const prop = new THREE.Group(); prop.position.set(0, Y, 1.62); prop.userData.part = 'prop';
  for (let i = 0; i < 14; i++) { const h = new THREE.Group(), b = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.15, 0.008), M); b.position.y = 0.14; b.rotation.y = 0.6; h.add(b); h.rotation.z = i * Math.PI / 7; prop.add(h); }
  prop.add(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 18).rotateX(-Math.PI / 2), M)); g.add(prop);
  // Струмінь із сопла: довжина залежить від газу
  const flame = add(new THREE.ConeGeometry(0.15, 1, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: '#ff9a45', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, Y, 3.5, 'flame');
  g.traverse((o) => { if (o.isMesh && o !== flame) o.castShadow = true; });
  return { group: g, prop, flame };
}


// ---------- Спільне для ракет ----------
const hex = (c) => { const k = new THREE.Color(c); return `vec3(${k.r.toFixed(4)},${k.g.toFixed(4)},${k.b.toFixed(4)})`; };
export function kit() {
  const g = new THREE.Group(), add = (geo, m, x = 0, y = 0, z = 0, part = 'body') => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.userData.part = part; g.add(o); return o; };
  const tube = (a, b, r, m, part, r2 = r, n = 14) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), o = add(new THREE.CylinderGeometry(r2, r, p.distanceTo(q), n), m, 0, 0, 0, part); o.position.copy(p).add(q).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.sub(p).normalize()); return o; };
  const box = (w, h, d, m, x, y, z, part) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, part);
  return { g, add, tube, box, done(prop, more = {}) { g.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; }); return { group: g, prop, ...more }; } };
}
const glowMat = () => new THREE.MeshBasicMaterial({ color: '#ff9a45', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const flameAt = (k, r, y, z) => k.add(new THREE.ConeGeometry(r, 1, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5), glowMat(), 0, y, z, 'flame');
const revolve = (p, x = 0, y = 0) => { const g = new THREE.LatheGeometry(p.map(([q, z]) => new THREE.Vector2(q, z)), 32); g.rotateX(Math.PI / 2); g.translate(x, y, 0); return g; };

// Ракета за параметрами: профіль корпусу, кольори, набори площин [кути, корінь, розмах, хорда, хорда кінця, стріла, z, товщина, колір]
function rocket(o) {
  const k = kit(), { len: L, r: R } = o, z0 = -L / 2, z1 = L / 2, sec = [], N = 12;
  for (let i = 0; i <= N; i++) { const t = i / N, e = o.blunt ? Math.sqrt(1 - (1 - t) ** 2) : Math.sin(t * Math.PI / 2) ** 0.85; sec.push([z0 + t * o.nose, 0, Math.max(0.012, R * e * (o.taper || 1)), Math.max(0.012, R * e * (o.taper || 1) * (o.flat || 1))]); }
  sec.push([z1 - (o.tail || 0.6), 0, R, R * (o.flat || 1)], [z1, 0, R * (o.boat || 0.75), R * (o.boat || 0.75) * (o.flat || 1)], [z1 + 0.01, 0, 0.01, 0.01]);
  const skin = paint(`c=lv.z<${(z0 + (o.tip || 0)).toFixed(3)}?${hex(o.tipCol || o.col)}:${hex(o.col)};` + (o.lines || []).map((z) => `if(abs(lv.z-(${z.toFixed(3)}))<.009)c*=.5;`).join('')); skin.shininess = o.shine || 90; skin.specular.set(o.spec || '#777');
  k.add(loft(sec, 36, o.square || 1), skin);
  const D = mat('#1a1c1e', { shininess: 30 }), M = mat('#4b4743', { shininess: 140, specular: '#aaa' });
  for (const [angs, root, span, ch, tip, sweep, z, th, col, y = 0] of o.fins) { const m = mat(col || o.col, { shininess: 80, specular: '#666' }); for (const a of angs) { const f = k.add(wing([[root, ch, z, th, 0], [span * 0.97, tip, z + sweep, th * 0.6, 0], [span, tip * 0.8, z + sweep + tip * 0.15, th * 0.2, 0]]), m, 0, y, 0, z > L * 0.12 ? 'tail' : Math.cos(a) < 0 ? 'wingL' : 'wingR'); f.rotation.z = a; } }
  for (const [x, y, z, w, h, d, c] of o.boxes || []) k.box(w, h, d, mat(c), x, y, z);
  const prop = new THREE.Group(); prop.userData.part = 'prop'; prop.position.z = z1; k.g.add(prop); let flame;
  if (o.pod) {                       // двигун у гондолі
    const { y, z, l, r, col, lip } = o.pod;
    k.add(revolve([[r * 0.72, z + 0.02], [r * 0.86, z - 0.03], [r, z + 0.1], [r * 1.05, z + l * 0.45], [r * 0.7, z + l]], 0, y), mat(col || o.col, { shininess: 90 })); k.add(revolve([[0.01, z + 0.06], [r * 0.74, z + 0.02]], 0, y), D); k.add(revolve([[r * 0.7, z + l], [r * 0.5, z + l + 0.14], [0.01, z + l]], 0, y), M);
    if (lip) for (const q of [z, z + l * 0.93]) { const t = k.add(new THREE.TorusGeometry(r * 0.88, 0.022, 8, 28), mat(lip), 0, y, q); t.userData.part = 'body'; }
    k.box(0.09, Math.max(0.05, y - R * 0.6), l * 0.55, mat(o.col), 0, y / 2 + R * 0.25, z + l * 0.5); flame = flameAt(k, r * 0.5, y, z + l + 0.1);
  } else { k.tube([0, 0, z1 - 0.05], [0, 0, z1 + 0.16], R * 0.46, M, 'body', R * 0.56); flame = flameAt(k, R * 0.5, 0, z1 + 0.14); }
  o.more?.(k, D, M);
  return k.done(prop, { flame });
}
const X4 = [0.785, 2.356, 3.927, 5.498], P2 = [0, Math.PI];
const ROCKETS = {
  neptunL: () => rocket({ len: 7.4, r: 0.27, nose: 0.75, blunt: true, col: '#e4e6e6', lines: [-2.6, -1.1, 0.9, 2.4], fins: [[X4, 0.2, 1.35, 0.62, 0.34, 0.55, -0.5, 0.05], [X4, 0.18, 0.72, 0.4, 0.22, 0.3, 2.95, 0.04]], boxes: [[0.27, 0.05, -2.95, 0.02, 0.09, 0.26, '#c7332a'], [-0.27, 0.05, -2.95, 0.02, 0.09, 0.26, '#c7332a'], [0, -0.3, 0.9, 0.26, 0.16, 0.9, '#d5d8d8']] }),
  neptun: () => rocket({ len: 5.4, r: 0.28, nose: 0.75, blunt: true, col: '#e8641c', spec: '#c98', lines: [-1.7, -0.5, 1.5], fins: [[X4, 0.2, 1.05, 0.78, 0.42, 0.42, -0.45, 0.06], [X4, 0.2, 0.66, 0.42, 0.24, 0.24, 1.2, 0.05], [X4, 0.2, 0.62, 0.36, 0.22, 0.2, 2.15, 0.05]], boxes: [[0.28, 0.05, -1.55, 0.02, 0.09, 0.2, '#a51f1c'], [-0.28, 0.05, -1.55, 0.02, 0.09, 0.2, '#a51f1c'], [0, -0.3, 0.4, 0.26, 0.16, 0.8, '#c95414']] }),
  peklo: () => rocket({ len: 4.8, r: 0.24, nose: 1.0, col: '#b9bdbf', lines: [-1.3, 0.3, 1.5], fins: [[P2, 0.16, 1.15, 0.52, 0.34, 0.22, -0.35, 0.05, null, -0.12], [[0.35, Math.PI - 0.35], 0.15, 0.62, 0.42, 0.26, 0.24, 1.75, 0.04], [[Math.PI / 2], 0.15, 0.7, 0.5, 0.28, 0.34, 1.7, 0.04]], pod: { y: 0.42, z: 0.55, l: 0.82, r: 0.14, col: '#8b8f92', lip: '#c4302b' } }),
  palianytsia: () => rocket({ len: 4.9, r: 0.3, nose: 1.25, flat: 0.78, square: 0.62, col: '#24272a', spec: '#555', lines: [-1.2, 1.1], fins: [[P2, 0.2, 1.4, 0.7, 0.32, 0.62, -0.35, 0.05], [[0.8, Math.PI - 0.8], 0.15, 0.95, 0.55, 0.3, 0.5, 1.6, 0.045]], boxes: [[0, -0.27, 0.9, 0.3, 0.16, 0.7, '#1b1d1f']] }),
  sapsan: () => rocket({ len: 7.2, r: 0.46, nose: 5.0, taper: 0.93, tail: 0.9, boat: 0.94, col: '#6a6b35', spec: '#776', lines: [-1.5, 0.6, 1.4, 2.6], fins: [[X4, 0.35, 0.86, 0.75, 0.42, 0.28, 2.7, 0.07, '#5a5b2c']] }),
  ruta: () => rocket({ len: 4.4, r: 0.25, nose: 0.6, blunt: true, col: '#c3c8cb', tip: 0.62, tipCol: '#e7e7e2', shine: 170, spec: '#fff', lines: [-1.0, 0.5, 1.3], fins: [[P2, 0.02, 1.5, 0.36, 0.26, 0.55, -0.55, 0.05, '#1f2225', 0.27], [X4, 0.18, 0.66, 0.42, 0.26, 0.26, 1.6, 0.045, '#1f2225']], boxes: [[0, -0.27, 0.5, 0.3, 0.14, 0.7, '#25282b'], [0, 0.27, -0.42, 0.24, 0.07, 0.4, '#1f2225']] }),
  trembita: () => rocket({ len: 3.8, r: 0.25, nose: 0.75, square: 0.7, tip: 0.72, tipCol: '#e9e9e4', col: '#737b86', lines: [-0.6, 0.9], fins: [[P2, 0.2, 0.95, 0.5, 0.44, 0.05, -0.35, 0.05, '#e3b521', -0.1], [P2, 0.2, 0.6, 0.36, 0.32, 0.04, 1.4, 0.04, '#e3b521']],
    more(k, D) { k.tube([0, 0.44, -0.75], [0, 0.44, -0.15], 0.1, D, 'body', 0.17); k.tube([0, 0.44, -0.15], [0, 0.44, 0.15], 0.17, D, 'body', 0.09); k.tube([0, 0.44, 0.15], [0, 0.44, 1.9], 0.09, D); for (const z of [-0.2, 1.1]) k.box(0.05, 0.22, 0.12, D, 0, 0.31, z); k.box(0.1, 0.1, 0.3, mat('#e3b521'), 0, 0.27, 1.55); } }),
};

// F-16: зріз дельта-крила з напливами, повітрозабірник під носом, краплинний ліхтар. Довжина 15 м
function buildF16() {
  const k = kit(), U1 = mat('#8f999f', { shininess: 80, specular: '#666' }), D = mat('#6d777d', { shininess: 70 }), C = mat('#0d1012'), M = mat('#54504b', { shininess: 140, specular: '#aaa' }), W = mat('#e6e8e6');
  k.add(loft([[-7.3, -0.1, 0.02, 0.02], [-6.9, -0.08, 0.13, 0.13], [-6.2, -0.04, 0.29, 0.3], [-5.2, 0.05, 0.46, 0.48], [-4.2, 0.14, 0.56, 0.6], [-3, 0.16, 0.66, 0.68], [-1, 0.12, 0.8, 0.74], [2, 0.1, 0.86, 0.72], [4.6, 0.08, 0.76, 0.66], [6.2, 0.06, 0.6, 0.58], [6.7, 0.06, 0.55, 0.55]], 36, 0.86), paint(`c=lv.z<-5.75?${hex('#5d676d')}:lv.y<-.1?${hex('#a3adb2')}:${hex('#7d888e')};if(abs(lv.z+5.75)<.02||abs(lv.z+2.2)<.012||abs(lv.z-1.4)<.012||abs(lv.z-4.4)<.012)c*=.6;`));
  k.tube([0, -0.1, -7.95], [0, -0.1, -7.2], 0.012, C, 'body', 0.03);
  // Повітрозабірник під фюзеляжем
  k.add(loft([[-3.05, -0.98, 0.5, 0.3], [-2.4, -0.96, 0.56, 0.36], [-0.8, -0.78, 0.6, 0.42], [1.6, -0.45, 0.5, 0.4], [3, -0.25, 0.3, 0.3]], 28, 0.8), U1); const im = k.add(new THREE.CircleGeometry(1, 28), C, 0, -0.98, -3.06); im.scale.set(0.44, 0.25, 1); im.rotation.y = Math.PI;
  // Ліхтар кабіни
  k.add(loft([[-5.0, 0.42, 0.02, 0.02], [-4.6, 0.56, 0.26, 0.24], [-3.9, 0.68, 0.37, 0.42], [-3.2, 0.72, 0.38, 0.44], [-2.5, 0.68, 0.3, 0.32], [-1.8, 0.62, 0.05, 0.1]], 24, 1), mat('#3a3420', { shininess: 200, specular: '#ffe9b0' })); k.add(loft([[-2.7, 0.55, 0.3, 0.34], [-1.6, 0.5, 0.28, 0.38], [1, 0.5, 0.25, 0.32], [4.2, 0.45, 0.2, 0.25]], 18, 0.9), U1);
  k.add(revolve([[0.56, 6.6], [0.54, 7], [0.42, 7.55], [0.36, 7.55], [0.4, 6.9], [0.01, 6.8]], 0, 0.06), M);
  for (const s of [-1, 1]) {
    const N = s < 0 ? 'L' : 'R';
    k.add(wing([[s * 0.45, 3.6, -3.9, 0.05, 0.12], [s * 0.95, 2.4, -2.0, 0.06, 0.1], [s * 1.1, 1.6, -1.2, 0.06, 0.1]]), U1);
    k.add(wing([[s * 0.6, 4.95, -1.55, 0.15, 0.08], [s * 3.1, 2.95, 0.55, 0.1, 0.08]]), D, 0, 0, 0, 'wing' + N); k.add(wing([[s * 3.1, 2.95, 0.55, 0.1, 0.08], [s * 4.75, 1.62, 1.95, 0.06, 0.08]]), D, 0, 0, 0, 'tip' + N);
    k.add(wing([[s * 0.55, 1.9, 4.85, 0.07, 0], [s * 2.8, 0.75, 6.35, 0.04, -0.12]]), D, 0, 0, 0, 'tail'); const v = k.add(wing([[0, 1.0, 4.1, 0.04, 0], [0.75, 0.6, 4.45, 0.03, 0]]), D, s * 0.45, -0.45, 0, 'tail'); v.rotation.z = s < 0 ? -2.0 : -1.14;
    for (const [x, y, z, pt] of [[4.82, 0.08, 1.4, 'tip'], [3.0, -0.42, 0.4, 'wing'], [2.05, -0.44, -0.1, 'wing']]) { k.tube([s * x, y, z], [s * x, y, z + 2.5], 0.085, W, pt + N); k.add(new THREE.ConeGeometry(0.085, 0.4, 12).rotateX(-Math.PI / 2), C, s * x, y, z - 0.2, pt + N); for (const a of [0, Math.PI / 2]) { const f = k.box(0.5, 0.015, 0.25, W, s * x, y, z + 2.3, pt + N); f.rotation.z = a + 0.78; } if (pt === 'wing') k.box(0.06, 0.4, 1.3, U1, s * x, -0.17, z + 1.2, pt + N); }
    k.box(0.02, 0.28, 0.75, mat('#2a6fc4'), s * 0.075, 2.35, 5.95, 'tail'); k.box(0.02, 0.28, 0.75, mat('#f3c62f'), s * 0.075, 2.07, 5.9, 'tail');
  }
  k.add(wing([[0.45, 3.6, 2.6, 0.09, 0], [1.0, 2.55, 3.7, 0.08, 0], [3.05, 1.15, 5.65, 0.05, 0]], true), D, 0, 0, 0, 'tail');
  const prop = new THREE.Group(); prop.userData.part = 'prop'; prop.position.set(0, 0.06, 6.8); k.g.add(prop);
  return k.done(prop, { flame: flameAt(k, 0.42, 0.06, 7.45) });
}

// ---------- Дрони ----------
function buildFPV() {
  const k = kit(), C = mat('#23262a', { shininess: 40 }), B = mat('#1f86d8', { shininess: 60 }), G = mat('#3f7a52'), O = mat('#c08a35', { shininess: 70 }), W = mat('#e8e6df'), P = mat('#6d747a', { shininess: 60 }), spins = [];
  k.box(0.22, 0.02, 0.95, C, 0, 0, 0); k.box(0.22, 0.02, 0.8, C, 0, 0.14, 0); for (const x of [-0.09, 0.09]) for (const z of [-0.34, 0, 0.34]) k.tube([x, 0, z], [x, 0.14, z], 0.012, mat('#b9372e'));
  k.box(0.25, 0.26, 0.5, B, 0, 0.29, -0.04); k.box(0.27, 0.28, 0.09, C, 0, 0.29, -0.04); k.box(0.12, 0.1, 0.1, C, 0, 0.08, -0.5); k.tube([0, 0.08, -0.55], [0, 0.08, -0.62], 0.035, mat('#0b0d10', { shininess: 200, specular: '#9cf' }));
  k.add(loft([[-0.82, -0.2, 0.03, 0.03], [-0.76, -0.2, 0.045, 0.045], [-0.5, -0.2, 0.075, 0.075], [-0.2, -0.2, 0.125, 0.125], [0.2, -0.2, 0.135, 0.135], [0.5, -0.2, 0.1, 0.1], [0.66, -0.2, 0.05, 0.05]], 24, 1), O); k.tube([0, -0.2, -0.9], [0, -0.2, -0.8], 0.032, W);
  k.tube([0, 0.14, 0.42], [0, 0.46, 0.62], 0.012, C); k.tube([0, 0.46, 0.62], [0, 0.55, 0.64], 0.06, C);
  for (const s of [-1, 1]) {
    k.tube([s * 0.1, 0, -0.3], [s * 0.1, -0.42, -0.36], 0.012, C); k.tube([s * 0.1, 0, 0.3], [s * 0.1, -0.42, 0.36], 0.012, C); k.tube([s * 0.1, -0.42, -0.36], [s * 0.1, -0.42, 0.36], 0.012, C);
    for (const z of [-1, 1]) {
      k.tube([0, 0.01, z * 0.12], [s * 0.6, 0.01, z * 0.52], 0.03, C); k.tube([s * 0.6, -0.02, z * 0.52], [s * 0.6, 0.12, z * 0.52], 0.06, G); const h = new THREE.Group(); h.position.set(s * 0.6, 0.14, z * 0.52); h.userData.part = 'prop';
      for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.01, 0.055), P), q = new THREE.Group(); b.position.x = 0.17; b.rotation.x = 0.3; q.add(b); q.rotation.y = i * 2.094; h.add(q); }
      h.add(new THREE.Mesh(new THREE.CircleGeometry(0.34, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#cfd6da', transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }))); k.g.add(h); spins.push([h, s * z]);
    }
  }
  return k.done(null, { spins });
}
function pusher(k, x, y, z, r, col = '#1d2023') {
  const prop = new THREE.Group(), m = mat(col); prop.position.set(x, y, z); prop.userData.part = 'prop';
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(wing([[0.03, 0.09, -0.045, 0.02, 0], [r * 0.5, 0.12, -0.06, 0.014, 0], [r, 0.05, -0.025, 0.005, 0]]), m), h = new THREE.Group(); b.rotation.x = 0.95; h.add(b); h.rotation.z = i * 2.094; prop.add(h); }
  prop.add(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 14).rotateX(Math.PI / 2), m), new THREE.Mesh(new THREE.RingGeometry(0.08, r, 36), new THREE.MeshBasicMaterial({ color: '#dfe6e8', transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }))); k.g.add(prop); return prop;
}
function buildMid() {                 // білий корпус, хрестоподібне крило, камера під носом
  const k = kit(), W = mat('#dfe1df', { shininess: 80 }), D = mat('#15181a', { shininess: 160, specular: '#bbb' });
  k.add(loft([[-1.6, 0, 0.02, 0.02], [-1.55, 0, 0.09, 0.09], [-1.35, 0.01, 0.19, 0.18], [-0.9, 0.02, 0.25, 0.24], [0.1, 0.02, 0.24, 0.23], [1.0, 0.03, 0.17, 0.17], [1.6, 0.04, 0.11, 0.11], [1.66, 0.04, 0.02, 0.02]], 32, 0.85), W);
  k.add(new THREE.SphereGeometry(0.13, 20, 16), D, 0, -0.2, -1.28); k.tube([0, -0.12, -1.28], [0, -0.05, -1.28], 0.12, W);
  for (const [a, sp, ch, z] of [[0.3, 2.5, 0.42, -0.55], [Math.PI - 0.3, 2.5, 0.42, -0.55], [-0.3, 2.5, 0.42, -0.2], [Math.PI + 0.3, 2.5, 0.42, -0.2]]) { const f = k.add(wing([[0.12, ch, z, 0.05, 0], [sp * 0.95, ch * 0.72, z + 0.1, 0.03, 0], [sp, ch * 0.45, z + 0.18, 0.015, 0]]), W, 0, 0.02, 0, Math.cos(a) < 0 ? 'wingL' : 'wingR'); f.rotation.z = a; }
  for (const a of X4) { const f = k.add(wing([[0.08, 0.34, 1.1, 0.03, 0], [0.78, 0.2, 1.36, 0.015, 0]]), W, 0, 0.03, 0, 'tail'); f.rotation.z = a; } k.box(0.012, 0.05, 0.2, mat('#7fc832'), 0.13, 0.08, 1.35); k.box(0.012, 0.05, 0.2, mat('#7fc832'), -0.13, 0.08, 1.35);
  return k.done(pusher(k, 0, 0.04, 1.75, 0.36));
}
function buildDeep() {                // дві балки, хвіст перевернутою «П», колеса
  const k = kit(), W = mat('#d3d6d6', { shininess: 90, specular: '#888' }), D = mat('#1c1f22'), S = mat('#9aa1a4');
  k.add(loft([[-2.7, -0.08, 0.02, 0.02], [-2.6, -0.08, 0.12, 0.11], [-2.2, -0.04, 0.27, 0.25], [-1.4, 0.04, 0.4, 0.38], [-0.4, 0.08, 0.42, 0.42], [0.9, 0.1, 0.38, 0.4], [1.35, 0.1, 0.28, 0.32], [1.4, 0.1, 0.02, 0.02]], 32, 0.85), W); k.tube([0, -0.08, -3.2], [0, -0.08, -2.6], 0.012, D);
  for (const s of [-1, 1]) {
    const N = s < 0 ? 'L' : 'R'; k.add(wing([[s * 0.3, 0.95, -0.55, 0.1, 0.12], [s * 2.7, 0.7, -0.42, 0.07, 0.16]]), W, 0, 0, 0, 'wing' + N); k.add(wing([[s * 2.7, 0.7, -0.42, 0.07, 0.16], [s * 4.3, 0.5, -0.32, 0.045, 0.18]]), W, 0, 0, 0, 'tip' + N); k.add(wing([[-0.32, 0.3, -0.2, 0.03, 0], [0, 0.5, -0.32, 0.04, 0], [0.42, 0.26, -0.12, 0.02, 0]], true), W, s * 4.3, 0.18, 0, 'tip' + N);
    k.tube([s * 1.15, 0.12, 0], [s * 1.15, 0.12, 3.1], 0.055, W, 'tail'); const f = k.add(wing([[0, 0.55, 2.65, 0.05, 0], [0.95, 0.45, 3.05, 0.035, 0]], true), W, s * 1.15, 0.12, 0, 'tail'); f.rotation.z = s * 0.38; k.add(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 20).rotateZ(Math.PI / 2), D, s * 0.72, -0.72, 0.1); k.tube([s * 0.25, -0.2, 0], [s * 0.68, -0.7, 0.1], 0.035, S); k.box(0.02, 0.2, 0.3, D, s * 0.37, 0.12, 0.95);
  }
  k.add(wing([[-0.8, 0.45, 3.05, 0.035, 1.0], [0.8, 0.45, 3.05, 0.035, 1.0]]), W, 0, 0, 0, 'tail'); k.tube([0, -0.2, -1.9], [0, -0.72, -1.95], 0.03, S); k.add(new THREE.CylinderGeometry(0.15, 0.15, 0.08, 20).rotateZ(Math.PI / 2), D, 0, -0.74, -1.95); k.add(new THREE.SphereGeometry(0.13, 16, 12), D, 0, -0.32, -2.15);
  return k.done(pusher(k, 0, 0.12, 1.5, 0.72));
}

// ---------- Морські дрони: гранований корпус, [z, кіль, вилиця(ш, в), борт(ш, в), палуба(ш, в)] ----------
export function hull(st, mBottom, mSide, mDeck, k) {
  const strip = (i, j, m) => { const p = []; for (let n = 0; n < st.length - 1; n++) for (const s of [-1, 1]) { const P = (a, q) => { const [z, ky, cw, cy, bw, by, dw, dy] = st[a], v = [[0, ky], [cw, cy], [bw, by], [dw, dy], [0, dy + 0.02]][q]; return [s * v[0], v[1], z]; }; const a = P(n, i), b = P(n, j), c = P(n + 1, i), d = P(n + 1, j); s > 0 ? p.push(...a, ...b, ...c, ...b, ...d, ...c) : p.push(...a, ...c, ...b, ...b, ...c, ...d); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); k.add(g, m); };
  strip(0, 1, mBottom); strip(1, 2, mSide); strip(2, 3, mDeck); strip(3, 4, mDeck); const [z, ky, cw, cy, bw, by, dw, dy] = st[st.length - 1], h = new THREE.Shape(); h.moveTo(0, ky); for (const [x, y] of [[cw, cy], [bw, by], [dw, dy], [-dw, dy], [-bw, by], [-cw, cy]]) h.lineTo(x, y); k.add(new THREE.ShapeGeometry(h), mSide, 0, 0, z);
}
function decal(text, w, h, col) { const c = document.createElement('canvas'); c.width = 512; c.height = 96; const x = c.getContext('2d'); x.fillStyle = col; x.font = '800 78px "Fira Sans Extra Condensed","Arial Narrow",sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(text, 256, 52); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })); }
function buildMagura() {
  const k = kit(), H = mat('#5f6f7b', { shininess: 60 }), D = mat('#39454e'), K = mat('#141a20'), L = mat('#7b8a94', { shininess: 70 }), G = mat('#0c0f12', { shininess: 200, specular: '#9cf' });
  hull([[-3.6, 0.42, 0.02, 0.46, 0.05, 0.62, 0.03, 0.66], [-2.9, 0.02, 0.32, 0.3, 0.52, 0.56, 0.3, 0.72], [-1.8, -0.3, 0.68, 0.08, 0.86, 0.48, 0.5, 0.78], [-0.2, -0.42, 0.86, -0.02, 0.98, 0.42, 0.62, 0.82], [2, -0.42, 0.88, -0.04, 1.0, 0.38, 0.66, 0.74], [3.1, -0.4, 0.86, -0.04, 0.98, 0.36, 0.66, 0.66]], K, D, H, k);
  k.box(0.95, 0.1, 0.8, L, 0, 0.88, 0.35); k.box(0.85, 0.1, 0.6, L, 0, 0.84, 1.4); k.box(1.05, 0.04, 2.3, H, 0, 0.8, 0.9);
  k.tube([0, 0.78, -1.05], [0, 1.0, -1.05], 0.2, D, 'body', 0.15); k.tube([0, 1.0, -1.05], [0, 1.18, -1.05], 0.13, G); k.add(new THREE.SphereGeometry(0.14, 20, 14), G, 0, 1.2, -1.05); k.add(new THREE.SphereGeometry(0.1, 16, 10), D, 0, 0.72, -2.35);
  for (const s of [-1, 1]) { k.tube([s * 0.45, 0.76, -0.4], [s * 0.45, 0.86, -0.4], 0.03, K); k.box(0.05, 0.06, 0.4, K, s * 0.12, 0.68, -3.45); k.tube([s * 0.4, 0, 3.05], [s * 0.4, 0, 3.3], 0.16, K); const d = decal('MAGURA', 1.5, 0.28, '#e6edf0'); d.position.set(s * 0.86, 0.6, 0.3); d.rotation.set(-0.68, 0, 0); d.rotation.order = 'YXZ'; d.rotation.y = s * Math.PI / 2; d.position.x += s * 0.015; d.position.y += 0.02; d.userData.part = 'body'; k.g.add(d); }
  k.tube([0.5, 0.7, 2.6], [0.5, 1.7, 2.75], 0.012, K); k.tube([-0.5, 0.7, 2.6], [-0.5, 1.4, 2.75], 0.012, K);
  return k.done(null);
}
function buildKater() {
  const k = kit(), H = mat('#26343f', { shininess: 130, specular: '#7d93a3' }), D = mat('#33454f', { shininess: 130, specular: '#8aa' }), K = mat('#0f151a', { shininess: 60 }), G = mat('#0a0d10', { shininess: 220, specular: '#bfe3f5' });
  hull([[-4.6, 0.36, 0.02, 0.4, 0.04, 0.5, 0.02, 0.53], [-3.5, 0.0, 0.3, 0.22, 0.48, 0.46, 0.28, 0.6], [-2, -0.32, 0.66, 0.02, 0.84, 0.42, 0.55, 0.66], [0, -0.44, 0.88, -0.06, 1.02, 0.38, 0.72, 0.7], [2.6, -0.44, 0.94, -0.08, 1.06, 0.34, 0.78, 0.62], [3.7, -0.42, 0.92, -0.08, 1.04, 0.32, 0.76, 0.52]], K, H, D, k);
  k.add(loft([[-0.9, 0.66, 0.05, 0.03], [-0.2, 0.7, 0.42, 0.2], [0.6, 0.72, 0.52, 0.36], [1.5, 0.72, 0.5, 0.38], [2.0, 0.68, 0.42, 0.26], [2.05, 0.66, 0.02, 0.02]], 24, 0.7), H); k.add(loft([[-0.35, 0.82, 0.3, 0.09], [0.2, 0.92, 0.42, 0.13], [0.62, 1.0, 0.44, 0.09]], 20, 0.7), G);
  k.box(0.7, 0.03, 0.55, K, 0, 1.12, 1.35); for (const s of [-1, 1]) { k.tube([s * 0.45, 0.55, 2.7], [s * 0.55, 1.05, 2.95], 0.025, K); k.tube([s * 0.45, -0.02, 3.65], [s * 0.45, -0.02, 3.95], 0.17, K); k.box(0.03, 0.05, 5.4, mat('#4e6472'), s * 0.97, 0.4, 0.9); }
  k.tube([-0.55, 1.05, 2.95], [0.55, 1.05, 2.95], 0.025, K); k.tube([0.3, 1.05, 2.95], [0.3, 1.8, 3.05], 0.01, K);
  return k.done(null);
}

// Категорії та характеристики. power — ігровий рівень руйнувань від 1 до 4, не розрахунок
// Авіабомба, ніс у бік −Z
export function buildBomb() {
  const g = new THREE.Group(), c = mat('#4c5745'), y = mat('#ffc928'), add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; g.add(o); return o; };
  add(loft([[-0.62, 0, 0.01, 0.01], [-0.57, 0, 0.08, 0.08], [-0.42, 0, 0.15, 0.15], [-0.15, 0, 0.18, 0.18], [0.15, 0, 0.17, 0.17], [0.5, 0, 0.07, 0.07], [0.62, 0, 0.05, 0.05]], 18, 1), c); add(new THREE.CylinderGeometry(0.163, 0.157, 0.05, 18).rotateX(Math.PI / 2), y).position.z = -0.36;
  for (const a of [0.785, 2.356]) add(new THREE.BoxGeometry(0.44, 0.02, 0.26), c).rotation.z = a; g.children.slice(-2).forEach((o) => (o.position.z = 0.55));
  return g;
}

// «Потужний» за зображенням: синьо-жовта бочка, дощаті крила вгорі й унизу, стійки, чорний гвинт. Кабіна порожня
function buildPotuzhnyi() {
  const g = new THREE.Group(), R = 0.62, add = (geo, m, x = 0, y = 0, z = 0, part = 'body') => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.userData.part = part; o.castShadow = true; g.add(o); return o; };
  const wear = 'float n=fract(sin(dot(floor(lv.xz*vec2(9.,5.)+lv.y*7.),vec2(12.9,78.2)))*43758.5);';
  const steel = paint(wear + 'c=lv.y>-.06?vec3(.035,.2,.52):vec3(.72,.5,.015);c*=.9+.1*n;'), black = mat('#17191a', { shininess: 25 }), dark = mat('#101416', { shininess: 5 });
  const wood = (axis) => { const m = paint(`float u=${axis};float a=sin(u*46.+sin(lv.x*2.6)*2.2)*.5+.5,k=step(.965,fract(u*4.2+.5));c=mix(vec3(.62,.53,.4),vec3(.42,.34,.25),a*.55)*(1.-.6*k);`); m.shininess = 8; return m; }, plank = wood('lv.z');
  // Бочка: ціла спереду, виріз кабіни вгорі, ціле кільце ззаду
  const tube = (z0, z1, gap = 0, r = R, m = steel) => add(new THREE.CylinderGeometry(r, r, z1 - z0, 40, 1, true, Math.PI + gap / 2, Math.PI * 2 - gap).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2), m);
  tube(-1.15, 0.02); tube(0.02, 0.95, 1.9); tube(0.95, 1.2); tube(0.02, 0.95, 1.9, R - 0.03, dark);
  for (const z of [-1.15, -0.42, 0.95, 1.2]) add(new THREE.TorusGeometry(R + 0.004, z === -1.15 || z === 1.2 ? 0.028 : 0.018, 8, 44), z === -1.15 ? mat('#c9ced0') : steel, 0, 0, z);
  add(new THREE.CircleGeometry(R, 40), dark, 0, 0, 0.01); add(new THREE.CircleGeometry(R, 40), dark, 0, 0, 0.96); add(new THREE.CircleGeometry(R, 40), steel, 0, 0, 1.18);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.05, 0.95), black, s * Math.sin(0.95) * R, Math.cos(0.95) * R, 0.485);      // окантовка кабіни
  for (const [z, a] of [[0.02, 0], [0.95, 0]]) add(new THREE.TorusGeometry(R, 0.026, 6, 20, 1.9), black, 0, 0, z).rotation.z = Math.PI / 2 - 0.95 + a;
  add(new THREE.BoxGeometry(0.86, 0.07, 0.5), plank, 0, -0.2, 0.62); add(new THREE.BoxGeometry(0.8, 0.5, 0.06), plank, 0, 0.06, 0.9);          // лавка
  add(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8), black, 0, -0.05, 0.25).rotation.x = -0.25;
  // Біле дно спереду з пробками й іржею
  add(new THREE.CircleGeometry(R - 0.02, 40).rotateY(Math.PI), paint(wear + 'float d=length(lv.xy);c=vec3(.8,.82,.82)*(.93+.07*n);c*=1.-.14*smoothstep(.004,.0,abs(d-.5));c=mix(c,vec3(.45,.2,.07),smoothstep(.2,.05,length(lv.xy-vec2(.16,-.52)))*(.5+.5*n));'), 0, 0, -1.135);
  for (const [x, y, r] of [[-0.12, 0.45, 0.055], [0.13, -0.44, 0.075]]) { add(new THREE.CylinderGeometry(r, r, 0.05, 16).rotateX(Math.PI / 2), black, x, y, -1.16); add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.07, 6).rotateX(Math.PI / 2), mat('#a9b0b3'), x, y, -1.165); }
  // Крила з дощок і стійки
  for (const s of [-1, 1]) { const N = s < 0 ? 'L' : 'R', B = (x0, x1, y, part) => add(new THREE.BoxGeometry(x1 - x0, 0.055, 0.72).translate(s * (x0 + x1) / 2, 0, 0), plank, 0, y, -0.62, part + N);
    B(0, 1.5, R + 0.04, 'wing'); B(1.5, 2.7, R + 0.04, 'tip'); B(0, 1.5, -R - 0.04, 'wing'); B(1.5, 2.7, -R - 0.04, 'tip');
    for (const z of [-0.86, -0.38]) { const p = strut([s * 2.15, -R - 0.05, z], [s * 2.15, R + 0.05, z], 0.035); p.material = black; p.userData.part = 'tip' + N; g.add(p); }
    for (const y of [R + 0.08, -R - 0.02]) add(new THREE.BoxGeometry(0.09, 0.04, 0.76), black, s * 2.15, y, -0.62, 'tip' + N);
    add(new THREE.BoxGeometry(0.03, 0.065, 0.74), black, s * 2.7, -R - 0.04, -0.62, 'tip' + N);
    const b = buildBomb(); b.position.set(s * 0.95, -R - 0.3, -0.6); b.userData.part = 'wing' + N; b.traverse((o) => { o.userData.part ??= 'wing' + N; }); g.add(b); }
  // Гвинт: дві дошки навхрест
  const prop = new THREE.Group(); prop.position.set(0, 0, -1.27); prop.userData.part = 'prop'; const sh = new THREE.Shape([[-0.055, 0], [0.055, 0], [0.115, 0.86], [0.02, 0.93], [-0.1, 0.9]].map((p) => new THREE.Vector2(...p)));
  for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.045, bevelEnabled: false }), black); m.castShadow = true; m.rotation.z = i * Math.PI / 2 + 0.12; m.position.z = (i % 2) * 0.045 - 0.04; prop.add(m); }
  prop.add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 14).rotateX(Math.PI / 2), black));
  prop.add(new THREE.Mesh(new THREE.RingGeometry(0.15, 0.93, 40), new THREE.MeshBasicMaterial({ color: '#3b4144', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }))); g.add(prop);
  return { group: g, prop };
}

export const CATS = [['air', 'Літаки'], ['drone', 'Дрони'], ['rocket', 'Ракети'], ['sea', 'Морські дрони']];
// Характеристики транспорту. Розміри в метрах: по них рахуються зіткнення, сліди й камера
export const CRAFT = {
  falcon: { cat: 'air', power: 1, name: 'Гідролітак', text: 'Стійкий, сідає на воду', build: buildSeaplane, span: 6.2, inner: 3.7, stub: 4.3, wy: 1.6, wz: 0.7, nose: 4.4, back: 5.3, fin: 2.3, belly: 1.9, low: 1.8, body: 0.75, cam: 1, eye: [4.6, 1.1], min: 40, top: 165, stall: 44, roll: 2.3, pitch: 1.05, engine: 1, water: true, paint: ['#f3f1ea', '#1c5fb0', '#ffc928', '#2a3136'] },
  potuzhnyi: { cat: 'air', power: 2, name: 'Потужний', text: 'Скидає бомби', build: buildPotuzhnyi, span: 2.7, inner: 1.5, stub: 1.6, wy: 0, wz: 0.6, nose: 1.35, back: 1.2, fin: 0.7, belly: 1.05, low: 0.95, body: 0.62, cam: 0.6, eye: [1.5, 0.95], min: 24, top: 78, stall: 27, roll: 2.6, pitch: 1.2, engine: 1.7, missiles: 8, bombs: 3, water: false, paint: ['#1a63b8', '#d9b21c', '#b9a888', '#17191a'] },
  drone: { cat: 'drone', power: 2, name: 'Безпілотник', text: 'Малий і верткий', build: buildDrone, span: 3, inner: 1.7, stub: 1.95, wy: 0.18, wz: 0, nose: 1.45, back: 2.25, fin: 0.55, belly: 0.55, low: 0.4, body: 0.3, cam: 0.5, eye: [1.7, 0.15], min: 34, top: 140, stall: 36, roll: 3.0, pitch: 1.3, engine: 1.9, water: false, paint: ['#a3aba1', '#8f978e', '#15181a', '#a5541f'] },
  // vmax 263,9 м/с = 950 км/год
  jet: { cat: 'rocket', power: 4, name: 'Фламінго', text: 'До 950 км/⁠год', build: buildJet, span: 1.8, inner: 0.95, stub: 1.05, wy: -0.06, wz: -0.2, nose: 4, back: 3.5, fin: 1.1, belly: 0.9, low: 0.45, body: 0.4, cam: 0.62, eye: [4.3, 0.1], min: 60, top: 208, vmax: 263.9, stall: 52, roll: 2.7, pitch: 1.15, engine: 2.6, jet: true, water: false, paint: ['#7f8990', '#6a747b', '#d8387f', '#4b4743'] },
  f16: { cat: 'air', power: 2, name: 'F-16', text: 'Стріляє ракетами', build: buildF16, span: 4.9, inner: 2.8, stub: 3.1, wy: 0.08, wz: -1.6, nose: 7.3, back: 7.2, fin: 3, belly: 1.3, low: 1.2, body: 0.75, cam: 1.3, eye: [5.6, 0.95], min: 70, top: 268, vmax: 333.4, stall: 62, roll: 3.2, pitch: 1.25, engine: 2.2, jet: true, missiles: 6, water: false, paint: ['#8f999f', '#6d777d', '#e6e8e6', '#54504b'] },
  fpv: { cat: 'drone', power: 1, name: 'FPV-дрон', text: 'Крихітний і дуже верткий', build: buildFPV, span: 0.9, inner: 0.9, stub: 0.9, wy: 0.05, wz: 0, nose: 0.85, back: 0.65, fin: 0.4, belly: 0.5, low: 0.4, body: 0.2, cam: 0.24, eye: [0.75, 0.15], min: 10, top: 45, stall: 0, roll: 3.4, pitch: 1.7, engine: 3.2, water: false, paint: ['#23262a', '#1f86d8', '#c08a35', '#6d747a'] },
  mid: { cat: 'drone', power: 2, name: 'Мідлстрайк', text: 'Швидкий, крило хрестом', build: buildMid, span: 2.4, inner: 2.4, stub: 2.4, wy: 0, wz: 0.3, nose: 1.6, back: 1.8, fin: 0.7, belly: 0.6, low: 0.5, body: 0.25, cam: 0.42, eye: [1.7, 0.1], min: 25, top: 75, stall: 27, roll: 2.8, pitch: 1.3, engine: 2, water: false, paint: ['#dfe1df', '#c4c8c8', '#15181a', '#7fc832'] },
  deep: { cat: 'drone', power: 3, name: 'Діпстрайк', text: 'Великий і стійкий', build: buildDeep, span: 4.3, inner: 2.6, stub: 2.8, wy: 0.16, wz: 0.1, nose: 2.7, back: 3.4, fin: 1.1, belly: 0.95, low: 0.8, body: 0.42, cam: 0.72, eye: [2.9, 0.2], min: 30, top: 80, stall: 32, roll: 2.1, pitch: 1.0, engine: 1.4, water: false, paint: ['#d3d6d6', '#9aa1a4', '#1c1f22', '#b9bdbd'] },
  neptunL: { cat: 'rocket', power: 3, name: 'Довгий Нептун', text: 'До 900\u00a0км/\u2060год', build: ROCKETS.neptunL, span: 1.35, inner: 1.35, stub: 1.35, wy: 0, wz: 0, nose: 3.7, back: 3.7, fin: 0.6, belly: 0.9, low: 0.27, body: 0.27, cam: 0.64, eye: [4.0, 0.1], min: 55, top: 199, vmax: 250.0, stall: 48, roll: 2.7, pitch: 1.15, engine: 2.6, jet: true, water: false, paint: ['#e4e6e6', '#c5c8c8', '#c7332a', '#4b4743'] },
  peklo: { cat: 'rocket', power: 2, name: 'Пекло', text: 'До 700\u00a0км/\u2060год', build: ROCKETS.peklo, span: 1.15, inner: 1.15, stub: 1.15, wy: 0, wz: 0, nose: 2.4, back: 2.4, fin: 0.6, belly: 0.6, low: 0.24, body: 0.24, cam: 0.42, eye: [2.6999999999999997, 0.1], min: 55, top: 143, vmax: 194.4, stall: 48, roll: 2.7, pitch: 1.15, engine: 2.6, jet: true, water: false, paint: ['#b9bdbf', '#8b8f92', '#c4302b', '#4b4743'] },
  palianytsia: { cat: 'rocket', power: 2, name: 'Паляниця', text: 'До 900\u00a0км/\u2060год', build: ROCKETS.palianytsia, span: 1.4, inner: 1.4, stub: 1.4, wy: 0, wz: 0, nose: 2.45, back: 2.45, fin: 0.6, belly: 0.6, low: 0.3, body: 0.3, cam: 0.43, eye: [2.75, 0.1], min: 55, top: 199, vmax: 250.0, stall: 48, roll: 2.7, pitch: 1.15, engine: 2.6, jet: true, water: false, paint: ['#24272a', '#33373a', '#1b1d1f', '#4b4743'] },
  sapsan: { cat: 'rocket', power: 4, name: 'Сапсан', text: 'До 2000\u00a0км/\u2060год', build: ROCKETS.sapsan, span: 0.8, inner: 0.8, stub: 0.8, wy: 0, wz: 0, nose: 3.6, back: 3.6, fin: 0.6, belly: 0.8, low: 0.46, body: 0.46, cam: 0.63, eye: [3.9, 0.1], min: 55, top: 505, vmax: 555.6, stall: 48, roll: 2.7, pitch: 1.15, engine: 2.6, jet: true, water: false, paint: ['#6a6b35', '#5a5b2c', '#7b7c45', '#4b4743'] },
  neptun: { cat: 'rocket', power: 3, name: 'Нептун', text: 'До 900\u00a0км/\u2060год', build: ROCKETS.neptun, span: 1.05, inner: 1.05, stub: 1.05, wy: 0, wz: 0, nose: 2.7, back: 2.7, fin: 0.6, belly: 0.8, low: 0.28, body: 0.28, cam: 0.47, eye: [3.0, 0.1], min: 55, top: 199, vmax: 250.0, stall: 48, roll: 2.7, pitch: 1.15, engine: 2.6, jet: true, water: false, paint: ['#e8641c', '#c95414', '#a51f1c', '#4b4743'] },
  ruta: { cat: 'rocket', power: 2, name: 'Рута', text: 'До 800\u00a0км/\u2060год', build: ROCKETS.ruta, span: 1.5, inner: 1.5, stub: 1.5, wy: 0, wz: 0, nose: 2.2, back: 2.2, fin: 0.6, belly: 0.6, low: 0.25, body: 0.25, cam: 0.38, eye: [2.5, 0.1], min: 55, top: 171, vmax: 222.2, stall: 48, roll: 2.7, pitch: 1.15, engine: 2.6, jet: true, water: false, paint: ['#c3c8cb', '#1f2225', '#e7e7e2', '#4b4743'] },
  trembita: { cat: 'rocket', power: 1, name: 'Трембіта', text: 'До 400\u00a0км/\u2060год', build: ROCKETS.trembita, span: 0.95, inner: 0.95, stub: 0.95, wy: 0, wz: 0, nose: 1.9, back: 1.9, fin: 0.6, belly: 0.6, low: 0.25, body: 0.25, cam: 0.33, eye: [2.1999999999999997, 0.1], min: 35, top: 80, vmax: 111.1, stall: 30, roll: 2.7, pitch: 1.15, engine: 2.6, jet: true, water: false, paint: ['#737b86', '#e3b521', '#e9e9e4', '#1a1c1e'] },
  magura: { cat: 'sea', power: 3, name: 'Магура', text: 'Маневрений, до 150\u00a0км/\u2060год', build: buildMagura, boat: true, span: 1, inner: 1, stub: 1, wy: 0.4, wz: 0, nose: 3.6, back: 3.2, fin: 1, belly: 0.4, low: 0.4, body: 0.6, cam: 0.72, eye: [0.9, 1.5], min: 0, top: 42, stall: 0, roll: 1, pitch: 0, engine: 1.25, water: false, paint: ['#5f6f7b', '#39454e', '#7b8a94', '#141a20'] },
  kater: { cat: 'sea', power: 4, name: 'Катер-дрон', text: 'Важчий, до 190\u00a0км/\u2060год', build: buildKater, boat: true, span: 1.05, inner: 1.05, stub: 1.05, wy: 0.4, wz: 0, nose: 4.6, back: 4.199999999999999, fin: 1, belly: 0.4, low: 0.4, body: 0.6, cam: 0.72, eye: [0.9, 1.5], min: 0, top: 53, stall: 0, roll: 1, pitch: 0, engine: 1.25, water: false, paint: ['#26343f', '#33454f', '#0f151a', '#4e6472'] },
};

