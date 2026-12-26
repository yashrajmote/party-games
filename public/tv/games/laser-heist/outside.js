// The two scenes under the sky: outside the museum (the call), and home at the lighthouse.
import * as THREE from 'three';
import { mesh, paint } from '../../engine/scenery.js';
import { mergeByMaterial, vinyl } from '../../engine/stage.js';
import { createWater } from '../../engine/water.js';
import { COLORS, glowTexture, makeBeam, makeDiamond, makeMist, shapes } from './props.js';

const { ball, box } = shapes;
function makeStars(parent, count = 420) {
  const at = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { const t = (i * 2.39996) % 6.2832, h = 0.06 + ((i * 0.618) % 1) * 0.9, r = 180, w = Math.sqrt(1 - h * h); at.set([Math.cos(t) * w * r, h * r, Math.sin(t) * w * r], i * 3); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(at, 3));
  const stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: new THREE.Color('#dfe8ff').multiplyScalar(1.2), size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
  stars.renderOrder = -9; stars.frustumCulled = false; parent.add(stars);
}
function makeMoon(parent, x, y, z, size) {
  const m = mesh(ball, new THREE.MeshBasicMaterial({ color: new THREE.Color('#f4f0dc').multiplyScalar(1.15), fog: false }), parent, [x, y, z], size);
  m.castShadow = false;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#8fa8ff', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.position.set(x, y, z); halo.scale.setScalar(size * 7); parent.add(halo);
}

// ---------- 1. Outside the museum ----------
export function createStreet({ scene }) {
  const group = new THREE.Group(), still = new THREE.Group();
  scene.add(group); group.add(still);
  const stone = vinyl('#8b9ad6', { roughness: 0.65 }), pale = vinyl('#b9c4f0', { roughness: 0.6 }), dark = vinyl('#1a2350'), gold = vinyl(COLORS.gold, { metalness: 0.45, roughness: 0.28 }), hedge = vinyl('#1d5a4a', { roughness: 0.9 });
  mesh(new THREE.CylinderGeometry(60, 60, 0.4, 72), vinyl('#232d5e', { roughness: 0.35 }), still, [0, -0.2, 0]);
  for (let i = 0; i < 6; i++) mesh(box, pale, still, [0, 0.15 + i * 0.28, -9 - i * 0.8], [19 - i * 0.7, 0.3, 3.4]);
  mesh(box, stone, still, [0, 6, -18.5], [26, 9.6, 6]);
  for (let i = 0; i < 8; i++) { const x = -8.75 + i * 2.5; mesh(new THREE.CylinderGeometry(0.48, 0.56, 6.8, 24), pale, still, [x, 5.2, -13.7]); mesh(box, pale, still, [x, 8.7, -13.7], [1.4, 0.3, 1.4]); mesh(box, pale, still, [x, 1.75, -13.7], [1.4, 0.3, 1.4]); }
  mesh(box, pale, still, [0, 9.3, -14.6], [21.5, 1.0, 4]);
  mesh(new THREE.CylinderGeometry(0.01, 11.2, 3.3, 3, 1).rotateY(Math.PI / 6), pale, still, [0, 11.4, -14.9], [1, 1, 0.17]);
  mesh(new THREE.OctahedronGeometry(0.75), gold, still, [0, 11.1, -13.2], [1, 1, 0.4]);
  mesh(box, dark, still, [0, 4.0, -15.4], [2.6, 4.8, 0.4]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) mesh(ball, hedge, still, [s * (7.6 + i * 1.25), 0.7, -4.5 - i * 0.5], [1, 1.05 + Math.sin(i * 3) * 0.12, 1]);
    mesh(new THREE.CylinderGeometry(0.09, 0.13, 5.2, 12), dark, still, [s * 6.4, 2.6, -5.5]);
  }
  mergeByMaterial(still);
  for (const s of [-1, 1]) { // street lamps
    mesh(ball, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffdf9e').multiplyScalar(2.4), fog: false }), group, [s * 6.4, 5.35, -5.5], 0.36).castShadow = false;
    const b = makeBeam(group, { color: '#ffce86', length: 5.6, spread: 0.36, strength: 0.4, tip: 0.2 }); b.mesh.position.set(s * 6.4, 5.3, -5.5); b.mesh.lookAt(s * 6.4, 0, -5.45);
  }
  const windows = [-1, 1].flatMap((s) => [4.2, 7.0].map((x) => { const m = mesh(new THREE.PlaneGeometry(1.2, 2.6), new THREE.MeshBasicMaterial({ color: '#ffd98a', fog: false }), group, [s * x * 1.25, 5.2, -15.45]); m.castShadow = false; return m; }));
  for (const s of [-1, 1]) { // banners
    const map = paint(256, 640, (c) => {
      c.fillStyle = '#8c1d3a'; c.fillRect(0, 0, 256, 640); c.strokeStyle = '#e9b44c'; c.lineWidth = 12; c.strokeRect(14, 14, 228, 612);
      c.fillStyle = '#8ff3ff'; c.beginPath(); c.moveTo(84, 180); c.lineTo(172, 180); c.lineTo(210, 226); c.lineTo(128, 330); c.lineTo(46, 226); c.fill(); c.fillStyle = '#e9fdff'; c.beginPath(); c.moveTo(84, 180); c.lineTo(172, 180); c.lineTo(150, 226); c.lineTo(106, 226); c.fill();
      c.fillStyle = '#f4ead2'; c.font = '40px "Arial Rounded MT Bold", sans-serif'; c.textAlign = 'center'; ['THE', 'LIGHTHOUSE', 'DIAMOND'].forEach((w, i) => c.fillText(w, 128, 420 + i * 50, 208)); c.font = '26px "Arial Rounded MT Bold", sans-serif'; c.fillText('Do not touch', 128, 586, 200);
    });
    mesh(new THREE.PlaneGeometry(1.75, 4.4), vinyl('#ffffff', { map, roughness: 0.8, clearcoat: 0, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.25 }), group, [s * 5, 5.5, -13.05]).castShadow = false;
  }
  makeStars(group); makeMoon(group, 26, 30, -80, 5);
  const mist = makeMist(group, { count: 3, gap: 4.5, z: 2, strength: 0.12 });
  return {
    group, show(on) { group.visible = on; },
    update(dt, time) { mist.update(time); windows.forEach((w, i) => { const v = Math.sin(time * 0.35 + i * 2.1) > -0.4 ? 1.25 : 0.12; w.material.color.set('#ffd98a').multiplyScalar(v); }); },
  };
}

// ---------- 6. The lighthouse ----------
export function createLighthouse({ scene }) {
  const group = new THREE.Group(), still = new THREE.Group();
  scene.add(group); group.add(still);
  const white = vinyl('#e8ecff', { roughness: 0.5 }), red = vinyl('#d8364a'), grass = vinyl('#2f7a5c', { roughness: 0.9 }), rock = vinyl('#59648f', { roughness: 0.85 }), dark = vinyl('#1c2450'), roofs = ['#c8503f', '#3f6fc8', '#8a4fb0', '#c98a2e'].map((c) => vinyl(c, { roughness: 0.6 }));
  const sea = createWater({ level: -3.2 });
  group.add(sea.mesh);
  // Cliff the crew stands on
  mesh(ball, grass, still, [0, -1.05, 0], [9.5, 1.12, 5.2]);
  mesh(new THREE.CylinderGeometry(8.6, 6.4, 5.4, 20), rock, still, [0, -3.75, 0], [1, 1, 0.55]);
  // The lighthouse on its own rock
  const L = new THREE.Vector3(9.5, 0, -15);
  mesh(new THREE.CylinderGeometry(4.6, 6, 5, 18), rock, still, [L.x, -2.2, L.z]); mesh(ball, grass, still, [L.x, 0.1, L.z], [4.7, 0.8, 4.7]);
  for (let i = 0; i < 6; i++) mesh(new THREE.CylinderGeometry(1.55 - i * 0.13, 1.68 - i * 0.13, 1.75, 40), i % 2 ? red : white, still, [L.x, 1.4 + i * 1.74, L.z]);
  mesh(new THREE.CylinderGeometry(1.45, 1.2, 0.35, 40), dark, still, [L.x, 11.2, L.z]);
  for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2; mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 8), dark, still, [L.x + Math.cos(t) * 0.92, 12.3, L.z + Math.sin(t) * 0.92]); }
  mesh(new THREE.ConeGeometry(1.35, 1.1, 40), red, still, [L.x, 13.8, L.z]); mesh(ball, white, still, [L.x, 14.45, L.z], 0.18);
  // The village on the far shore
  const lamps = [], homes = 17;
  mesh(ball, grass, still, [-13, -3.4, -31], [26, 4.4, 9]);
  for (let i = 0; i < homes; i++) {
    const x = -31 + i * 2.35 + Math.sin(i * 5) * 0.6, z = -27.5 + Math.sin(i * 2.7) * 2.4, y = 0.2 + Math.cos((x + 13) / 15) * 0.75 - (z + 27.5) * 0.13, s = 1 + ((i * 7) % 4) * 0.13;
    mesh(box, i % 3 ? white : vinyl('#cdb7e8'), still, [x, y + 0.75 * s, z], [1.7 * s, 1.7 * s, 1.5 * s]);
    mesh(new THREE.ConeGeometry(1.45, 1.15, 4).rotateY(Math.PI / 4), roofs[i % 4], still, [x, y + 2.15 * s, z], s);
    const mat = new THREE.MeshBasicMaterial({ color: '#141a38' });
    for (const dx of [-0.38, 0.38]) mesh(new THREE.PlaneGeometry(0.42, 0.52), mat, group, [x + dx * s, y + 0.85 * s, z + 0.77 * s], s).castShadow = false;
    lamps.push({ mat, order: ((i * 7) % homes) / homes });
  }
  mergeByMaterial(still);
  makeStars(group); makeMoon(group, -34, 34, -120, 6);
  const gem = makeDiamond(0.5);
  gem.group.position.set(L.x, 12.3, L.z); group.add(gem.group);
  const lit = new THREE.Color('#ffc861');
  const beams = [0, Math.PI].map(() => { const b = makeBeam(group, { color: '#fff0b8', length: 62, spread: 0.085, strength: 0, tip: 0.35 }); b.mesh.position.copy(gem.group.position); return b; });
  let shine = 0, turn = 0;
  return {
    group, lamp: gem.group.position,
    show(on) { group.visible = on; },
    // hold goes from 0 to 1 while the crew stands still. done: the light is home. stolen: no diamond at all.
    update(dt, time, { hold = 0, done = false, stolen = false } = {}) {
      sea.update(time);
      gem.group.visible = !stolen;
      const goal = done ? 1.5 : hold;
      shine += (goal - shine) * Math.min(1, dt * (done ? 1.6 : 5));
      const flicker = done ? 1 : 0.86 + Math.sin(time * 23) * 0.07 + Math.sin(time * 9.3) * 0.07;
      turn += dt * (0.25 + shine * 0.45);
      gem.group.rotation.y = time; gem.glow(0.5 + shine * 3.4 * flicker);
      gem.halo.scale.setScalar(2.4 + shine * 9);
      beams.forEach((b, i) => { b.power = shine * 0.95 * flicker; const t = turn + i * Math.PI; b.mesh.lookAt(L.x + Math.cos(t) * 10, 11.75, L.z + Math.sin(t) * 10); });
      for (const { mat, order } of lamps) { const on = THREE.MathUtils.clamp((shine - 0.35 - order * 0.9) * 6, 0, 1); mat.color.set('#141a38').lerp(lit, on); if (on > 0.02) mat.color.multiplyScalar(1 + on * 1.3); }
    },
  };
}
