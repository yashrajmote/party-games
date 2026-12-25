// Draws a race course: the river, its inflatable banks, the waterfalls and every obstacle.
// Where things are comes from course.js, so what you see is exactly what you hit.
import * as THREE from 'three';
import { beachBall, makeDuck, mesh, paint } from '../../engine/scenery.js';
import { mergeByMaterial, vinyl } from '../../engine/stage.js';
import { FOAM_GLSL, WAVES_GLSL, waveHeight } from '../../engine/water.js';
import { SEA, START, smooth, whereIs } from './course.js';

const CALM = 0.34; // the river has smaller waves than the sea
const TUBE = 0.62, ball = new THREE.SphereGeometry(1, 28, 20);
const NOISE = `float hash1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash1(i), hash1(i+vec2(1,0)), f.x), mix(hash1(i+vec2(0,1)), hash1(i+vec2(1,1)), f.x), f.y); }`;

export function riverHeight(course, x, z, time) {
  const edge = course.half(x) - Math.abs(z - course.center(x));
  return course.level(x) + waveHeight(x, z, time) * CALM * smooth(0, 1.3, edge);
}

export function createTrack(course, wake) {
  const group = new THREE.Group();
  const u = { uTime: { value: 0 }, uWake: { value: wake.texture }, uWakeSize: { value: new THREE.Vector2(wake.wide, wake.size) }, uLines: { value: new THREE.Vector2(START, course.finish) } };
  // The river is a chain of flat stretches. Each one ends in a waterfall, except the last.
  const stretches = [];
  let from = 0;
  for (const f of course.falls) { stretches.push({ from, to: f.x, drop: f.drop }); from = f.x + 0.25; }
  stretches.push({ from, to: course.end, drop: 0 });

  // ---------- Water ----------
  const water = riverMaterial(u);
  const ACROSS = 16, FALL = 14;
  stretches.forEach((s, n) => {
    const spots = [], normals = [], info = [], more = [], index = [];
    const y = course.level(s.from + 0.6), rows = Math.ceil((s.to - s.from) / 0.7), all = rows + (s.drop ? FALL : 0);
    for (let j = 0; j <= all; j++) {
      const t = Math.max(0, j - rows) / FALL, flat = Math.min(s.to, s.from + (j / rows) * (s.to - s.from));
      const a = Math.min(t / 0.35, 1) * 1.35, f = Math.max(0, (t - 0.35) / 0.65), c = course.center(flat), w = course.half(flat) + 0.25;
      const x = flat + 0.62 * Math.sin(a) + 0.34 * f, down = 0.45 * (1 - Math.cos(a)) + f * (s.drop - 0.1);
      for (let i = 0; i <= ACROSS; i++) {
        const k = (i / ACROSS) * 2 - 1, edge = w * (1 - Math.abs(k)); // k runs from one bank to the other
        spots.push(x, y - down, c + k * w);
        normals.push(Math.sin(a), Math.cos(a) + 0.02, 0);
        info.push(edge, t, n ? flat - s.from : 99, CALM * smooth(0.25, 1.55, edge) * (s.drop ? smooth(0, 2.5, s.to - flat) : 1));
        more.push(k * w);
      }
    }
    for (let j = 0; j < all; j++) for (let i = 0; i < ACROSS; i++) { const a = j * (ACROSS + 1) + i, b = a + ACROSS + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('info', new THREE.Float32BufferAttribute(info, 4)); geo.setAttribute('across', new THREE.Float32BufferAttribute(more, 1));
    geo.setIndex(index);
    const m = new THREE.Mesh(geo, water); m.receiveShadow = true; group.add(m);
  });

  // ---------- Banks: stacks of inflatable tubes, all the way down to the sea ----------
  const skins = [['#ff4d5e', '#ffffff'], ['#ffc21f', '#ff8a2a'], ['#2f9bff', '#ffffff'], ['#2fc56d', '#fff6e3'], ['#a45cff', '#ff8fb8']].map(([a, b]) => {
    const map = paint(512, 64, (g) => { g.fillStyle = a; g.fillRect(0, 0, 512, 64); g.fillStyle = b; for (let i = 0; i < 4; i++) g.fillRect(i * 128, 0, 40, 64); });
    map.wrapS = THREE.RepeatWrapping;
    return vinyl('#ffffff', { map, roughness: 0.3 });
  });
  const tube = (points, skin) => {
    let long = 0; for (let i = 1; i < points.length; i++) long += points[i].distanceTo(points[i - 1]);
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), Math.max(8, Math.round(long / 1.1)), TUBE, 12), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * Math.max(1, Math.round(long / 9))));
    const m = new THREE.Mesh(geo, skin); m.castShadow = m.receiveShadow = true; group.add(m);
    for (const p of [points[0], points.at(-1)]) mesh(ball, skin, group, [p.x, p.y, p.z], TUBE);
  };
  stretches.forEach((s, n) => {
    const y = course.level(s.from + 0.6), steps = Math.max(4, Math.round((s.to - s.from) / 2.5)), down = Math.ceil((y + 0.3 - SEA) / 1.08) + 1;
    for (const side of [-1, 1]) for (let k = 0; k < (side > 0 ? down : 2); k++) { // you only ever see the near side
      const points = Array.from({ length: steps + 1 }, (_, i) => {
        const x = s.from + (i / steps) * (s.to + (s.drop ? 0.35 : 0) - s.from);
        return new THREE.Vector3(x, y + 0.3 - k * 1.08, course.center(x) + side * (course.half(x) + TUBE - 0.1 + k * 0.05));
      });
      tube(points, skins[(n + k) % skins.length]);
    }
    if (s.drop) return;
    const w = course.half(course.end) + 0.5; // the far end of the last pool
    for (let k = 0; k < 2; k++) tube([-1, 0, 1].map((i) => new THREE.Vector3(course.end + TUBE - 0.1, y + 0.3 - k * 1.08, i * w)), skins[(n + k) % skins.length]);
  });
  for (let k = 0; k < 6; k++) tube([-1, 0, 1].map((i) => new THREE.Vector3(-0.2, course.level(0) + 0.3 - k * 1.08, i * (course.half(0) + 0.5))), skins[k % skins.length]);

  // ---------- Start and finish arches ----------
  const checks = paint(1024, 64, (g) => { for (let i = 0; i < 48; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#1b1d4d' : '#ffffff'; g.fillRect(i * 21.34, j * 16, 22, 16); } });
  const checked = vinyl('#ffffff', { map: checks, roughness: 0.3 });
  const arch = (x, skin) => {
    const w = course.half(x) + TUBE, m = new THREE.Mesh(new THREE.TorusGeometry(w, 0.42, 14, 60, Math.PI), skin);
    m.rotation.y = Math.PI / 2; m.scale.y = 0.72; m.position.set(x, course.level(x) + 0.3, course.center(x)); m.castShadow = true;
    group.add(m);
    return { x, y: m.position.y + w * 0.72 + 0.35, z: m.position.z };
  };
  const arches = [arch(START, skins[0]), arch(course.finish, checked)];

  // ---------- Obstacles ----------
  const stone = vinyl('#9aa7c2', { roughness: 0.62, clearcoat: 0.25 }), moss = vinyl('#58c06a', { roughness: 0.7 }), white = vinyl('#ffffff', { roughness: 0.3 }), ink = vinyl('#25233a', { roughness: 0.3 });
  const pink = vinyl('#ff6fa8', { roughness: 0.28 }), dark = vinyl('#e24a8c', { roughness: 0.3 });
  const rockShape = new THREE.IcosahedronGeometry(1, 2);
  { const p = rockShape.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.13 * Math.sin(p.getX(i) * 4.1 + 1) * Math.cos(p.getY(i) * 3.7) + 0.08 * Math.sin(p.getZ(i) * 6.3); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } rockShape.computeVertexNormals(); }
  const poleMap = paint(256, 32, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#ff4d5e'; g.fillRect(i * 32, 0, 32, 32); } });
  poleMap.wrapS = THREE.RepeatWrapping;
  const pole = vinyl('#ffffff', { map: poleMap, roughness: 0.3 });
  const bar = (r, long) => { const geo = new THREE.CylinderGeometry(r, r, long, 20, 1).rotateZ(Math.PI / 2), uv = geo.attributes.uv, p = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + long / 2) / 4.2, uv.getX(i)); return geo; };
  const moving = [], updates = [];
  const make = {
    rock(o, y) {
      const g = new THREE.Group();
      mesh(rockShape, stone, g, [0, 0.12, 0], [o.r * 1.06, o.r * 1.0, o.r * 1.06], [0, o.x, 0]);
      mesh(ball, moss, g, [0, 0.12 + o.r * 0.62, 0], [o.r * 0.72, o.r * 0.42, o.r * 0.7]);
      mesh(rockShape, stone, g, [-o.r * 0.95, -0.05, o.r * 0.5], o.r * 0.42, [1, o.x, 0]);
      g.position.set(o.x, y, o.z); group.add(mergeByMaterial(g));
    },
    boom(o, y) {
      const dx = o.x2 - o.x, dz = o.z2 - o.z, long = Math.hypot(dx, dz), g = new THREE.Group();
      mesh(bar(o.r, long), pole, g); mesh(ball, pole, g, [long / 2, 0, 0], o.r);
      mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8), white, g, [long / 2, 0.9, 0]); // a little flag marks the open end
      mesh(new THREE.BoxGeometry(0.04, 0.5, 0.85), pink, g, [long / 2, 1.42, dz > 0 ? -0.42 : 0.42]);
      mergeByMaterial(g);
      g.position.set((o.x + o.x2) / 2, y + 0.22, (o.z + o.z2) / 2); g.rotation.y = -Math.atan2(dz, dx); group.add(g);
      updates.push((time) => { g.position.y = y + 0.22 + Math.sin(time * 1.7 + o.x) * 0.06; });
    },
    spinner(o, y) { // an octopus twirling a pole
      const arms = new THREE.Group(), body = new THREE.Group();
      mesh(bar(o.r, o.arm * 2), pole, arms, [0, 0.5, 0]);
      for (const s of [-1, 1]) mesh(ball, pink, arms, [s * o.arm, 0.5, 0], o.r * 1.35);
      mergeByMaterial(arms);
      mesh(ball, pink, body, [0, 1.35, 0], [0.98, 1.08, 0.98]); mesh(ball, pink, body, [0, 0.35, 0], [0.8, 0.55, 0.8]);
      for (let i = 0; i < 6; i++) { const t = (i / 6) * 6.283; mesh(new THREE.TorusGeometry(0.42, 0.17, 10, 18, 3.4), dark, body, [Math.cos(t) * 0.78, 0.02, Math.sin(t) * 0.78], 1, [0, -t, 0]); }
      for (const s of [-1, 1]) { mesh(ball, white, body, [s * 0.36, 1.55, 0.78], 0.27); mesh(ball, ink, body, [s * 0.37, 1.56, 0.97], 0.15); mesh(ball, white, body, [s * 0.4, 1.64, 1.08], 0.05); }
      mesh(new THREE.TorusGeometry(0.2, 0.05, 8, 18, 3.14), ink, body, [0, 1.16, 0.95], 1, [0.2, 0, 3.14]);
      mergeByMaterial(body);
      const g = new THREE.Group(); g.add(arms, body); g.position.set(o.x, y, o.z); body.rotation.y = 0.28; group.add(g);
      updates.push((time) => { arms.rotation.y = -whereIs(o, time).angle; body.position.y = Math.sin(time * 3 + o.x) * 0.07; body.rotation.z = Math.sin(time * 2 + o.x) * 0.06; });
    },
    duck(o, y) {
      const g = makeDuck(['#ffd12e', '#ff8fb8', '#8fdcff'][Math.round(o.x) % 3]); g.scale.setScalar(0.98); group.add(g);
      let turn = 0;
      updates.push((time, dt) => {
        const at = whereIs(o, time);
        turn += ((at.vz > 0 ? 0 : Math.PI) - turn) * (1 - Math.exp(-dt * 5));
        g.position.set(at.x, riverHeight(course, at.x, at.z, time) - 0.18, at.z); g.rotation.set(Math.sin(time * 2.2 + o.x) * 0.06, turn, Math.cos(time * 3 + o.x) * 0.09);
        moving.push([at.x, at.z, 1.1, Math.abs(at.vz)]);
      });
    },
    whirl(o, y) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(o.r + 0.5, 48).rotateX(-Math.PI / 2), whirlMaterial(u, o.speed)); m.position.set(o.x, y + 0.13, o.z); m.renderOrder = 2; group.add(m);
    },
    boost(o, y) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3, 2.5).rotateX(-Math.PI / 2), boostMaterial(u)); m.position.set(o.x, y + 0.13, o.z); m.rotation.y = -Math.atan(course.slope(o.x)); m.renderOrder = 2; group.add(m);
    },
    ball() {},
  };
  for (const o of course.items) make[o.kind](o, course.level(o.x));
  const rocks = course.items.filter((o) => o.kind === 'rock');
  const ballSkins = ['#ff4d5e', '#a45cff', '#2fc56d', '#ff8a2a'].map((c) => vinyl('#ffffff', { map: beachBall(c) }));
  const balls = course.items.filter((o) => o.kind === 'ball').map((o, i) => mesh(ball, ballSkins[i % 4], group, [o.x, course.level(o.x), o.z], o.r));

  return {
    group, arches,
    // time is for the waves, clock is for the obstacles, middle is where the camera looks.
    update(time, clock, dt, sim, middle) {
      const close = (x) => Math.abs(x - middle) < wake.wide / 2 - 2; // the foam picture only covers what is near the camera
      u.uTime.value = time;
      moving.length = 0;
      for (const f of updates) f(clock, dt);
      for (const [x, z, r, v] of moving) if (close(x)) wake.foam(x, z, r, (0.4 + v * 0.5) * dt);
      for (const r of rocks) if (close(r.x)) wake.foam(r.x - r.r * 0.5, r.z, r.r * 1.35, 2.2 * dt);
      sim?.balls.forEach((b, i) => { balls[i].position.copy(b.body.translation()); balls[i].quaternion.copy(b.body.rotation()); });
    },
    dispose() {
      group.removeFromParent();
      group.traverse((o) => { if (!o.isMesh) return; if (o.geometry !== ball) o.geometry.dispose(); for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } });
    },
  };
}

function riverMaterial(u) {
  const mat = new THREE.MeshPhysicalMaterial({ color: '#19c3e6', roughness: 0.13, clearcoat: 0.7, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; attribute vec4 info; attribute float across; varying vec4 vInfo; varying vec3 vRiver;\n${WAVES_GLSL}`)
      .replace('#include <beginnormal_vertex>', 'vec3 w = waves(position.xz) * info.w; vec3 objectNormal = info.y > 0.0 ? normal : normalize(vec3(-w.y, 1.0, -w.z));')
      .replace('#include <begin_vertex>', 'vec3 transformed = position; if (info.y <= 0.0) transformed.y += w.x; vInfo = info; vRiver = vec3(position.xz, across);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform sampler2D uWake; uniform vec2 uWakeSize, uLines; varying vec4 vInfo; varying vec3 vRiver;\n${FOAM_GLSL}\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 c; vec2 p = vRiver.xy;
        if (vInfo.y <= 0.0) {
          float bank = 1.0 - smoothstep(0.0, 2.3, vInfo.x);
          c = mix(vec3(0.02, 0.42, 0.78), vec3(0.10, 0.80, 0.90), 0.35 + 0.65 * bank);
          vec2 flow = vec2((p.x - uTime * 2.6) * 0.40, p.y * 0.62); // the pattern slides downstream
          float line = 1.0 - smoothstep(0.02, 0.10, foam(flow));
          c = mix(c, vec3(0.75, 0.98, 1.0), line * (0.30 + 0.3 * bank));
          float streak = vnoise(vec2((p.x - uTime * 5.5) * 0.35, p.y * 3.2));
          c = mix(c, vec3(0.8, 0.98, 1.0), smoothstep(0.74, 0.92, streak) * 0.35);
          // Start line, and black and white checks at the finish.
          c = mix(c, vec3(1.0), (1.0 - smoothstep(0.22, 0.3, abs(p.x - uLines.x))) * 0.9);
          float inLine = 1.0 - smoothstep(1.55, 1.62, abs(p.x - uLines.y));
          vec2 sq = floor(vec2(p.x - uLines.y, p.y) / 0.8); 
          c = mix(c, mod(sq.x + sq.y, 2.0) < 0.5 ? vec3(0.02, 0.02, 0.08) : vec3(1.0), inLine * 0.9);
          float w = min(1.0, texture2D(uWake, vec2(p.x / uWakeSize.x, p.y / uWakeSize.y) + 0.5).r);
          w = max(w, exp(-vInfo.z * 0.42) * (0.75 + 0.25 * sin(uTime * 4.0 + p.y * 3.0))); // churning under a waterfall
          float bubbly = smoothstep(0.22, 0.95, w + (vnoise(vec2(p.x - uTime * 1.2, p.y) * 4.5) + vnoise(p * 11.0) * 0.5 - 0.75) * 0.85 * smoothstep(0.02, 0.3, w));
          c = mix(c, vec3(0.96, 1.0, 1.0), bubbly * 0.88);
          c = mix(c, vec3(1.0), smoothstep(0.62, 0.36, vInfo.x + 0.12 * sin(p.x * 3.0 - uTime * 4.0)) * 0.7);
        } else {
          float f = vInfo.y, z = vRiver.z * 3.4;
          float streak = vnoise(vec2(z, f * 2.6 - uTime * 3.4)) * 0.6 + vnoise(vec2(z * 2.7, f * 4.0 - uTime * 5.2)) * 0.4;
          c = mix(vec3(0.10, 0.62, 0.92), vec3(0.94, 1.0, 1.0), smoothstep(0.36, 0.68, streak));
          c = mix(c, vec3(1.0), max((1.0 - smoothstep(0.0, 0.22, f)) * 0.75, smoothstep(0.7, 1.0, f)));
        }
        diffuseColor.rgb = c;`);
  };
  mat.customProgramCacheKey = () => 'river';
  return mat;
}

const flat = (u, body, extra = {}) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uTime: u.uTime, ...extra },
  vertexShader: 'varying vec2 at; void main(){ at = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uTime; varying vec2 at; ${NOISE} ${body}`,
});
const whirlMaterial = (u, way) => flat(u, `uniform float uWay; void main(){ float r = length(at) / 3.2, a = atan(at.y, at.x) * uWay;
  float arm = 0.5 + 0.5 * sin(a * 3.0 + log(r + 0.04) * 7.0 - uTime * 6.0);
  float fuzz = vnoise(at * 3.0 + uTime) * 0.3;
  vec3 c = mix(vec3(0.01, 0.10, 0.34), vec3(0.93, 1.0, 1.0), smoothstep(0.55, 0.85, arm + fuzz - 0.15));
  c = mix(vec3(0.0, 0.03, 0.16), c, smoothstep(0.05, 0.3, r));
  gl_FragColor = vec4(c, (1.0 - smoothstep(0.72, 1.0, r + fuzz * 0.25)) * 0.92); }`, { uWay: { value: -way } });
const boostMaterial = (u) => flat(u, `void main(){ vec2 p = at / vec2(1.5, 1.25);
  float edge = 1.0 - smoothstep(0.86, 0.98, max(abs(p.x), abs(p.y)));
  float v = fract((-(p.x + abs(p.y) * 0.55)) * 1.15 + uTime * 1.9);
  float chevron = smoothstep(0.08, 0.16, v) * (1.0 - smoothstep(0.52, 0.6, v));
  vec3 c = mix(vec3(0.95, 0.24, 0.02), vec3(1.9, 1.35, 0.12), chevron);
  gl_FragColor = vec4(c, edge * 0.93); }`);
