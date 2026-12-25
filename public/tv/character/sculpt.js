// Sculpting tools: lining a face up with the average face, smoothing it, and the shape of the skull.
import * as THREE from 'three';
import { AVERAGE_FACE, FACE_TRIANGLES } from './faceData.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;

// ---------- Which face points are which ----------
export const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
export const EYE_R = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
export const EYE_L = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
export const LIPS_IN = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191];
export const LIPS_OUT = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
export const BROW_R = [[70, 63, 105, 66, 107], [46, 53, 52, 65, 55]];
export const BROW_L = [[300, 293, 334, 296, 336], [276, 283, 282, 295, 285]];
export const NOSTRILS = [[60, 20, 99, 238], [290, 250, 328, 458]];
const CORNERS = [33, 133, 263, 362, 78, 308]; // these stay sharp
const STEADY = [10, 151, 9, 8, 168, 6, 197, 195, 5, 33, 133, 263, 362, 127, 356, 234, 454, 93, 323, 50, 280, 101, 330, 205, 425, 54, 284, 67, 297, 103, 332, 193, 417, 21, 251, 162, 389]; // these hardly move when you pull a face

export const average = Array.from({ length: 468 }, (_, i) => new THREE.Vector3(...AVERAGE_FACE.slice(i * 3, i * 3 + 3)).divideScalar(100));

// The triangles, with the eyes and mouth cut open.
export const triangles = (() => {
  const inside = [EYE_R, EYE_L, LIPS_IN].map((l) => new Set(l));
  const out = [];
  for (let i = 0; i < FACE_TRIANGLES.length; i += 3) {
    const t = FACE_TRIANGLES.slice(i, i + 3);
    if (!inside.some((s) => t.every((p) => s.has(p)))) out.push(t);
  }
  return out;
})();

// How many steps each point is from the outer edge of the face.
export const ring = (() => {
  const steps = new Array(468).fill(-1);
  let wave = OVAL;
  for (let s = 0; wave.length; s++) {
    for (const i of wave) steps[i] = s;
    const next = new Set();
    for (const t of triangles) if (t.some((p) => steps[p] === s)) for (const p of t) if (steps[p] < 0) next.add(p);
    wave = [...next];
  }
  return steps;
})();

// ---------- Lining up ----------
// Turns, moves and scales a face so it sits right on top of the average face (Horn's method).
export function lineUp(raw) {
  const middle = (list) => STEADY.reduce((s, i) => s.add(list[i]), new THREE.Vector3()).divideScalar(STEADY.length);
  const from = middle(raw), to = middle(average);
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  let a2 = 0, b2 = 0;
  for (const i of STEADY) {
    const a = raw[i].clone().sub(from).toArray(), b = average[i].clone().sub(to).toArray();
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r][c] += a[r] * b[c];
    a2 += a[0] ** 2 + a[1] ** 2 + a[2] ** 2; b2 += b[0] ** 2 + b[1] ** 2 + b[2] ** 2;
  }
  const [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = m;
  const n = [
    [xx + yy + zz, yz - zy, zx - xz, xy - yx], [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, yy - xx - zz, yz + zy], [xy - yx, zx + xz, yz + zy, zz - xx - yy]];
  const shift = Math.max(...n.map((row) => row.reduce((s, x) => s + Math.abs(x), 0)));
  let v = [1, 0.01, 0.01, 0.01];
  for (let k = 0; k < 200; k++) { // keeps the strongest direction
    const next = n.map((row, r) => row.reduce((s, x, c) => s + x * v[c], shift * v[r]));
    const size = Math.hypot(...next);
    v = next.map((x) => x / size);
  }
  const turn = new THREE.Quaternion(v[1], v[2], v[3], v[0]);
  const scale = Math.sqrt(b2 / a2);
  return { turn, place: (p) => p.clone().sub(from).applyQuaternion(turn).multiplyScalar(scale).add(to) };
}

// ---------- Smoothing (Loop subdivision) ----------
// `rows` is one list of numbers per point. All of them are smoothed the same way, so the photo stays glued on.
export function subdivide({ rows, tris, loops, corners }) {
  const size = rows[0].length;
  const key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  const edges = new Map(); // edge -> [a, b, opposite points...]
  for (const [a, b, c] of tris) {
    for (const [p, q, o] of [[a, b, c], [b, c, a], [c, a, b]]) {
      const k = key(p, q);
      if (edges.has(k)) edges.get(k).push(o); else edges.set(k, [p, q, o]);
    }
  }
  const out = rows.map(() => new Float64Array(size));
  const near = rows.map(() => []), rim = rows.map(() => []);
  const ids = new Map();
  const mix = (target, parts) => { for (const [i, w] of parts) for (let k = 0; k < size; k++) target[k] += rows[i][k] * w; };
  for (const [k, [a, b, ...o]] of edges) {
    near[a].push(b); near[b].push(a);
    const p = new Float64Array(size);
    if (o.length === 2) mix(p, [[a, 0.375], [b, 0.375], [o[0], 0.125], [o[1], 0.125]]);
    else { mix(p, [[a, 0.5], [b, 0.5]]); rim[a].push(b); rim[b].push(a); }
    ids.set(k, out.length); out.push(p);
  }
  const sharp = new Set(corners);
  rows.forEach((row, i) => {
    if (sharp.has(i)) mix(out[i], [[i, 1]]);
    else if (rim[i].length === 2) mix(out[i], [[i, 0.75], [rim[i][0], 0.125], [rim[i][1], 0.125]]);
    else {
      const n = near[i].length, w = n === 3 ? 3 / 16 : 3 / (8 * n);
      mix(out[i], [[i, 1 - n * w], ...near[i].map((j) => [j, w])]);
    }
  });
  const mid = (a, b) => ids.get(key(a, b));
  return {
    rows: out, corners,
    tris: tris.flatMap(([a, b, c]) => { const x = mid(a, b), y = mid(b, c), z = mid(c, a); return [[a, x, z], [x, b, y], [z, y, c], [x, y, z]]; }),
    loops: loops.map((l) => l.flatMap((a, i) => [a, mid(a, l[(i + 1) % l.length])])),
  };
}
// Smoothing shrinks a shape a little, so first puff it up by the same amount.
export function smoothFace(rows, times = 2) {
  let mesh = { rows, tris: triangles, loops: [OVAL, EYE_R, EYE_L, LIPS_IN], corners: CORNERS };
  const once = subdivide(mesh).rows;
  mesh.rows = rows.map((r, i) => r.map((x, k) => (k < 3 ? x + (x - once[i][k]) * 1.15 : x)));
  for (let i = 0; i < times; i++) mesh = subdivide(mesh);
  return mesh;
}

// ---------- The skull ----------
// A rounded skull that bends to meet the edge of this person's face.
export class Skull {
  constructor(edge, a) {
    Object.assign(this, { a, b: 0.735, low: 0.62, c: 0.63 });
    this.edge = edge.map((p) => {
      const u = this.toward(p);
      return { around: Math.atan2(u.y, u.x), tilt: Math.acos(clamp(u.z, -1, 1)), shift: p.clone().sub(this.plain(u)) };
    });
    const sorted = [...this.edge].sort((p, q) => p.around - q.around);
    this.table = [{ ...sorted.at(-1), around: sorted.at(-1).around - Math.PI * 2 }, ...sorted, { ...sorted[0], around: sorted[0].around + Math.PI * 2 }];
  }

  // u is a direction (length 1). z is the front, y is up.
  plain(u, out = new THREE.Vector3()) {
    const p = 2.3;
    const full = (Math.abs(u.x) ** p + Math.abs(u.y) ** p + Math.abs(u.z) ** p) ** (-1 / p);
    const down = Math.max(0, -u.y * full), back = smoothstep(-u.z, -0.1, 0.6);
    return out.set(
      u.x * full * this.a * (1 - 0.2 * down ** 1.6),
      u.y * full * (u.y > 0 ? this.b : this.low),
      u.z * full * this.c * (1 - 0.3 * back * down ** 1.3));
  }

  toward(p, out = new THREE.Vector3()) {
    let wide = 1, deep = 1;
    for (let i = 0; i < 4; i++) {
      out.set(p.x / (this.a * wide), p.y / (p.y > 0 ? this.b : this.low), p.z / (this.c * deep));
      const size = (Math.abs(out.x) ** 2.3 + Math.abs(out.y) ** 2.3 + Math.abs(out.z) ** 2.3) ** (1 / 2.3);
      const down = Math.max(0, -out.y / size);
      wide = 1 - 0.2 * down ** 1.6;
      deep = 1 - 0.3 * smoothstep(-out.z / size, -0.1, 0.6) * down ** 1.3;
    }
    return out.normalize();
  }

  rim(around) {
    const t = this.table;
    let i = 1;
    while (i < t.length - 1 && t[i].around < around) i++;
    const p = t[i - 1], q = t[i], k = clamp((around - p.around) / (q.around - p.around || 1), 0, 1);
    return { tilt: lerp(p.tilt, q.tilt, k), shift: p.shift.clone().lerp(q.shift, k) };
  }

  point(u, out = new THREE.Vector3()) {
    const rim = this.rim(Math.atan2(u.y, u.x));
    const past = (Math.acos(clamp(u.z, -1, 1)) - rim.tilt) / (Math.PI - rim.tilt);
    return this.plain(u, out).addScaledVector(rim.shift, 1 - smoothstep(past, 0, 0.62));
  }

  // Which way is "out" at this spot.
  out(u, out = new THREE.Vector3()) { return out.set(u.x / this.a, u.y / this.b, u.z / this.c).normalize(); }
}
