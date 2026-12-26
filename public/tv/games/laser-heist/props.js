// Pieces the heist scenes share: lasers, light beams, mist, the diamond, the guard and the dark mood.
import * as THREE from 'three';
import { mesh, paint } from '../../engine/scenery.js';
import { mergeByMaterial, vinyl } from '../../engine/stage.js';

export const COLORS = { night: '#0a1030', wall: '#2b3a78', panel: '#1d2856', gold: '#d9a441', carpet: '#8c1d3a', red: '#ff1228', ice: '#8ff3ff', warm: '#ffd9a0' };
const ball = new THREE.SphereGeometry(1, 24, 18), box = new THREE.BoxGeometry(1, 1, 1);
export const shapes = { ball, box };
const UP = new THREE.Vector3(0, 1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3();

// ---------- Lasers: a thin hot core inside a soft red glow ----------
const rod = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
export function makeLaser(parent, color = COLORS.red, thick = 0.022) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: 1 } },
    // The line stays equally thin on screen, however close it is to the camera.
    vertexShader: `varying vec3 vN, vV; void main(){ float away = -(modelViewMatrix * vec4(0.0, position.y, 0.0, 1.0)).z;
      vec4 p = modelViewMatrix * vec4(position.x * clamp(away / 11.0, 0.02, 2.0), position.y, position.z * clamp(away / 11.0, 0.02, 2.0), 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uPower; varying vec3 vN, vV;
      void main(){ vec3 n = normalize(vN), v = normalize(vV); float d = abs(dot(n, v)), core = smoothstep(0.86, 0.99, d);
        gl_FragColor = vec4((uColor * (pow(d, 3.0) * 0.55 + core * 1.5) + vec3(0.55, 0.32, 0.32) * core) * uPower, 1.0); }`,
  });
  thick *= 2.6;
  const m = new THREE.Mesh(rod, mat);
  m.frustumCulled = false;
  parent.add(m);
  return {
    mesh: m, mat,
    // Runs from one point to another.
    aim(x1, y1, z1, x2, y2, z2) {
      a.set(x1, y1, z1); b.set(x2, y2, z2); dir.subVectors(b, a);
      const long = dir.length();
      m.position.addVectors(a, b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(UP, dir.divideScalar(long || 1));
      m.scale.set(thick, long, thick);
    },
    bright(v) { mat.uniforms.uPower.value = v; m.visible = v > 0.02; },
  };
}

// ---------- A beam of light you can see in the misty air. The tip is at 0,0,0 and it shines along +z ----------
export function makeBeam(parent, { color = COLORS.warm, length = 20, spread = 0.2, strength = 0.5, tip = 0.05 } = {}) {
  const geo = new THREE.CylinderGeometry(tip + length * spread, tip, length, 40, 1, true).rotateX(Math.PI / 2).translate(0, 0, length / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: strength }, uLong: { value: length } },
    vertexShader: `varying vec3 vN, vV; varying float vZ; void main(){ vZ = position.z; vec4 p = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uPower, uLong; varying vec3 vN, vV; varying float vZ;
      void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6), far = 1.0 - vZ / uLong;
        gl_FragColor = vec4(uColor * uPower * edge * far * far, 1.0); }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false; m.renderOrder = 5;
  parent.add(m);
  return { mesh: m, get power() { return mat.uniforms.uPower.value; }, set power(v) { mat.uniforms.uPower.value = v; m.visible = v > 0.005; }, color(c) { mat.uniforms.uColor.value.set(c); } };
}

// ---------- Slow drifting mist, close to the floor ----------
export function makeMist(parent, { count = 4, width = 26, height = 3.4, gap = 5, z = 0, color = '#4a63c8', strength = 0.16 } = {}) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uPower: { value: strength } },
    vertexShader: 'varying vec2 at; varying float vRow; void main(){ at = uv; vec4 w = modelMatrix * vec4(position, 1.0); vRow = w.z; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float uTime, uPower; uniform vec3 uColor; varying vec2 at; varying float vRow;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main(){ vec2 p = vec2(at.x * 6.0 + uTime * 0.09 + vRow, at.y * 2.0 - uTime * 0.03); float n = noise(p) * 0.6 + noise(p * 2.3 + 7.0) * 0.4;
        float fade = smoothstep(0.0, 0.12, at.x) * smoothstep(1.0, 0.88, at.x) * (1.0 - at.y) * smoothstep(0.0, 0.25, at.y);
        gl_FragColor = vec4(uColor * uPower * smoothstep(0.3, 0.9, n) * fade * 2.0, 1.0); }`,
  });
  const geo = new THREE.PlaneGeometry(width, height);
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(0, height / 2 - 0.15, z - i * gap); m.renderOrder = 4; m.frustumCulled = false;
    parent.add(m);
  }
  return { mat, update(time) { mat.uniforms.uTime.value = time; } };
}

// ---------- A patch of light lying on the floor ----------
export function makePool(parent, x, z, width, deep, color, strength, y = 0.045) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, deep).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture(), color, transparent: true, opacity: strength, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.position.set(x, y, z); m.renderOrder = 2;
  parent.add(m);
  return m;
}

// ---------- Dust drifting through the light ----------
export function makeDust(parent, { count = 260, width = 15, height = 7, from = -6, to = 24, color = '#b9c8ff', size = 0.05 } = {}) {
  const seeds = Array.from({ length: count }, (_, i) => [((i * 0.6180339) % 1 - 0.5) * width, ((i * 0.7548776) % 1) * height, from + ((i * 0.5698402) % 1) * (to - from)]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTexture(), color, size, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
  points.frustumCulled = false; points.renderOrder = 6;
  parent.add(points);
  return {
    update(time) {
      const at = geo.attributes.position;
      seeds.forEach(([x, y, z], i) => at.setXYZ(i, x + Math.sin(time * 0.21 + i) * 0.5, (y + time * 0.09 + Math.sin(time * 0.4 + i * 3) * 0.2) % height, z + Math.cos(time * 0.17 + i * 2) * 0.5));
      at.needsUpdate = true;
    },
  };
}

// ---------- The little black box a laser comes out of ----------
let emitterBits;
export function makeEmitter(parent) {
  emitterBits ??= { body: new THREE.BoxGeometry(0.34, 0.34, 0.42), eye: new THREE.SphereGeometry(0.09, 12, 10), black: vinyl('#14162a', { roughness: 0.35, metalness: 0.5 }), lit: new THREE.MeshBasicMaterial({ color: new THREE.Color(COLORS.red).multiplyScalar(3.4), fog: false }) };
  const g = new THREE.Group(), box3 = new THREE.Mesh(emitterBits.body, emitterBits.black), eye = new THREE.Mesh(emitterBits.eye, emitterBits.lit);
  eye.position.x = 0.19; g.add(box3, eye); parent.add(g);
  return g;
}

// ---------- The diamond ----------
export function makeDiamond(size = 0.5) {
  const g = new THREE.Group();
  const cut = new THREE.LatheGeometry([[0, -1], [1, 0.12], [0.98, 0.22], [0.58, 0.56], [0, 0.56]].map(([x, y]) => new THREE.Vector2(x, y)), 8).toNonIndexed();
  cut.computeVertexNormals();
  const mat = new THREE.MeshPhysicalMaterial({ color: '#bdf8ff', emissive: '#2fc4ff', emissiveIntensity: 0.55, roughness: 0.03, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 5, flatShading: true });
  const stone = new THREE.Mesh(cut, mat);
  stone.scale.setScalar(size); stone.castShadow = true;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color('#4fd8ff'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55, fog: false }));
  halo.scale.setScalar(size * 5.5); halo.renderOrder = 6;
  g.add(stone, halo);
  return { group: g, stone, mat, halo, glow(v) { mat.emissiveIntensity = 0.55 * v; halo.material.opacity = Math.min(1, 0.55 * v); } };
}
let soft;
export function glowTexture() {
  return soft ??= Object.assign(paint(128, 128, (c) => {
    const s = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    s.addColorStop(0, 'rgba(255,255,255,1)'); s.addColorStop(0.2, 'rgba(255,255,255,.42)'); s.addColorStop(0.45, 'rgba(255,255,255,.13)'); s.addColorStop(0.7, 'rgba(255,255,255,.035)'); s.addColorStop(0.87, 'rgba(255,255,255,.008)'); s.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = s; c.fillRect(0, 0, 128, 128);
  }), { userData: { keep: true } });
}

// ---------- The guard: round, proud of his moustache, and not very observant ----------
export function makeGuard() {
  const g = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), arm = new THREE.Group();
  const navy = vinyl('#27408f'), dark = vinyl('#141b3d'), skin = vinyl('#f0b58c', { roughness: 0.5 }), gold = vinyl(COLORS.gold, { metalness: 0.4, roughness: 0.25 }), ink = vinyl('#1f1d2b'), hair = vinyl('#6f4326');
  mesh(ball, navy, body, [0, 1.0, 0], [0.62, 0.72, 0.54]);
  mesh(new THREE.TorusGeometry(0.58, 0.075, 10, 32).rotateX(Math.PI / 2), dark, body, [0, 0.8, 0], [1, 1, 0.88]);
  mesh(box, gold, body, [0, 0.8, 0.5], [0.2, 0.17, 0.08]);
  for (const y of [1.05, 1.25, 1.45]) mesh(ball, gold, body, [0, y, 0.53 - (y - 1.05) * 0.24], 0.045);
  mesh(ball, gold, body, [0.27, 1.3, 0.44], [0.08, 0.1, 0.04]);
  for (const s of [-1, 1]) { mesh(new THREE.CapsuleGeometry(0.13, 0.35, 6, 14), dark, body, [s * 0.25, 0.3, 0]); mesh(ball, ink, body, [s * 0.25, 0.08, 0.09], [0.18, 0.1, 0.26]); }
  mesh(new THREE.CapsuleGeometry(0.11, 0.42, 6, 14), navy, body, [-0.68, 1.05, 0], 1, [0, 0, -0.35]);
  mesh(ball, skin, body, [-0.79, 0.74, 0], 0.12);
  mergeByMaterial(body);
  mesh(ball, skin, head, [0, 0, 0], [0.42, 0.44, 0.4]);
  mesh(ball, skin, head, [0, -0.02, 0.41], [0.11, 0.1, 0.12]);
  for (const s of [-1, 1]) {
    mesh(ball, ink, head, [s * 0.16, 0.08, 0.36], [0.05, 0.07, 0.04]);
    mesh(ball, hair, head, [s * 0.13, -0.14, 0.38], [0.18, 0.07, 0.08], [0, 0, s * -0.3]);
    mesh(ball, hair, head, [s * 0.17, 0.21, 0.34], [0.1, 0.028, 0.04], [0, 0, s * -0.2]);
    mesh(ball, skin, head, [s * 0.42, 0, 0], [0.07, 0.11, 0.07]);
  }
  mesh(new THREE.CylinderGeometry(0.5, 0.42, 0.2, 32), navy, head, [0, 0.4, 0]);
  mesh(ball, navy, head, [0, 0.48, 0], [0.5, 0.12, 0.5]);
  mesh(ball, dark, head, [0, 0.3, 0.28], [0.36, 0.04, 0.26], [0.2, 0, 0]);
  mesh(ball, gold, head, [0, 0.42, 0.44], [0.08, 0.09, 0.03]);
  mergeByMaterial(head);
  head.position.y = 1.95;
  mesh(new THREE.CapsuleGeometry(0.11, 0.42, 6, 14).rotateX(Math.PI / 2), navy, arm, [0, 0, 0.26]);
  mesh(ball, skin, arm, [0, 0, 0.56], 0.13);
  mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.4, 16).rotateX(Math.PI / 2), ink, arm, [0, 0.02, 0.75]);
  mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.14, 18).rotateX(Math.PI / 2), ink, arm, [0, 0.02, 0.99]);
  mergeByMaterial(arm);
  arm.position.set(0.6, 1.3, 0.05);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.1, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff2cf').multiplyScalar(6), fog: false }));
  lens.position.set(0, 0.02, 1.07); arm.add(lens);
  g.add(body, head, arm);
  return { group: g, body, head, arm, lens };
}

// ---------- Paintings: the collector seems to be a fan of your friends ----------
const DAUBS = [['#355070', '#6d597a', '#e56b6f'], ['#264653', '#2a9d8f', '#e9c46a'], ['#3d405b', '#81b29a', '#f2cc8f'], ['#5f0f40', '#9a031e', '#fb8b24'], ['#023047', '#219ebc', '#ffb703']];
function drawPainting(c, n, picture) {
  const [low, mid, high] = DAUBS[n % DAUBS.length], w = c.canvas.width, h = c.canvas.height;
  const s = c.createLinearGradient(0, 0, 0, h); s.addColorStop(0, low); s.addColorStop(1, mid);
  c.fillStyle = s; c.fillRect(0, 0, w, h);
  const r = (k) => { const v = Math.sin(n * 91.7 + k * 47.3) * 9999; return v - Math.floor(v); };
  if (picture) { c.fillStyle = high; c.globalAlpha = 0.35; c.beginPath(); c.arc(w / 2, h * 0.45, w * 0.42, 0, 7); c.fill(); c.globalAlpha = 1; c.drawImage(picture, w * 0.04, h * 0.1, w * 0.92, w * 0.92); return; }
  for (let i = 0; i < 9; i++) { c.fillStyle = [low, mid, high, '#f4ead2'][Math.floor(r(i) * 4)]; c.globalAlpha = 0.75; c.beginPath(); if (n % 2) c.ellipse(r(i + 9) * w, r(i + 20) * h, 14 + r(i + 30) * w * 0.3, 14 + r(i + 40) * h * 0.2, r(i) * 3, 0, 7); else c.rect(r(i + 9) * w * 0.8, r(i + 20) * h * 0.85, 20 + r(i + 30) * w * 0.4, 14 + r(i + 40) * h * 0.3); c.fill(); }
  c.globalAlpha = 1;
}
export function makePainting(n, w = 1.9, h = 2.4) {
  const g = new THREE.Group(), gold = vinyl(COLORS.gold, { metalness: 0.45, roughness: 0.28 });
  for (const s of [-1, 1]) { mesh(box, gold, g, [s * (w / 2 + 0.07), 0, 0.05], [0.18, h + 0.32, 0.16]); mesh(box, gold, g, [0, s * (h / 2 + 0.07), 0.05], [w + 0.32, 0.18, 0.16]); mesh(ball, gold, g, [s * (w / 2 + 0.07), h / 2 + 0.07, 0.1], 0.15); mesh(ball, gold, g, [s * (w / 2 + 0.07), -h / 2 - 0.07, 0.1], 0.15); }
  mergeByMaterial(g, { shadows: false });
  const map = paint(256, 320, (c) => drawPainting(c, n));
  mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.75, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.16 }), g, [0, 0, 0.04]).castShadow = false;
  return { group: g, show(picture) { drawPainting(map.image.getContext('2d'), n, picture); map.needsUpdate = true; } };
}

// ---------- The dark mood. Remembers the party's bright lights and puts them back afterward ----------
export function createMood(stage) {
  const { scene, sun, sky } = stage, sky3 = sky?.material.uniforms;
  const rim = scene.children.find((o) => o.isDirectionalLight && o !== sun), hemi = scene.children.find((o) => o.isHemisphereLight);
  const { near, far, color } = scene.fog;
  const before = {
    sun: [sun.color.clone(), sun.intensity, sun.position.clone(), sun.target.position.clone()], rim: [rim.color.clone(), rim.intensity, rim.position.clone()],
    hemi: [hemi.color.clone(), hemi.groundColor.clone(), hemi.intensity], env: scene.environmentIntensity, fog: [color.clone(), near, far],
    sky: sky3 && [sky3.top.value.clone(), sky3.mid.value.clone(), sky3.low.value.clone()],
  };
  const now = { sun: new THREE.Color('#9db8ff'), sunPower: 1.1, rim: new THREE.Color('#5f7dff'), rimPower: 0.9, hemi: new THREE.Color('#5a6fd0'), ground: new THREE.Color('#2a1c4a'), hemiPower: 0.5, env: 0.16, fog: new THREE.Color(COLORS.night), near: 16, far: 52 };
  const goal = { ...now, sun: now.sun.clone(), rim: now.rim.clone(), hemi: now.hemi.clone(), ground: now.ground.clone(), fog: now.fog.clone() };
  let shift = new THREE.Vector3(-5, 13, 11);
  const night = (top, mid, low) => { if (sky3) { sky3.top.value.set(top); sky3.mid.value.set(mid); sky3.low.value.set(low); } };
  night('#050818', '#0c1436', '#1c2a63');
  return {
    night,
    // set({ sunPower: 0.2, fog: '#200' }, true) changes at once, otherwise it fades.
    set(change, atOnce = false) {
      for (const [k, v] of Object.entries(change)) { if (goal[k]?.isColor) goal[k].set(v); else if (k === 'from') shift.set(...v); else goal[k] = v; }
      if (atOnce) this.update(99, null);
    },
    // The moon follows the crew, so shadows are always sharp where they stand.
    update(dt, focus, rate = 5) {
      const k = 1 - Math.exp(-rate * dt);
      for (const [name, v] of Object.entries(goal)) { if (v?.isColor) now[name].lerp(v, k); else if (typeof v === 'number') now[name] += (v - now[name]) * k; }
      sun.color.copy(now.sun); sun.intensity = now.sunPower; rim.color.copy(now.rim); rim.intensity = now.rimPower;
      hemi.color.copy(now.hemi); hemi.groundColor.copy(now.ground); hemi.intensity = now.hemiPower;
      scene.environmentIntensity = now.env; scene.fog.color.copy(now.fog); scene.fog.near = now.near; scene.fog.far = now.far;
      if (focus) { sun.target.position.copy(focus); sun.position.copy(focus).add(shift); rim.position.set(9, 8, -12); }
    },
    restore() {
      sun.color.copy(before.sun[0]); sun.intensity = before.sun[1]; sun.position.copy(before.sun[2]); sun.target.position.copy(before.sun[3]);
      rim.color.copy(before.rim[0]); rim.intensity = before.rim[1]; rim.position.copy(before.rim[2]);
      hemi.color.copy(before.hemi[0]); hemi.groundColor.copy(before.hemi[1]); hemi.intensity = before.hemi[2];
      scene.environmentIntensity = before.env; scene.fog.color.copy(before.fog[0]); scene.fog.near = before.fog[1]; scene.fog.far = before.fog[2];
      if (sky3) { sky3.top.value.copy(before.sky[0]); sky3.mid.value.copy(before.sky[1]); sky3.low.value.copy(before.sky[2]); }
    },
  };
}
