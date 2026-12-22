// Світ: рельєф, вода, небо, хмари, світло та зіткнення.
import * as THREE from 'three';
import { GLTFLoader } from '../lib/GLTFLoader.js';
import { MeshoptDecoder } from '../lib/meshopt_decoder.module.js';

// Час доби: кольори неба, світла та води.
export const TIMES = {
  day: { name: 'День', sun: [-0.55, 0.62, 0.5], top: '#2f74b8', hor: '#bcd7e4', sunCol: '#fff1d6', sunI: 3.1, sky: '#cfe4f5', gnd: '#86795a', hemi: 1.5, deep: '#0c4256', cloud: '#ffffff', shade: '#a9bccb', night: 0, fog: 0.000036 },
  sunset: { name: 'Захід', sun: [-0.9, 0.13, -0.32], top: '#3c4f86', hor: '#f0a878', sunCol: '#ffb070', sunI: 3.2, sky: '#b9a6c4', gnd: '#6b4f45', hemi: 1.15, deep: '#143f52', cloud: '#ffd9bd', shade: '#a77f92', night: 0.35, fog: 0.00004 },
  night: { name: 'Ніч', sun: [0.45, 0.5, -0.6], top: '#060d1f', hor: '#223650', sunCol: '#a9c3ff', sunI: 0.75, sky: '#4c678f', gnd: '#1d2530', hemi: 0.75, deep: '#071c2b', cloud: '#4b5d7c', shade: '#1d2a42', night: 1, fog: 0.000042 },
};

export const U = {
  time: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() },
  top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, deep: { value: new THREE.Color() },
  cloud: { value: new THREE.Color() }, shade: { value: new THREE.Color() }, night: { value: 0 }, fogD: { value: 0.00004 }, waves: { value: null },
};

export const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#bcd7e4', 0.00004);
const hemi = new THREE.HemisphereLight('#fff', '#555', 1);
export const sun = new THREE.DirectionalLight('#fff', 3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 10, far: 3000 });
sun.shadow.normalBias = 1.2; sun.shadow.bias = -0.0012;
scene.add(hemi, sun, sun.target);

const NOISE = `
float hash(vec2 p){p=mod(p,289.);p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.03+17.;a*=.5;}return s;}`;
const SKY = `uniform vec3 top,hor,sunCol,sunDir;
vec3 skyCol(vec3 d){float h=max(d.y,0.);vec3 c=mix(hor,top,1.-exp(-h*4.2));
 float s=max(dot(d,sunDir),0.);return c+sunCol*(pow(s,6.)*.10+pow(s,60.)*.22);}`;

// Небо
const sky = new THREE.Mesh(new THREE.SphereGeometry(60000, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: U,
  vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 d;uniform float time,night;uniform vec3 cloud;${NOISE}${SKY}
  void main(){vec3 n=normalize(d);vec3 c=skyCol(n);float s=dot(n,sunDir);
   c+=sunCol*smoothstep(.99965,.9998,s)*mix(6.,1.6,night);
   if(n.y>.0){vec2 p=n.xz/(n.y+.12);float f=smoothstep(.5,.85,fbm(p*1.3+time*.004));
    c=mix(c,cloud,f*.5*smoothstep(.02,.25,n.y));
    if(night>.5){vec2 g=n.xz/(1.+n.y)*170.;vec2 i=floor(g);float r=hash(i);vec2 o=fract(g)-.5;
     c+=vec3(.9,.95,1.)*step(.975,r)*smoothstep(.16,.0,length(o))*(1.-f)*smoothstep(.03,.3,n.y);}}
   gl_FragColor=vec4(c,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`,
}));
sky.renderOrder = -10; sky.frustumCulled = false;
scene.add(sky);

// Вода: велика площина, що рухається за камерою; хвилі рахуються у світових координатах
const waterMat = new THREE.ShaderMaterial({
  transparent: true, uniforms: U,
  vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
  fragmentShader: `varying vec3 w;uniform float time,fogD,night;uniform vec3 deep;uniform sampler2D waves;${NOISE}${SKY}
  vec2 wv(vec2 p){return texture2D(waves,p).xy*2.-1.;}
  void main(){vec3 V=cameraPosition-w;float dist=length(V);V/=dist;
   vec2 p=w.xz;float t=time;
   vec2 n=wv(p/34.+vec2(t*.021,t*.013))*.55+wv(p.yx/91.-vec2(t*.011,-t*.016))*.6+wv(p/420.+vec2(t*.003))*.55+wv(p.yx/2300.)*.3;
   n*=mix(1.,.25,smoothstep(300.,9000.,dist));
   vec3 N=normalize(vec3(n.x*.25,1.,n.y*.25));
   float F=.03+.97*pow(1.-max(dot(N,V),0.),5.);F=min(F,.75);
   vec3 R=reflect(-V,N);R.y=abs(R.y);
   float big=fbm(p/900.);vec3 body=deep*(.75+.55*big);
   vec3 c=mix(body,skyCol(R),F);
   float s=max(dot(R,sunDir),0.);c+=sunCol*(pow(s,420.)*3.+pow(s,60.)*.16)*mix(1.,.45,night);
   float cap=smoothstep(.62,.86,wv(p/61.+vec2(t*.01,0.)).x*.5+.5+(big-.5)*.5)*smoothstep(1800.,200.,dist);
   c=mix(c,vec3(.75,.85,.88)*(1.-night*.8),cap*.22);
   float f=1.-exp(-fogD*fogD*dist*dist);c=mix(c,hor,f);
   gl_FragColor=vec4(c,mix(mix(.72,1.,F),1.,smoothstep(500.,9000.,dist)));
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`,
});
const water = new THREE.Mesh(new THREE.PlaneGeometry(150000, 150000, 8, 8).rotateX(-Math.PI / 2), waterMat);
water.frustumCulled = false; water.renderOrder = 1;
const bed = new THREE.Mesh(water.geometry, new THREE.MeshBasicMaterial({ color: '#0c4256' }));
bed.position.y = -31; bed.frustumCulled = false;
scene.add(water, bed);

// Об'ємні хмари з м'яких спрайтів
function makeClouds() {
  let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const off = [], par = [];
  for (let i = 0; i < 75; i++) {
    const x = -24000 + R() * 56000, z = -24000 + R() * 50000, y = 1000 + R() * 900, size = 260 + R() * 420, n = 7 + (R() * 7 | 0);
    for (let k = 0; k < n; k++) {
      const a = R() * 6.28, r = Math.sqrt(R()) * size * 1.5;
      off.push(x + Math.cos(a) * r, y + R() * size * 0.35, z + Math.sin(a) * r * 0.7);
      par.push(size * (0.6 + R() * 0.7), R() * 6.28, 0.5 + R() * 0.5);
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.index = new THREE.PlaneGeometry(2, 2).index;
  g.setAttribute('position', new THREE.PlaneGeometry(2, 2).attributes.position);
  g.setAttribute('off', new THREE.InstancedBufferAttribute(new Float32Array(off), 3));
  g.setAttribute('par', new THREE.InstancedBufferAttribute(new Float32Array(par), 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: U,
    vertexShader: `attribute vec3 off,par;varying vec2 u;varying float d,r,a;void main(){u=position.xy;r=par.y;a=par.z;
     vec4 p=viewMatrix*vec4(off,1.);d=length(p.xyz);p.xy+=position.xy*vec2(1.25,.72)*par.x;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `varying vec2 u;varying float d,r,a;uniform vec3 cloud,shade,hor;uniform float fogD;${NOISE}
     void main(){float l=length(u);float n=fbm(u*2.2+r*9.);float k=smoothstep(1.,.15,l+(n-.5)*.9);
      vec3 c=mix(shade,cloud,smoothstep(-.7,.5,u.y+n*.6-.2));c=mix(c,hor,1.-exp(-fogD*fogD*d*d));
      float o=k*.55*a*smoothstep(60.,700.,d)*smoothstep(34000.,16000.,d);if(o<.004)discard;gl_FragColor=vec4(c,o);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
     }`,
  }));
  m.frustumCulled = false; m.renderOrder = 3;
  return m;
}
scene.add(makeClouds());

// ---------- Модель протоки ----------
const chunks = [];           // {mesh, c, r, far}
const ground = new Map();    // клітинка → меші рельєфу
const solids = new Map();    // клітинка → меші перешкод
const CELL = 512;
const FAR = { rails: 3500, catenary: 3500, lamps: 5000, trees: 8500, traffic: 4500, village: 15000, town: 20000, roads: 14000, rocks: 6000, piers: 18000, bridge: 40000, buoys: 5000, barges: 14000, wakes: 9000, ships: 20000, port: 18000, industry: 18000, fort: 20000 };
const SOLID = /^(trees|town_(fac|roof|concrete)|village_(fac|roof)|bridge_(concrete|road|rail|steel)|piers|port|ships|industry|barges_barge)/;
const mats = new Map();

// Пробоїни: xyz — центр, w — радіус; окремо радіус кіптяви
const HN = 20, holes = Array.from({ length: HN }, () => new THREE.Vector4(0, -999, 0, 0)), soot = new Array(HN).fill(0);
const HU = { holes: { value: holes }, soot: { value: soot }, holeN: { value: 0 } }; let holeI = 0;
const holeId = new Array(HN).fill(0); let holeUid = 0;
export function moveHole(h, p) { if (h && holeId[h.i] === h.id) { holes[h.i].x = p.x; holes[h.i].y = p.y; holes[h.i].z = p.z; } }   // пробоїна рухається разом із судном
export function addHole(p, r, s) { const tag = { i: holeI, id: ++holeUid }; holeId[holeI] = holeUid; holes[holeI].set(p.x, p.y, p.z, r); soot[holeI] = s; holeI = (holeI + 1) % HN; HU.holeN.value = Math.min(HN, HU.holeN.value + 1); return tag; }
export function clearHoles() { holes.forEach((h) => h.set(0, -999, 0, 0)); soot.fill(0); holeI = 0; HU.holeN.value = 0; }
// Вирізи у мосту: повернутий прямокутник (x, z, напрям), півдовжина, півширина, діапазон висот
export const CN = 24, CR = 4;               // перші CR — для прогонів під арками, решта по колу
const cutA = Array.from({ length: CN }, () => new THREE.Vector4()), cutB = Array.from({ length: CN }, () => new THREE.Vector4(0, 0, 0, 0)); let cutI = CR;
Object.assign(HU, { cutA: { value: cutA }, cutB: { value: cutB }, cutN: { value: 0 } });
export function addCut(c) { cutA[cutI].set(c.x, c.z, c.dx, c.dz); cutB[cutI].set(c.hl, c.hw, c.y0, c.y1); HU.cutN.value = Math.max(HU.cutN.value, cutI + 1); cutI = cutI + 1 < CN ? cutI + 1 : CR; }
export function setCut(i, c) { cutA[i].set(c.x, c.z, c.dx, c.dz); cutB[i].set(c.hl, c.hw, c.y0, c.y1); HU.cutN.value = Math.max(HU.cutN.value, CR); }
export function clearCuts() { cutB.forEach((b) => b.set(0, 0, 0, 0)); cutI = CR; HU.cutN.value = 0; }
export function inCut(p) { return cutB.some((b, i) => { if (!b.x || p.y < b.z || p.y > b.w) return false; const a = cutA[i], x = p.x - a.x, z = p.z - a.y; return Math.abs(x * a.z + z * a.w) < b.x && Math.abs(x * a.w - z * a.z) < b.y; }); }
export const baseMaterial = (name) => { const m = mats.get(name); return m ? { map: m.map, color: m.color.clone() } : { color: new THREE.Color('#555') }; };
export function breakable(m, key) {
  const whole = key === 'terrain' || key.startsWith('arch');
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s) => {
    before(s); Object.assign(s.uniforms, HU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 hp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nhp=(modelMatrix*\n#ifdef USE_INSTANCING\ninstanceMatrix*\n#endif\nvec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 hp;uniform vec4 cutA[${CN}];uniform vec4 cutB[${CN}];uniform int cutN;uniform vec4 holes[${HN}];uniform float soot[${HN}];uniform int holeN;
      float hh(vec3 p){p=fract(mod(p,97.)*vec3(.1031,.1130,.1375));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      ${whole ? '' : `for(int i=0;i<cutN;i++){vec4 b=cutB[i];vec2 q=hp.xz-cutA[i].xy,d=cutA[i].zw;float j=hh(floor(hp*1.9))*1.1;
        if(abs(dot(q,d))<b.x-j*.6&&abs(q.x*d.y-q.y*d.x)<b.y&&hp.y>b.z+j&&hp.y<b.w)discard;}`}
      if(holeN>0){float ch=0.,ins=0.;for(int i=0;i<holeN;i++){vec4 h=holes[i];float d=distance(hp,h.xyz);if(d>30.)continue;
        float n=hh(floor(hp*1.7))*.6+hh(floor(hp*4.1))*.4;
        ${whole ? '' : 'if(h.w>0.&&d<h.w*(.72+.42*n))discard;ins=max(ins,step(d,h.w*5.));'}
        ch=max(ch,smoothstep(h.w+soot[i],h.w*.8+soot[i]*.2,d+n*1.6)*step(.1,soot[i]));}
        ${whole ? '' : 'if(!gl_FrontFacing)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.05,.045),ins);'}
        diffuseColor.rgb*=1.-.86*ch;}`);
  };
  m.customProgramCacheKey = () => 'break-' + key;
  return m;
}

function material(src, name) {
  const key = src.name + (name.startsWith('terrain') ? '#t' : /^(lamps|traffic)_(white|yellow|glass)/.test(name) ? '#lamp' : '');
  if (mats.has(key)) return mats.get(key);
  const p = { color: src.color, map: src.map, side: THREE.DoubleSide, name: src.name };
  let m = new THREE.MeshLambertMaterial(p);
  if (/^(steel|white|glass|hull)$/.test(src.name)) m = new THREE.MeshPhongMaterial({ ...p, shininess: 60, specular: '#444' });
  if (src.map) src.map.anisotropy = 8;
  if (name.startsWith('terrain')) {
    m.onBeforeCompile = (s) => {
      s.uniforms.deep = U.deep;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 wp;uniform vec3 deep;${NOISE}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          {float dd=length(wp-cameraPosition);mat2 R=mat2(.8,.6,-.6,.8);vec2 q=R*wp.xz;float a=fbm(wp.xz*.045),b=fbm(q*.31),c=fbm(R*q*1.4);
          float k=mix(1.,.66+.62*a,smoothstep(6000.,600.,dd))*mix(1.,.7+.62*b,smoothstep(1500.,150.,dd));k*=mix(1.,.72+.58*c,smoothstep(260.,30.,dd));diffuseColor.rgb*=k*1.08;}`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>
          if(wp.y<0.)gl_FragColor.rgb=mix(deep*.8,gl_FragColor.rgb*vec3(.55,.9,.95),exp(wp.y*.42));`);
    };
  }
  if (/^fac/.test(src.name)) {
    m.onBeforeCompile = (s) => {
      s.uniforms.night = U.night;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float night;')
        .replace('#include <emissivemap_fragment>', `{vec3 q=texture2D(map,vMapUv).rgb;totalEmissiveRadiance+=vec3(1.,.5,.16)*step(q.r*1.12,q.b)*smoothstep(.12,.2,q.b)*night*night*.95;}`);
    };
  }
  breakable(m, name.startsWith('terrain') ? 'terrain' : /^fac/.test(src.name) ? 'fac' : 'solid');
  mats.set(key, m);
  return m;
}

function cells(map, box, mesh) {
  for (let x = Math.floor(box.min.x / CELL); x <= Math.floor(box.max.x / CELL); x++)
    for (let z = Math.floor(box.min.z / CELL); z <= Math.floor(box.max.z / CELL); z++) {
      const k = x + ',' + z; if (!map.has(k)) map.set(k, []); map.get(k).push(mesh);
    }
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
loader.register((parser) => { parser.textureLoader = new THREE.TextureLoader(); return { name: 'img-textures' }; });

async function fetchBytes(url, size, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' ' + res.status);
  if (!res.body) return res.arrayBuffer();
  const rd = res.body.getReader(), parts = []; let n = 0;
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    parts.push(value); n += value.length; onProgress?.(Math.min(1, n / size));
  }
  return new Blob(parts).arrayBuffer();
}

// Файл — звичайний glTF із геометрією в base64; збираємо з нього двійковий GLB у пам'яті
function toGLB(j) {
  const s = atob(j.buffers[0].uri.split(',')[1]), bin = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
  delete j.buffers[0].uri;
  let t = new TextEncoder().encode(JSON.stringify(j)); const n = Math.ceil(t.length / 4) * 4, out = new Uint8Array(28 + n + bin.length), v = new DataView(out.buffer);
  out.fill(32, 20, 20 + n); out.set(t, 20); out.set(bin, 28 + n);
  [0x46546c67, 2, out.length, n, 0x4e4f534a].forEach((x, i) => v.setUint32(i * 4, x, true));
  v.setUint32(20 + n, bin.length, true); v.setUint32(24 + n, 0x004e4942, true);
  return out.buffer;
}

export async function loadPart(url, size, onProgress) {
  const buf = toGLB(JSON.parse(new TextDecoder().decode(await fetchBytes(url, size, onProgress))));
  const g = (await loader.parseAsync(buf, '')).scene;
  g.updateMatrixWorld(true);
  const list = []; g.traverse((o) => o.isMesh && list.push(o));
  for (const m of list) {
    if (m.name.startsWith('arch')) { m.removeFromParent(); m.geometry.dispose(); continue; }   // замість неї — арка з bridge.js
    const name = m.name, kind = name.split('_')[0];
    m.material = material(m.material, name);
    m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere();
    const box = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld);
    m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false;
    m.receiveShadow = kind !== 'trees';
    m.castShadow = /^(town|village|trees|bridge|arch|piers|port|industry|ships|fort)/.test(kind);
    if (kind === 'wakes') { m.position.y += 0.25; m.updateMatrix(); m.matrixWorld.copy(m.matrix); m.renderOrder = 2; m.material.transparent = true; m.material.opacity = 0.75; m.material.depthWrite = false; }
    if (kind === 'terrain') cells(ground, box, m);
    if (SOLID.test(name)) cells(solids, box, m);
    const c = box.getCenter(new THREE.Vector3());
    chunks.push({ m, c, r: box.getSize(new THREE.Vector3()).length() / 2, far: FAR[kind] || 60000 });
  }
  scene.add(g);
}

// Забирає меші зі сцени, щоб зібрати з них рухомі тіла
export function takeMeshes(re) {
  const out = []; for (let i = chunks.length - 1; i >= 0; i--) if (re.test(chunks[i].m.name)) { out.push(chunks[i].m); chunks.splice(i, 1); }
  for (const [k, l] of solids) solids.set(k, l.filter((m) => !re.test(m.name))); out.forEach((m) => m.removeFromParent()); return out;
}
export function putSolid(m, far) {
  const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()); m.geometry.computeBoundingSphere(); cells(solids, box.expandByScalar(12), m); chunks.push({ m, c, r: box.getSize(new THREE.Vector3()).length() / 2, far });
}

export function cullChunks(pos, scale) {
  for (const k of chunks) {
    const dx = k.c.x - pos.x, dy = k.c.y - pos.y, dz = k.c.z - pos.z, d = k.far * scale + k.r;
    k.m.visible = dx * dx + dy * dy + dz * dz < d * d;
  }
}

// ---------- Висота землі та зіткнення ----------
const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), O = new THREE.Vector3(), D = new THREE.Vector3();
export function heightAt(x, z) {
  const list = ground.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
  if (!list) return -30;
  ray.set(O.set(x, 500, z), DOWN); ray.far = 600;
  const hit = ray.intersectObjects(list, false)[0];
  return hit ? hit.point.y : -30;
}
// Перше влучання на відрізку a→b: {point, normal, name} або null. Крізь уже пробиті діри можна пролетіти
export function hitSolid(a, b, trees) {
  const set = new Set();
  for (const p of [a, b]) for (const m of solids.get(Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL)) || []) if (!m.userData.off && (trees || !m.name.startsWith('trees'))) set.add(m);
  if (!set.size) return null;
  D.subVectors(b, a); const L = D.length(); if (L < 1e-4) return null;
  ray.set(a, D.divideScalar(L)); ray.far = L;
  for (const h of ray.intersectObjects([...set], false)) {
    if (holes.some((o) => o.w > 0 && Math.hypot(o.x - h.point.x, o.y - h.point.y, o.z - h.point.z) < o.w * 1.05) || inCut(h.point)) continue;
    const normal = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (normal.dot(D) > 0) normal.negate();
    return { point: h.point.clone(), normal, name: h.object.name, ship: h.object.userData.ship };
  }
  return null;
}

// ---------- Час доби ----------
export function setTime(id) {
  const t = TIMES[id];
  U.sunDir.value.set(...t.sun).normalize();
  U.sunCol.value.set(t.sunCol); U.top.value.set(t.top); U.hor.value.set(t.hor); U.deep.value.set(t.deep);
  U.cloud.value.set(t.cloud); U.shade.value.set(t.shade); U.night.value = t.night; U.fogD.value = t.fog;
  sun.color.set(t.sunCol); sun.intensity = t.sunI; hemi.color.set(t.sky); hemi.groundColor.set(t.gnd); hemi.intensity = t.hemi;
  scene.fog.color.set(t.hor); scene.fog.density = t.fog; bed.material.color.set(t.deep).multiplyScalar(0.8);
  for (const [k, m] of mats) if (k.endsWith('#lamp')) m.emissive.set('#ffd48a').multiplyScalar(t.night > 0.9 ? 1.6 : t.night);
}

export function loadWaves(url) {
  const t = new THREE.TextureLoader().load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  U.waves.value = t;
}

export function updateWorld(dt, cam, focus) {
  U.time.value += dt;
  sky.position.copy(cam);
  water.position.set(Math.round(cam.x / 1000) * 1000, 0, Math.round(cam.z / 1000) * 1000);
  bed.position.x = water.position.x; bed.position.z = water.position.z;
  const s = Math.round(focus.x / 4) * 4, z = Math.round(focus.z / 4) * 4;
  sun.target.position.set(s, Math.min(focus.y, 60), z);
  sun.position.copy(sun.target.position).addScaledVector(U.sunDir.value, 1500);
}
