// The boats: fat inflatable bumper tubes with a cockpit, a little motor and an animal on the front.
// Each animal gives a boat its own outline, so you can find yours from across the room.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mesh, paint } from '../engine/scenery.js';
import { mergeByMaterial, vinyl } from '../engine/stage.js';

const ball = new THREE.SphereGeometry(1, 26, 18);
const white = vinyl('#ffffff', { roughness: 0.3 }), ink = vinyl('#25233a', { roughness: 0.3 }), grey = vinyl('#6c7390');
const gold = vinyl('#ffc21f', { metalness: 0.25 }), orange = vinyl('#ff8a2a'), pink = vinyl('#ff8fb8');
const chrome = new THREE.MeshStandardMaterial({ color: '#e8eef8', metalness: 0.9, roughness: 0.18 });
const lamp = new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#ffdf8a', emissiveIntensity: 1.7 });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const tube = (points, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, r, 12);

function eyes(g, x, y, z, r, turn = 0.5) {
  for (const s of [-1, 1]) {
    mesh(ball, white, g, [s * x, y, z], r);
    mesh(ball, ink, g, [s * (x + r * turn * 0.7), y + r * 0.1, z + r * 0.62], r * 0.58);
    mesh(ball, white, g, [s * (x + r * turn * 0.7) + r * 0.16, y + r * 0.32, z + r * 1.08], r * 0.17);
  }
}

// Every animal is drawn facing forwards (+z), at the front of the boat.
const ANIMALS = {
  duck(g, c) {
    mesh(ball, c, g, [0, 0.5, 0.86], [0.3, 0.24, 0.26]);
    mesh(ball, c, g, [0, 0.8, 0.98], [0.3, 0.29, 0.3]);
    mesh(ball, orange, g, [0, 0.74, 1.3], [0.2, 0.065, 0.19]); mesh(ball, orange, g, [0, 0.67, 1.26], [0.15, 0.045, 0.14]);
    for (const k of [-1, 0, 1]) mesh(ball, c, g, [k * 0.05, 1.1 - Math.abs(k) * 0.03, 0.93], [0.035, 0.1, 0.04], [-0.4, 0, -k * 0.5]);
    eyes(g, 0.15, 0.9, 1.19, 0.085);
  },
  shark(g, c) {
    mesh(ball, c, g, [0, 0.5, 1.0], [0.34, 0.27, 0.52], [-0.16, 0, 0]);
    mesh(ball, white, g, [0, 0.4, 1.02], [0.3, 0.2, 0.46]);
    mesh(ball, pink, g, [0, 0.42, 1.26], [0.24, 0.11, 0.22]);
    for (let i = 0; i < 7; i++) { const t = (i / 6 - 0.5) * 2.3; mesh(new THREE.ConeGeometry(0.04, 0.1, 8), white, g, [Math.sin(t) * 0.25, 0.48, 1.24 + Math.cos(t) * 0.23], 1, [Math.PI, 0, 0]); }
    eyes(g, 0.23, 0.66, 1.16, 0.09);
    const fin = new THREE.Shape(); fin.moveTo(-0.26, 0); fin.quadraticCurveTo(-0.02, 0.12, 0.2, 0.52); fin.quadraticCurveTo(0.25, 0.2, 0.3, 0);
    mesh(new THREE.ExtrudeGeometry(fin, { depth: 0.05, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }).translate(0, 0, -0.025).rotateY(Math.PI / 2), c, g, [0, 0.62, -0.92]);
  },
  flamingo(g, c) {
    mesh(tube([V(0, 0.32, 0.78), V(0, 0.62, 1.16), V(0, 0.95, 0.94), V(0, 1.2, 0.94), V(0, 1.24, 1.08)], 0.085), c, g);
    mesh(ball, c, g, [0, 1.2, 1.12], [0.16, 0.15, 0.19]);
    mesh(ball, white, g, [0, 1.14, 1.32], [0.08, 0.07, 0.12], [0.5, 0, 0]); mesh(ball, ink, g, [0, 1.04, 1.4], [0.06, 0.1, 0.06], [0.2, 0, 0]);
    for (const s of [-1, 1]) for (const k of [0, 1, 2]) mesh(ball, k % 2 ? white : c, g, [s * (0.84 + k * 0.05), 0.44 - k * 0.07, -0.05 - k * 0.2], [0.1, 0.2 - k * 0.03, 0.36], [0.3, s * 0.2, -s * 0.5]);
    eyes(g, 0.11, 1.26, 1.2, 0.055);
  },
  unicorn(g, c) {
    mesh(tube([V(0, 0.3, 0.68), V(0, 0.62, 0.86), V(0, 0.88, 0.96)], 0.17), white, g);
    mesh(ball, white, g, [0, 0.9, 1.0], [0.21, 0.22, 0.24]); mesh(ball, pink, g, [0, 0.8, 1.2], [0.16, 0.14, 0.17]);
    for (let i = 0; i < 5; i++) mesh(new THREE.TorusGeometry(0.052 - i * 0.009, 0.026 - i * 0.003, 8, 16), gold, g, [0, 1.14 + i * 0.065, 1.1 + i * 0.03], 1, [Math.PI / 2 - 0.4, 0, 0]);
    for (let i = 0; i < 6; i++) mesh(ball, [c, gold, pink][i % 3], g, [0, 1.13 - i * 0.12, 0.84 - i * 0.045], [0.1, 0.11, 0.13]);
    for (const s of [-1, 1]) mesh(new THREE.ConeGeometry(0.055, 0.16, 10), white, g, [s * 0.13, 1.14, 0.94], 1, [0, 0, -s * 0.3]);
    eyes(g, 0.145, 0.96, 1.14, 0.065);
  },
  dino(g, c) {
    mesh(tube([V(0, 0.3, 0.7), V(0, 0.58, 0.94), V(0, 0.8, 0.96)], 0.18), c, g);
    mesh(ball, c, g, [0, 0.88, 1.08], [0.26, 0.2, 0.33]);
    mesh(ball, ink, g, [0, 0.8, 1.2], [0.22, 0.035, 0.22]);
    for (const s of [-1, 1]) { mesh(ball, ink, g, [s * 0.07, 0.95, 1.39], 0.025); mesh(new THREE.ConeGeometry(0.035, 0.09, 8), white, g, [s * 0.13, 0.77, 1.33], 1, [Math.PI, 0, 0]); }
    for (let i = 0; i < 5; i++) mesh(new THREE.ConeGeometry(0.085, 0.2, 4), gold, g, [0, 1.1 - i * 0.12, 0.96 - i * 0.07 - (i === 0 ? 0 : 0.06)], [0.5, 1, 1], [-0.4 - i * 0.24, 0, 0]);
    eyes(g, 0.17, 1.04, 1.1, 0.08);
  },
  frog(g, c) {
    mesh(ball, c, g, [0, 0.54, 0.92], [0.42, 0.27, 0.36]);
    mesh(new THREE.TorusGeometry(0.33, 0.025, 8, 24, Math.PI), ink, g, [0, 0.52, 0.98], [1, 0.3, 1], [Math.PI / 2 + 0.2, 0, 0]);
    for (const s of [-1, 1]) { mesh(ball, c, g, [s * 0.22, 0.78, 0.96], 0.145); mesh(ball, pink, g, [s * 0.31, 0.52, 1.17], [0.07, 0.05, 0.04]); }
    eyes(g, 0.22, 0.81, 1.02, 0.105, 0);
  },
};
export const KINDS = Object.keys(ANIMALS);

export function buildBoat(color, kind) {
  const group = new THREE.Group(), still = new THREE.Group(), paintwork = vinyl(color, { roughness: 0.3 });
  const map = paint(1024, 64, (g) => {
    g.fillStyle = color; g.fillRect(0, 0, 1024, 64);
    for (let i = 0; i < 8; i++) { g.fillStyle = '#ffffff'; g.fillRect(i * 128 + 42, 0, 44, 64); g.fillStyle = 'rgba(20,20,50,.28)'; g.fillRect(i * 128 + 39, 0, 3, 64); g.fillRect(i * 128 + 86, 0, 3, 64); }
  });
  const rubber = vinyl('#ffffff', { map, roughness: 0.28 });
  mesh(new THREE.TorusGeometry(0.69, 0.26, 22, 64).rotateX(Math.PI / 2), rubber, still, [0, 0.16, 0]);
  // Cockpit: a white tub with a padded rim and a dark seat.
  mesh(new THREE.LatheGeometry([[0, 0.06], [0.44, 0.06], [0.5, 0.36], [0.56, 0.45], [0.63, 0.43], [0.66, 0.3]].map(([x, y]) => new THREE.Vector2(x, y)), 48), white, still);
  mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.03, 36), ink, still, [0, 0.09, 0]);
  mesh(new RoundedBoxGeometry(0.62, 0.5, 0.16, 4, 0.07), paintwork, still, [0, 0.55, -0.46], 1, [-0.18, 0, 0]);
  mesh(ball, paintwork, still, [0, 0.38, 0.56], [0.4, 0.2, 0.24]);
  mesh(new THREE.TorusGeometry(0.15, 0.03, 10, 24), ink, still, [0, 0.62, 0.36], 1, [-0.75, 0, 0]);
  mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 8), chrome, still, [0, 0.54, 0.43], 1, [0.82, 0, 0]);
  for (const s of [-1, 1]) {
    mesh(ball, chrome, still, [s * 0.5, 0.45, 0.66], [0.1, 0.1, 0.08]); mesh(ball, lamp, still, [s * 0.51, 0.455, 0.71], [0.075, 0.075, 0.05]);
    mesh(new THREE.CapsuleGeometry(0.045, 0.26, 6, 12), chrome, still, [s * 0.24, 0.44, -0.88], 1, [1.15, 0, 0]); // exhaust
  }
  // Motor
  mesh(new RoundedBoxGeometry(0.34, 0.34, 0.3, 4, 0.09), grey, still, [0, 0.52, -0.98]);
  mesh(new RoundedBoxGeometry(0.36, 0.12, 0.32, 4, 0.055), paintwork, still, [0, 0.69, -0.98]);
  mesh(new THREE.CapsuleGeometry(0.06, 0.4, 6, 12), grey, still, [0, 0.2, -1.06]);
  ANIMALS[kind](still, paintwork);
  mergeByMaterial(still);
  const propeller = new THREE.Group();
  mesh(ball, gold, propeller, [0, 0, 0], [0.05, 0.05, 0.08]);
  for (let i = 0; i < 3; i++) { const t = (i * Math.PI * 2) / 3; mesh(ball, gold, propeller, [Math.cos(t) * 0.12, Math.sin(t) * 0.12, 0], [0.13, 0.05, 0.02], [0.5, 0, t]); }
  mergeByMaterial(propeller, { shadows: false });
  propeller.position.set(0, 0.06, -1.17);
  group.add(still, propeller);

  // The arrow on the water. It grows and glows while you charge.
  const shape = new THREE.Shape();
  [[-0.13, 0], [-0.13, 0.62], [-0.34, 0.62], [0, 1], [0.34, 0.62], [0.13, 0.62], [0.13, 0]].forEach(([x, y], i) => shape[i ? 'lineTo' : 'moveTo'](x, y));
  const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.96 });
  const arrow = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelSize: 0.035, bevelThickness: 0.02, bevelSegments: 2 }).rotateX(Math.PI / 2), glow);
  arrow.position.set(0, 0.2, 1.35);
  const pad = new THREE.Group(); // turns with the boat but never tilts
  pad.add(arrow);
  const from = new THREE.Color(color), hot = new THREE.Color('#ff1410').multiplyScalar(1.15), warm = new THREE.Color('#ffd21f').multiplyScalar(1.1);

  let turning = 0;
  return {
    group, pad, kind,
    update(dt, { charge, speed, time }) {
      turning += dt * (4 + speed * 5 + charge * 40);
      propeller.rotation.z = turning;
      const buzz = charge > 0.97 ? Math.sin(time * 50) * 0.05 : 0;
      arrow.scale.set(0.8 + charge * 0.7 + buzz, 1, 0.55 + charge * 2.1);
      if (charge < 0.5) glow.color.lerpColors(from, warm, charge * 2); else glow.color.lerpColors(warm, hot, charge * 2 - 1);
      still.scale.set(1 + charge * 0.05, 1 - charge * 0.08 + buzz * 0.5, 1 - charge * 0.05);
    },
    dispose() {
      group.removeFromParent(); pad.removeFromParent();
      for (const g of [group, pad]) g.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      map.dispose(); rubber.dispose(); paintwork.dispose(); glow.dispose();
    },
  };
}

// A rubber ring for players who are out.
export function buildRing(color) {
  const map = paint(512, 32, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : color; g.fillRect(i * 64, 0, 64, 32); } });
  const m = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.17, 18, 48).rotateX(Math.PI / 2), vinyl('#ffffff', { map, roughness: 0.28 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

export function buildCrown() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.4, 0.36, 0.2, 40, 1, true), Object.assign(gold.clone(), { side: THREE.DoubleSide }), g);
  mesh(new THREE.TorusGeometry(0.365, 0.045, 10, 40).rotateX(Math.PI / 2), gold, g, [0, -0.1, 0]);
  for (let i = 0; i < 7; i++) {
    const t = (i / 7) * Math.PI * 2, x = Math.sin(t) * 0.4, z = Math.cos(t) * 0.4;
    mesh(new THREE.ConeGeometry(0.12, 0.28, 4), gold, g, [x, 0.2, z], [1, 1, 0.45], [0, t, 0]);
    mesh(ball, i % 2 ? pink : white, g, [x * 1.02, 0.36, z * 1.02], 0.055);
    mesh(ball, vinyl(['#ff4d5e', '#2f9bff'][i % 2]), g, [x * 1.02, 0, z * 1.02], [0.055, 0.055, 0.055]);
  }
  return g;
}
