// A sculpted ear: rim, inner ridge, bowl, front flap and lobe.
import * as THREE from 'three';

const bump = (x, y, cx, cy, sx, sy = sx) => Math.exp(-(((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2) / 2);
const ridge = (d, w) => Math.exp(-((d / w) ** 2) / 2);
const smooth = THREE.MathUtils.smoothstep;

// Ear outline: how far the edge is, going around. 0 is towards the face, a quarter turn is up.
function outline(t) {
  const up = Math.max(0, Math.sin(t)), down = Math.max(0, -Math.sin(t)), back = Math.max(0, -Math.cos(t));
  return 0.62 + up * 0.36 + down * 0.3 + back * 0.1 - bump(t, 0, Math.PI * 1.38, 0, 0.3, 1) * 0.07;
}
function height(x, y, r, t) {
  const back = smooth(-Math.cos(t), -0.75, 0.1);
  let h = 0.13;
  h += 0.17 * ridge(r - 0.89, 0.075) * Math.max(back, smooth(Math.sin(t), 0.1, 0.6)) * (1 - 0.75 * smooth(-Math.sin(t), 0.55, 0.9)); // outer rim
  h -= 0.1 * ridge(r - 0.75, 0.05) * back * (1 - smooth(-Math.sin(t), 0.4, 0.8)); // groove behind it
  const inner = Math.hypot((x + 0.02) / 0.82, (y + 0.02) / 1.02); // inner ridge, split in two at the top
  h += 0.13 * ridge(inner - 0.5, 0.075) * smooth(-Math.cos(t), -0.5, 0.35);
  h += 0.08 * ridge((x + 0.05) * 0.5 - (y - 0.5) * 0.3, 0.05) * bump(x, y, 0.0, 0.52, 0.2, 0.16);
  h -= 0.34 * bump(x, y, 0.1, -0.05, 0.2, 0.27); // the bowl
  h += 0.09 * ridge(y - 0.14 - x * 0.35, 0.05) * smooth(x, -0.18, 0.2) * smooth(0.55 - x, 0, 0.2); // rim root, crossing the bowl
  h += 0.24 * bump(x, y, 0.44, -0.12, 0.09, 0.15); // front flap
  h += 0.13 * bump(x, y, 0.12, -0.42, 0.13, 0.08); // small bump opposite
  h += 0.1 * bump(x, y, 0.12, -0.72, 0.2, 0.17); // lobe
  return h;
}

// Returns points (x to the face, y up, z away from the head), soft shadow and thinness, and triangles.
export function earShape(ROUND = 60, RINGS = 26) {
  const points = [], tris = [];
  const add = (x, y, z, shade, thin) => { points.push({ p: new THREE.Vector3(x, y, z), shade, thin }); };
  add(0, 0, height(0, 0, 0, 0), 0.35, 0.3);
  const BACK = 6;
  for (let i = 1; i <= RINGS + BACK; i++) {
    for (let j = 0; j < ROUND; j++) {
      const t = (j / ROUND) * Math.PI * 2, R = outline(t);
      const front = i <= RINGS, k = front ? i / RINGS : 1 - ((i - RINGS) / BACK) * 0.55;
      const r = front ? 1 - (1 - k) ** 1.25 : k;
      const x = Math.cos(t) * R * r, y = Math.sin(t) * R * r;
      if (front) {
        const h = height(x, y, r, t) - 0.13 * smooth(r, 0.93, 1) ** 2;
        const deep = Math.max(bump(x, y, 0.12, -0.05, 0.22, 0.28), 0.6 * ridge(r - 0.74, 0.06) * smooth(-Math.cos(t), -0.4, 0.2));
        add(x, y, h, 1 - 0.72 * deep, 0.35 + 0.65 * smooth(r, 0.4, 0.9));
      } else add(x, y, -0.05 - 0.12 * smooth(1 - k, 0, 0.5), 0.6, 0.7);
    }
  }
  const at = (i, j) => 1 + (i - 1) * ROUND + (j % ROUND);
  for (let j = 0; j < ROUND; j++) tris.push([0, at(1, j), at(1, j + 1)]);
  for (let i = 1; i < RINGS + BACK; i++) for (let j = 0; j < ROUND; j++) tris.push([at(i, j), at(i + 1, j), at(i + 1, j + 1)], [at(i, j), at(i + 1, j + 1), at(i, j + 1)]);
  return { points, tris };
}
