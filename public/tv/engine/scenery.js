// Things in the background, shared by the lobby and the games. All made in code.
import * as THREE from 'three';
import { mergeByMaterial, vinyl } from './stage.js';

export function paint(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export const beachBall = (color) => paint(768, 256, (g) => {
  const list = [color, '#ffffff', '#2f9bff', '#ffffff', '#ffc21f', '#ffffff'];
  list.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 128, 0, 129, 256); });
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 768, 14); g.fillRect(0, 242, 768, 14);
});

export function mesh(geo, mat, parent, [x = 0, y = 0, z = 0] = [], scale = 1, [rx = 0, ry = 0, rz = 0] = []) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (Array.isArray(scale)) m.scale.set(...scale); else m.scale.setScalar(scale);
  m.rotation.set(rx, ry, rz);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function makeClouds(parent) {
  const clouds = Array.from({ length: 9 }, (_, i) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#cfe8ff', emissiveIntensity: 0.35, fog: false });
    for (let k = 0; k < 6; k++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mat);
      m.position.set((k - 2.5) * 1.15, Math.sin(k * 2.1 + i) * 0.35, Math.cos(k * 3 + i) * 0.5);
      m.scale.setScalar(1.1 + Math.sin(k * 1.3 + i) * 0.35 - Math.abs(k - 2.5) * 0.17);
      g.add(m);
    }
    mergeByMaterial(g, { shadows: false });
    g.position.set((i - 4) * 13 + Math.sin(i * 7) * 4, 9 + ((i * 37) % 11), -46 - ((i * 23) % 22));
    g.scale.setScalar(1.5 + (i % 3) * 0.5);
    parent.add(g);
    return g;
  });
  return { update(dt) { clouds.forEach((g, i) => { g.position.x += dt * (0.25 + i * 0.03); if (g.position.x > 62) g.position.x = -62; }); } };
}

const ball = new THREE.SphereGeometry(1, 28, 20);

// A little desert island with palm trees.
export function makeIsland(palms = 2, seed = 1) {
  const g = new THREE.Group();
  const sand = vinyl('#ffe0a3', { roughness: 0.8, clearcoat: 0 }), grass = vinyl('#6fd36a', { roughness: 0.6 });
  const bark = vinyl('#c58a55'), leaf = vinyl('#2fae5a'), nut = vinyl('#7a4a2b'), rock = vinyl('#a9b4c9', { roughness: 0.7 });
  mesh(ball, sand, g, [0, -0.35, 0], [3.2, 0.95, 2.6]);
  mesh(ball, grass, g, [-0.3, 0.15, -0.3], [1.9, 0.62, 1.5]);
  mesh(new THREE.IcosahedronGeometry(0.6, 1), rock, g, [2.1, 0.25, 0.9], [1.1, 0.8, 1]);
  mesh(new THREE.IcosahedronGeometry(0.35, 1), rock, g, [1.5, 0.35, 1.5]);
  for (let i = 0; i < palms; i++) {
    const a = seed * 2.4 + i * 2.3, x = Math.cos(a) * 0.8 - 0.3, z = Math.sin(a) * 0.6, tall = 3.1 + ((seed * 7 + i * 3) % 4) * 0.3;
    const top = new THREE.Vector3(x + Math.cos(a) * 1.1, tall, z + Math.sin(a) * 0.4);
    const trunk = new THREE.CatmullRomCurve3([new THREE.Vector3(x, 0.3, z), new THREE.Vector3(x + Math.cos(a) * 0.15, tall * 0.5, z), top]);
    for (let k = 0; k < 9; k++) { // stacked rings, like a toy palm
      const p = trunk.getPoint(k / 8.5);
      mesh(new THREE.CylinderGeometry(0.2 - k * 0.008, 0.15 - k * 0.006, tall / 8.6, 14), bark, g, [p.x, p.y, p.z], 1, [0, 0, -Math.cos(a) * 0.3 * (k / 8)]);
    }
    for (let k = 0; k < 7; k++) {
      const t = (k / 7) * Math.PI * 2 + a;
      const frond = new THREE.SphereGeometry(1, 14, 10), pos = frond.attributes.position;
      for (let n = 0; n < pos.count; n++) { // a long leaf that droops at the tip
        const along = (pos.getX(n) + 1) / 2;
        pos.setXYZ(n, along * 1.75, pos.getY(n) * 0.07 + Math.sin(along * 2.1) * 0.42 - along * along * 0.75, pos.getZ(n) * 0.3 * (1.1 - along * 0.8));
      }
      frond.computeVertexNormals();
      mesh(frond, leaf, g, [top.x, top.y, top.z], 1, [0, -t, 0]);
    }
    for (let k = 0; k < 3; k++) mesh(ball, nut, g, [top.x + Math.cos(k * 2.1) * 0.2, top.y - 0.14, top.z + Math.sin(k * 2.1) * 0.2], 0.17);
  }
  return mergeByMaterial(g);
}

// A big rubber duck, just floating by.
export function makeDuck(color = '#ffd12e') {
  const g = new THREE.Group(), body = vinyl(color), beak = vinyl('#ff7a2a'), ink = vinyl('#1f1d2b'), white = vinyl('#ffffff');
  mesh(ball, body, g, [0, 0.5, 0], [1, 0.72, 1.25]);
  mesh(ball, body, g, [0, 0.95, -1.05], [0.42, 0.34, 0.5], [0.7, 0, 0]);
  for (const s of [-1, 1]) mesh(ball, body, g, [s * 0.9, 0.7, -0.15], [0.24, 0.42, 0.72], [0.2, 0, 0]);
  mesh(ball, body, g, [0, 1.62, 0.62], 0.68);
  mesh(ball, beak, g, [0, 1.5, 1.3], [0.34, 0.13, 0.32]);
  mesh(ball, beak, g, [0, 1.38, 1.22], [0.26, 0.08, 0.24]);
  for (const s of [-1, 1]) { mesh(ball, white, g, [s * 0.3, 1.82, 1.13], 0.17); mesh(ball, ink, g, [s * 0.32, 1.84, 1.24], 0.1); }
  return mergeByMaterial(g);
}

export function makeBalloon(a, b) {
  const g = new THREE.Group();
  const cloth = vinyl('#ffffff', { fog: false, map: paint(512, 32, (c) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? a : b; c.fillRect(i * 32, 0, 32, 32); } }) });
  const wood = vinyl('#b9793f', { fog: false });
  mesh(new THREE.LatheGeometry([[0.02, 3.2], [0.9, 3.05], [1.6, 2.5], [1.95, 1.6], [1.8, 0.7], [1.2, -0.3], [0.62, -1.05], [0.5, -1.2]].reverse().map(([x, y]) => new THREE.Vector2(x, y)), 48), cloth, g);
  mesh(new THREE.CylinderGeometry(0.42, 0.34, 0.55, 20), wood, g, [0, -2.2, 0]);
  for (let i = 0; i < 4; i++) { const t = i * 1.571 + 0.78; mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6), wood, g, [Math.cos(t) * 0.42, -1.55, Math.sin(t) * 0.42]); }
  return mergeByMaterial(g, { shadows: false });
}

// Beams of light that turn slowly behind a winner.
export function makeRays() {
  return new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.ShaderMaterial({ // slowly turning beams of light
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 at; void main(){ at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 at; void main(){ float r = length(at), beam = abs(fract(atan(at.y, at.x) / 6.28318 * 14.0) - 0.5);
      float soft = 0.004 + 0.12 / (r + 0.3); gl_FragColor = vec4(1.0, 0.93, 0.62, smoothstep(0.25 - soft, 0.25 + soft, beam) * 0.8 * (1.0 - smoothstep(2.0, 24.0, r))); }`,
  }));
}
