// Turns a photo and its face points into a curved 3D face that sits on the toy head.
import * as THREE from 'three';
import { HAIR_COLORS } from '/shared/options.js';
import { faceTriangles } from './faceFinder.js';

export const SKULL = { b: 0.7, c: 0.62 }; // height and depth. The width fits the person.
const CHIN = -0.655, FACE_HEIGHT = 1.06, FACE_MID = CHIN + FACE_HEIGHT / 2;
const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;

// A full, rounded toy jaw instead of a pointed egg.
function jaw(uy) {
  if (uy >= 0) return 1 - 0.03 * uy * uy;
  const t = Math.min(0.9999, -uy);
  const full = (1 - t ** 2.5) ** 0.4 / Math.sqrt(1 - t * t);
  return Math.min(1.3, full) * (1 - 0.24 * t ** 1.4);
}
const chinDepth = (uy) => (uy < 0 ? 1 - 0.12 * uy * uy : 1);

export function skullPoint(ux, uy, uz, a, out = new THREE.Vector3()) {
  return out.set(ux * a * jaw(uy), uy * SKULL.b, uz * SKULL.c * chinDepth(uy));
}
// How far forward the front of the head is at a given x and y.
export function skullFront(x, y, a) {
  const uy = clamp(y / SKULL.b, -0.999, 0.999);
  const ux = x / (a * jaw(uy));
  return SKULL.c * chinDepth(uy) * Math.sqrt(Math.max(0.0004, 1 - ux * ux - uy * uy));
}

export function skullGeometry(a) {
  const geo = new THREE.SphereGeometry(1, 56, 44);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    skullPoint(pos.getX(i), pos.getY(i), pos.getZ(i), a, v);
    if (v.z > 0) { // a shallow dent, so the face mesh never pokes through
      const e = Math.hypot(v.x / (a * 0.72), (v.y - FACE_MID) / (FACE_HEIGHT / 2));
      v.z -= 0.06 * (1 - smooth(e, 0.55, 0.92));
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

let topology;
function getTopology() {
  if (topology) return topology;
  const tris = faceTriangles();
  const { loops, near } = analyse(tris);
  topology = { tris, outer: loops[0], holes: loops.slice(1), ring: near };
  return topology;
}

// Finds the outer edge and the eye and mouth holes, and how many steps each point is from the edge.
function analyse(tris) {
  const count = new Map();
  const links = new Map();
  const key = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  for (const t of tris) {
    for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3];
      count.set(key(a, b), (count.get(key(a, b)) ?? 0) + 1);
      for (const [p, q] of [[a, b], [b, a]]) { if (!links.has(p)) links.set(p, new Set()); links.get(p).add(q); }
    }
  }
  const edge = new Map();
  for (const [k, n] of count) {
    if (n !== 1) continue;
    const [a, b] = k.split('_').map(Number);
    for (const [p, q] of [[a, b], [b, a]]) { if (!edge.has(p)) edge.set(p, []); edge.get(p).push(q); }
  }
  const loops = [];
  const seen = new Set();
  for (const start of edge.keys()) {
    if (seen.has(start)) continue;
    const loop = [start]; seen.add(start);
    for (let at = start; ;) {
      const next = edge.get(at).find((n) => !seen.has(n));
      if (next === undefined) break;
      loop.push(next); seen.add(next); at = next;
    }
    loops.push(loop);
  }
  loops.sort((p, q) => (q.includes(10) ? 1 : 0) - (p.includes(10) ? 1 : 0) || q.length - p.length);
  const near = new Map(loops[0].map((i) => [i, 0]));
  let wave = [...loops[0]];
  for (let step = 1; wave.length; step++) {
    const next = [];
    for (const i of wave) for (const j of links.get(i)) if (!near.has(j)) { near.set(j, step); next.push(j); }
    wave = next;
  }
  return { loops, near };
}

// Best-fit smooth bowl through the face depth, so only the features stand out.
function fitDepth(points) {
  const n = 4, m = Array.from({ length: n }, () => new Array(n + 1).fill(0));
  const terms = (p) => [1, p.x * p.x, p.y * p.y, p.y];
  for (const p of points) {
    const t = terms(p);
    for (let r = 0; r < n; r++) { for (let c = 0; c < n; c++) m[r][c] += t[r] * t[c]; m[r][n] += t[r] * p.z; }
  }
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[best][i])) best = r;
    [m[i], m[best]] = [m[best], m[i]];
    for (let r = 0; r < n; r++) {
      if (r === i || !m[i][i]) continue;
      const f = m[r][i] / m[i][i];
      for (let c = i; c <= n; c++) m[r][c] -= f * m[i][c];
    }
  }
  const k = m.map((row, i) => (row[i] ? row[n] / row[i] : 0));
  return (p) => terms(p).reduce((sum, t, i) => sum + t * k[i], 0);
}

// Straightens a tilted or turned head, and scales it to toy size.
function straighten(raw) {
  const v = raw.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const right = v[454].clone().sub(v[234]).normalize();
  const up = v[10].clone().sub(v[152]);
  up.addScaledVector(right, -up.dot(right)).normalize();
  const front = right.clone().cross(up);
  const scale = FACE_HEIGHT / Math.abs(v[10].clone().sub(v[152]).dot(up));
  const mid = v[454].clone().add(v[234]).multiplyScalar(0.5);
  const chin = v[152].dot(up);
  return v.map((p) => {
    const d = p.clone().sub(mid);
    return new THREE.Vector3(d.dot(right) * scale, (p.dot(up) - chin) * scale + CHIN, d.dot(front) * scale);
  });
}

const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
function sampler(photo) {
  const scale = Math.min(1, 480 / Math.max(photo.width, photo.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(photo.width * scale));
  c.height = Math.max(1, Math.round(photo.height * scale));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(photo, 0, 0, c.width, c.height);
  return (spots) => { // middle color of small squares around each spot
    const r = [], gr = [], b = [];
    for (const [px, py] of spots) {
      const x = Math.round(px * scale), y = Math.round(py * scale);
      if (x < 2 || y < 2 || x >= c.width - 2 || y >= c.height - 2) continue;
      const d = g.getImageData(x - 2, y - 2, 5, 5).data;
      for (let i = 0; i < d.length; i += 4) { r.push(d[i]); gr.push(d[i + 1]); b.push(d[i + 2]); }
    }
    return r.length ? [median(r), median(gr), median(b)] : null;
  };
}
const css = ([r, g, b]) => `rgb(${r},${g},${b})`;
const far = (p, q) => Math.hypot((p[0] - q[0]) * 0.6, (p[1] - q[1]), (p[2] - q[2]) * 0.5);

function guessHair(sample, raw, skin) {
  const up = { x: raw[10].x - raw[152].x, y: raw[10].y - raw[152].y };
  const spots = [];
  for (const i of [10, 109, 338, 67, 297]) for (const k of [0.1, 0.14, 0.18]) spots.push([raw[i].x + up.x * k, -(raw[i].y + up.y * k)]);
  const seen = sample(spots);
  if (!seen || far(seen, skin) < 26) return null; // no hair visible there
  const natural = HAIR_COLORS.filter((h) => !['pink', 'blue', 'green'].includes(h.id));
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return natural.reduce((a, b) => (far(seen, rgb(b.hex)) < far(seen, rgb(a.hex)) ? b : a)).id;
}

// Copies the face from the photo, and fades only its outer edge into the skin color.
function faceTexture(photo, box, outline, skin) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = css(skin);
  g.fillRect(0, 0, S, S);
  g.drawImage(photo, box.x, box.y, box.w, box.h, 0, 0, S, S);
  const path = new Path2D();
  outline.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](((x - box.x) / box.w) * S, ((y - box.y) / box.h) * S));
  path.closePath();
  g.lineJoin = 'round';
  g.strokeStyle = css(skin);
  for (let i = 0; i < 16; i++) { g.globalAlpha = 0.12 + i * 0.012; g.lineWidth = S * 0.2 * (1 - i / 17); g.stroke(path); }
  g.globalAlpha = 1; g.lineWidth = S * 0.02; g.stroke(path);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function finish({ positions, uvs, index, normals }) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  normals?.(geometry.attributes.normal);
  return geometry;
}

function edgeNormal(x, y, a) { // the direction the skull faces at the edge of the face
  const e = 0.004;
  return new THREE.Vector3(
    -(skullFront(x + e, y, a) - skullFront(x - e, y, a)) / (2 * e),
    -(skullFront(x, y + e, a) - skullFront(x, y - e, a)) / (2 * e), 1,
  ).normalize();
}

// `width` keeps every expression of one person on the same head.
export function buildFace(photo, raw, width) {
  const sample = sampler(photo);
  if (!raw) return flatFace(photo, sample, width);

  const { tris, outer, holes, ring } = getTopology();
  const p = straighten(raw.slice(0, 468));
  const a = width ?? clamp(Math.max(...outer.map((i) => Math.abs(p[i].x))) * 1.27, 0.5, 0.64);
  const skin = sample([50, 280, 101, 330, 205, 425, 151, 9].map((i) => [raw[i].x, -raw[i].y])) ?? [224, 172, 138];
  const bowl = fitDepth(p);

  const v = p.map((q, i) => {
    const uy = clamp(q.y / SKULL.b, -0.95, 0.95);
    const widest = a * jaw(uy) * Math.sqrt(1 - uy * uy) * 0.97;
    const x = clamp(q.x, -widest, widest);
    const inside = smooth(ring.get(i) ?? 0, 0, 3.2);
    const relief = clamp((q.z - bowl(q)) * 1.2, -0.03, 0.3);
    return new THREE.Vector3(x, q.y, skullFront(x, q.y, a) + 0.004 + inside * (relief + 0.012));
  });

  const xs = outer.map((i) => raw[i].x), ys = outer.map((i) => -raw[i].y);
  const pad = (Math.max(...ys) - Math.min(...ys)) * 0.05;
  const box = { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad };
  box.w = Math.max(...xs) + pad - box.x;
  box.h = Math.max(...ys) + pad - box.y;

  const positions = v.flatMap((q) => [q.x, q.y, q.z]);
  const uvs = raw.slice(0, 468).flatMap((q) => [(q.x - box.x) / box.w, 1 - (-q.y - box.y) / box.h]);
  const index = [];
  const add = (i, j, k) => { // always face outwards
    const P = (n) => [positions[n * 3], positions[n * 3 + 1]];
    const [A, B, C] = [P(i), P(j), P(k)];
    const turn = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    index.push(...(turn > 0 ? [i, j, k] : [i, k, j]));
  };
  for (const t of tris) add(...t);
  for (const loop of holes) { // close the eyes and mouth with the photo itself
    const mid = positions.length / 3;
    const sum = [0, 0, 0, 0, 0];
    for (const i of loop) {
      sum[0] += positions[i * 3]; sum[1] += positions[i * 3 + 1]; sum[2] += positions[i * 3 + 2];
      sum[3] += uvs[i * 2]; sum[4] += uvs[i * 2 + 1];
    }
    const [x, y, z, s, t] = sum.map((n) => n / loop.length);
    positions.push(x, y, z + 0.008);
    uvs.push(s, t);
    loop.forEach((i, n) => add(mid, i, loop[(n + 1) % loop.length]));
  }
  const geometry = finish({
    positions, uvs, index,
    normals(attr) {
      const n = new THREE.Vector3();
      for (const [i, step] of ring) {
        if (step > 2) continue;
        n.fromBufferAttribute(attr, i).lerp(edgeNormal(v[i].x, v[i].y, a), 1 - step / 3).normalize();
        attr.setXYZ(i, n.x, n.y, n.z);
      }
    },
  });
  const mid = (...ids) => ids.reduce((s, i) => s.add(v[i]), new THREE.Vector3()).divideScalar(ids.length);
  return {
    found: true, geometry, width: a, skin: css(skin), hairGuess: guessHair(sample, raw, skin),
    texture: faceTexture(photo, box, outer.map((i) => [raw[i].x, -raw[i].y]), skin),
    spots: {
      eyeR: mid(33, 133, 159, 145), eyeL: mid(263, 362, 386, 374),
      eyeSize: (v[33].distanceTo(v[133]) + v[263].distanceTo(v[362])) / 2,
      mouth: mid(13, 14, 61, 291), mouthSize: v[61].distanceTo(v[291]),
      browR: v[105].clone(), browL: v[334].clone(), forehead: v[151].clone(), cheekL: v[280].clone(), cheekR: v[50].clone(),
    },
  };
}

export const DEFAULT_SPOTS = (a = 0.6) => {
  const at = (x, y, lift = 0.02) => new THREE.Vector3(x, y, skullFront(x, y, a) + lift);
  return {
    eyeR: at(-0.19, 0.06), eyeL: at(0.19, 0.06), eyeSize: 0.19, mouth: at(0, -0.36, 0.05), mouthSize: 0.32,
    browR: at(-0.2, 0.2), browL: at(0.2, 0.2), forehead: at(0, 0.3), cheekL: at(0.28, -0.12), cheekR: at(-0.28, -0.12),
  };
};

// No face found: the middle of the photo goes on as a smooth oval.
function flatFace(photo, sample, width) {
  const a = width ?? 0.6;
  const w = Math.min(photo.width, photo.height * 0.8), h = w / 0.8;
  const box = { x: (photo.width - w) / 2, y: (photo.height - h) / 2, w, h };
  const skin = sample([[photo.width / 2, photo.height / 2], [photo.width * 0.42, photo.height * 0.55], [photo.width * 0.58, photo.height * 0.55]]) ?? [224, 172, 138];
  const rings = 14, around = 48, halfW = a * 0.72;
  const positions = [], uvs = [], index = [];
  for (let r = 0; r <= rings; r++) {
    for (let s = 0; s < around; s++) {
      const t = (s / around) * Math.PI * 2, k = r / rings;
      const x = Math.cos(t) * halfW * k, y = FACE_MID + Math.sin(t) * (FACE_HEIGHT / 2) * k;
      positions.push(x, y, skullFront(x, y, a) + 0.004 + 0.02 * (1 - k ** 4));
      uvs.push(0.5 + Math.cos(t) * k * 0.48, 0.5 + Math.sin(t) * k * 0.48);
      if (r < rings) {
        const i = r * around + s, j = r * around + ((s + 1) % around);
        index.push(i, i + around, j + around, i, j + around, j);
      }
    }
  }
  const outline = Array.from({ length: around }, (_, s) => {
    const t = (s / around) * Math.PI * 2;
    return [box.x + box.w * (0.5 + Math.cos(t) * 0.48), box.y + box.h * (0.5 - Math.sin(t) * 0.48)];
  });
  return {
    found: false, geometry: finish({ positions, uvs, index }), width: a, skin: css(skin), hairGuess: null,
    texture: faceTexture(photo, box, outline, skin), spots: DEFAULT_SPOTS(a),
  };
}
