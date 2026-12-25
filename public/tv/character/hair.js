// Chunky toy hair. Each style is a puffed-up copy of the skull, plus a few shapes.
import * as THREE from 'three';
import { mergeByMaterial, vinyl } from '../engine/stage.js';
import { skullPoint } from './faceMesh.js';

const smooth = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;

// front, side, back: how low the hair reaches (1 is the top of the head, -1 the chin)
const STYLES = {
  short: { front: 0.52, side: 0.0, back: -0.45, thick: 0.14, groove: 0.018, sweep: 0.09, fringe: 0.05 },
  spiky: { front: 0.54, side: 0.1, back: -0.4, thick: 0.08, groove: 0.02 },
  curly: { front: 0.52, side: -0.1, back: -0.55, thick: 0.1, groove: 0 },
  bob: { front: 0.42, side: -0.35, back: -0.75, thick: 0.17, groove: 0.014, fringe: 0.03 },
  long: { front: 0.54, side: -0.3, back: -0.9, thick: 0.15, groove: 0.018, sweep: 0.12 },
  ponytail: { front: 0.56, side: 0.0, back: -0.4, thick: 0.09, groove: 0.016 },
  bun: { front: 0.56, side: 0.0, back: -0.4, thick: 0.09, groove: 0.016 },
  mohawk: { front: 0.62, side: 0.2, back: -0.35, thick: 0.02, groove: 0 },
  cap: { front: 0.2, side: 0.0, back: -0.4, thick: 0.06, groove: 0.014 },
};

function lineAt(s, side) { // side: the angle around the head, 0 at the front
  const around = Math.abs(side) / Math.PI;
  const line = around < 0.5 ? lerp(s.front, s.side, smooth(around, 0.12, 0.5)) : lerp(s.side, s.back, smooth(around, 0.5, 0.85));
  const front = 1 - smooth(around, 0.15, 0.4);
  return line + (s.sweep ?? 0) * Math.sin(side * 1.7 + 0.5) * front + (s.fringe ?? 0) * Math.abs(Math.sin(side * 6.5)) * front;
}

// Rows of points that start exactly on the hairline, so its edge is always clean.
function shell(s, a) {
  const AROUND = 120, UP = 24;
  const positions = [], index = [];
  const v = new THREE.Vector3();
  for (let i = 0; i <= UP; i++) {
    for (let j = 0; j <= AROUND; j++) {
      const side = (j / AROUND) * Math.PI * 2 - Math.PI;
      const low = Math.acos(THREE.MathUtils.clamp(lineAt(s, side), -0.98, 0.98));
      const t = Math.max(0, i - 1) / (UP - 1); // the first two rows share the hairline: one tucked in, one puffed out
      const polar = low * (1 - t);
      const y = Math.cos(polar), r = Math.sin(polar);
      const puff = i === 0 ? 0 : smooth(t, -0.12, 0.16);
      const groove = s.groove * Math.sin(side * 17 + y * 5) * smooth(1 - y, 0.01, 0.22);
      skullPoint(Math.sin(side) * r, y, Math.cos(side) * r, a, v).multiplyScalar(i === 0 ? 0.9 : 1 + (s.thick + groove) * puff);
      positions.push(v.x, v.y, v.z);
      if (i < UP && j < AROUND) {
        const p = i * (AROUND + 1) + j, q = p + AROUND + 1;
        index.push(p, p + 1, q, p + 1, q + 1, q);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const n = geo.attributes.normal; // hide the seam at the back
  for (let i = 0; i <= UP; i++) {
    const p = i * (AROUND + 1), q = p + AROUND;
    v.set(n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)).normalize();
    n.setXYZ(p, v.x, v.y, v.z); n.setXYZ(q, v.x, v.y, v.z);
  }
  return geo;
}

// Evenly spread points on the part of the head that has hair.
function spread(s, a, count, margin = 0.06) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2, r = Math.sqrt(1 - y * y), t = i * 2.39996;
    const x = Math.cos(t) * r, z = Math.sin(t) * r;
    if (y - lineAt(s, Math.atan2(x, z)) > margin) out.push({ dir: new THREE.Vector3(x, y, z), at: skullPoint(x, y, z, a) });
  }
  return out;
}
function many(geo, mat, places) {
  const mesh = new THREE.InstancedMesh(geo, mat, places.length);
  const m = new THREE.Matrix4();
  places.forEach((p, i) => mesh.setMatrixAt(i, m.compose(p.at, p.turn ?? new THREE.Quaternion(), p.size)));
  return mesh;
}
const facing = (dir) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
const pseudo = (i) => { const n = Math.sin(i * 91.7) * 4375.5; return n - Math.floor(n); };

export function buildHair(style, color, playerColor, a) {
  const group = new THREE.Group();
  const s = STYLES[style];
  if (!s) return group; // bald
  const mat = vinyl(color, { roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const add = (geo, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    group.add(mesh);
    return mesh;
  };
  const ball = new THREE.SphereGeometry(1, 24, 18);
  add(shell(s, a), mat);

  if (style === 'spiky') {
    const spike = new THREE.ConeGeometry(0.12, 0.42, 10).translate(0, 0.17, 0);
    group.add(many(spike, mat, spread(s, a, 90).map((p, i) => ({
      at: p.at, turn: facing(p.dir.clone().add(new THREE.Vector3(0, 0.55, 0.1))),
      size: new THREE.Vector3(1, 0.8 + pseudo(i) * 0.5, 1),
    }))));
  }
  if (style === 'curly') {
    group.add(many(new THREE.SphereGeometry(1, 14, 10), mat, spread(s, a, 130, 0.0).map((p, i) => {
      const r = 0.12 + pseudo(i) * 0.06;
      return { at: p.at.clone().multiplyScalar(1.13 + pseudo(i + 50) * 0.05), size: new THREE.Vector3(r, r, r) };
    })));
  }
  if (style === 'long' || style === 'bob') { // a curtain of hair behind the jaw
    const long = style === 'long';
    add(ball, mat, 0, long ? -0.5 : -0.28, -0.2, a * 1.18, long ? 0.72 : 0.5, 0.42);
  }
  if (style === 'ponytail') {
    add(new THREE.TorusGeometry(0.09, 0.045, 10, 20), vinyl(playerColor), 0, 0.42, -0.62).rotation.x = 0.6;
    add(ball, mat, 0, 0.36, -0.85, 0.2, 0.2, 0.24);
    add(ball, mat, 0, 0.02, -0.98, 0.17, 0.4, 0.17).rotation.x = 0.15;
  }
  if (style === 'bun') {
    add(ball, mat, 0, 0.88, -0.12, 0.25, 0.22, 0.25);
    add(new THREE.TorusGeometry(0.17, 0.045, 10, 24), vinyl(playerColor), 0, 0.74, -0.1).rotation.x = Math.PI / 2 - 0.12;
  }
  if (style === 'mohawk') {
    const fin = new THREE.ConeGeometry(0.13, 0.55, 12).translate(0, 0.2, 0);
    const places = [];
    for (let i = 0; i < 9; i++) {
      const t = lerp(0.98, 2.8, i / 8), dir = new THREE.Vector3(0, Math.sin(t), Math.cos(t));
      places.push({ at: skullPoint(0, dir.y, dir.z, a), turn: facing(dir), size: new THREE.Vector3(0.62, 1.15 - Math.abs(i - 3) * 0.07, 1.25) });
    }
    group.add(many(fin, mat, places));
  }
  if (style === 'cap') {
    const cap = vinyl(playerColor);
    const dome = { front: 0.46, side: 0.36, back: 0.2, thick: 0.13, groove: 0 };
    add(shell(dome, a), cap);
    const brim = add(new THREE.CylinderGeometry(1, 1, 0.09, 36, 1, false, -Math.PI / 2, Math.PI), cap, 0, 0.4, 0.42, a * 0.86, 1, 0.52);
    brim.rotation.x = 0.16;
    add(ball, vinyl('#ffffff'), 0, 0.81, 0, 0.07, 0.05, 0.07);
  }
  mergeByMaterial(group);
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return group;
}
