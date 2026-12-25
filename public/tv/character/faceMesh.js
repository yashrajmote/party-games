// Turns a photo and its face points into one smooth, sculpted 3D head.
import * as THREE from 'three';
import { HAIR_COLORS } from '/shared/options.js';
import { earShape } from './ears.js';
import {
  BROW_L, BROW_R, EYE_L, EYE_R, LIPS_IN, LIPS_OUT, NOSTRILS, OVAL, Skull, average, lineUp, ring, smoothFace, triangles,
} from './sculpt.js';
import { MIRROR } from './faceData.js';
import { bakeSkin } from './skin.js';

const CHIN = -0.655, FACE_HEIGHT = 1.06; // toy sizes
const CHARACTER = 1.18; // how much to exaggerate what makes a face different from the average
const BIG_EYES = 1.12;
const { clamp, lerp, smoothstep: smooth } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const middle = (points) => points.reduce((s, p) => s.add(p), V()).divideScalar(points.length);
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const brightness = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

// ---------- Reading the photo ----------
const linear = Float32Array.from({ length: 256 }, (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r);
class Photo {
  constructor(image, box) {
    const draw = (max) => {
      const k = Math.min(1, max / Math.max(box.w, box.h));
      const c = document.createElement('canvas');
      c.width = Math.max(2, Math.round(box.w * k)); c.height = Math.max(2, Math.round(box.h * k));
      const g = c.getContext('2d', { willReadFrequently: max < 900 });
      g.imageSmoothingQuality = 'high';
      g.drawImage(image, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
      return c;
    };
    this.box = box;
    this.canvas = draw(1536);
    const small = draw(700);
    this.data = small.getContext('2d').getImageData(0, 0, small.width, small.height);
  }

  uv(p) { return [(p.x - this.box.x) / this.box.w, 1 - (-p.y - this.box.y) / this.box.h]; }

  // The middle color of a small square, in linear light.
  color([u, v], half = 2) {
    const { data, width, height } = this.data;
    const cx = Math.round(u * (width - 1)), cy = Math.round((1 - v) * (height - 1));
    const found = [[], [], []];
    for (let y = Math.max(0, cy - half); y <= Math.min(height - 1, cy + half); y++) {
      for (let x = Math.max(0, cx - half); x <= Math.min(width - 1, cx + half); x++) for (let k = 0; k < 3; k++) found[k].push(data[(y * width + x) * 4 + k]);
    }
    return found[0].length ? found.map((l) => linear[median(l)]) : null;
  }
}

// ---------- Working out the light in the photo ----------
// Fits a smooth light to the skin, so the shadows can be taken off and the game can add its own.
function solve(m) {
  const n = m.length;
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
  return m.map((row, i) => (row[i] ? row[n] / row[i] : 0));
}
const lightTerms = (n) => [1, n.x, n.y, n.z, n.x * n.z, n.y * n.z, n.x * n.y, n.x * n.x - n.y * n.y];
function findLight(colors, normals) {
  const skip = new Set([BROW_L, BROW_R, EYE_L, EYE_R, LIPS_IN, LIPS_OUT, NOSTRILS].flat(3));
  let use = colors.map((c, i) => i).filter((i) => colors[i] && ring[i] > 0 && !skip.has(i));
  let fit = () => 1;
  for (let pass = 0; pass < 4 && use.length > 60; pass++) {
    const m = Array.from({ length: 8 }, (_, r) => Array.from({ length: 9 }, (_, c) => (r === c && r ? use.length * (r < 4 ? 0.004 : 0.02) : 0)));
    for (const i of use) {
      const t = lightTerms(normals[i]), b = brightness(colors[i]);
      for (let r = 0; r < 8; r++) { for (let c = 0; c < 8; c++) m[r][c] += t[r] * t[c]; m[r][8] += t[r] * b; }
    }
    const k = solve(m);
    fit = (n) => Math.max(0.01, lightTerms(n).reduce((s, x, i) => s + x * k[i], 0));
    use = use.filter((i) => { const ratio = brightness(colors[i]) / fit(normals[i]); return ratio > 0.72 && ratio < 1.35; }); // leave out beards, hair and glare
  }
  const usual = median(normals.map(fit));
  return normals.map((n) => clamp(fit(n) / usual, 0.42, 1.8) ** 0.88);
}

function pointNormals(points) {
  const out = points.map(() => V());
  for (const [a, b, c] of triangles) {
    const n = points[b].clone().sub(points[a]).cross(points[c].clone().sub(points[a]));
    for (const i of [a, b, c]) out[i].add(n);
  }
  return out.map((n) => n.normalize());
}

const far = (p, q) => Math.hypot((p[0] - q[0]) * 0.6, (p[1] - q[1]), (p[2] - q[2]) * 0.5);
const toScreen = (c) => new THREE.Color(...c).getRGB({}, THREE.SRGBColorSpace);
const bytes = (c) => { const s = toScreen(c); return [s.r * 255, s.g * 255, s.b * 255]; };
function guessHair(image, raw, skin) {
  const up = raw[10].clone().sub(raw[152]);
  const x = raw[10].x, y = -raw[10].y, s = up.length() * 0.9;
  const above = new Photo(image, { x: x - s / 2, y: y - s * 0.8, w: s, h: s });
  // Walk up from the forehead until the skin stops, then look at what comes next.
  const spots = [];
  for (const i of [10, 109, 338, 67, 297]) {
    let start = null;
    for (let k = 0; k < 0.4; k += 0.02) {
      const c = above.color(above.uv(raw[i].clone().addScaledVector(up, k)), 4);
      if (!c) break;
      const hair = far(bytes(c), bytes(skin)) > 34;
      if (hair) start ??= k; else if (k - start < 0.05) start = null;
      if (start !== null && k - start > 0.03) spots.push(c);
      if (start !== null && k - start > 0.13) break;
    }
  }
  if (spots.length < 6) return null; // no hair visible there
  const seen = bytes([0, 1, 2].map((k) => median(spots.map((c) => c[k]))));
  if (Math.max(...seen) < 78 && Math.max(...seen) - Math.min(...seen) < 24) return 'black';
  const natural = HAIR_COLORS.filter((h) => !['pink', 'blue', 'green'].includes(h.id));
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return natural.reduce((a, b) => (far(seen, rgb(b.hex)) < far(seen, rgb(a.hex)) ? b : a)).id;
}

function eyeColor(photo, raw, eye) {
  if (raw.length < 478) return null;
  const at = middle(eye.map((i) => raw[i]));
  const start = raw[468].distanceTo(at) < raw[473].distanceTo(at) ? 468 : 473;
  const c = raw[start], r = middle([1, 2, 3, 4].map((k) => V(raw[start + k].distanceTo(c)))).x;
  const seen = [];
  const inside = (x, y) => { // is this spot between the eyelids?
    let odd = false;
    eye.forEach((i, n) => { const p = raw[i], q = raw[eye[(n + 1) % eye.length]]; if ((p.y > y) !== (q.y > y) && x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x) odd = !odd; });
    return odd;
  };
  for (let i = 0; i < 96; i++) {
    const t = (i / 32) * Math.PI * 2, k = 0.55 + Math.floor(i / 32) * 0.12, x = c.x + Math.cos(t) * r * k, y = c.y + Math.sin(t) * r * k;
    if (!inside(x, y - r * 0.18) || !inside(x, y + r * 0.3)) continue; // keep away from lashes and lid shadows
    const color = photo.color(photo.uv(V(x, y)), 0);
    if (color) seen.push(color);
  }
  if (seen.length < 8) return null;
  seen.sort((a, b) => brightness(a) - brightness(b)); // skip the pupil and shiny spots
  const good = seen.slice(Math.floor(seen.length * 0.25), Math.ceil(seen.length * 0.8));
  return [0, 1, 2].map((k) => median(good.map((s) => s[k])));
}

// Glasses show up as thin dark lines across the nose and under the eyes.
function wearsGlasses(photo, raw) {
  const dip = (from, to) => {
    const line = Array.from({ length: 41 }, (_, i) => brightness(photo.color(photo.uv(raw[from].clone().lerp(raw[to], i / 40)), 1) ?? [1, 1, 1]));
    let best = 0;
    for (let i = 5; i < 36; i++) best = Math.max(best, 1 - line[i] / Math.min(Math.max(...line.slice(0, i)), Math.max(...line.slice(i + 1))));
    return best;
  };
  return dip(9, 195) > 0.6 && Math.max(dip(230, 205), dip(450, 425)) > 0.4;
}
// The part of the face that glasses can cover: around the eyes, but not the eyes or brows themselves.
const frameZone = (c) => smooth(c.y, -1.6, -0.6) * (1 - smooth(c.y, 4.0, 4.8)) * smooth(near(average, [...EYE_L, ...EYE_R], c, 1) * -1, -0.75, -0.2);

// ---------- Building the head ----------
// Numbers carried by every point while the face is being smoothed.
const F = { x: 0, y: 1, z: 2, u: 3, v: 4, mu: 5, mv: 6, side: 7, ring: 8, upper: 9, brow: 10, lips: 11, oil: 12, beard: 13, light: 14, mlight: 15, blush: 16, dim: 17, frame: 18 };
const near = (points, ids, p, width) => Math.exp(-((Math.min(...ids.map((i) => points[i].distanceTo(p))) / width) ** 2));

// `base` is the same person's normal face, so every expression sits on the same skull.
export function buildFace(image, points, { base = null, size = 2048 } = {}) {
  const raw = points?.map((p) => V(p.x, p.y, p.z)) ?? null;
  const flat = Boolean(image) && !raw; // a photo with no face in it
  const fit = raw ? lineUp(raw) : null;
  const real = raw ? raw.slice(0, 468).map(fit.place) : average.map((p) => p.clone());

  // --- toy proportions ---
  const p = real.map((q, i) => {
    const c = average[i];
    const more = q.clone().sub(c).multiplyScalar(CHARACTER);
    return V(c.x + more.x, c.y + more.y, c.z + clamp(more.z * 0.55, -1.2, 1.2));
  });
  const scale = base?.scale ?? FACE_HEIGHT / (p[10].y - p[152].y);
  const drop = base?.drop ?? CHIN - p[152].y * scale;
  for (const q of p) q.set(q.x * scale * 1.05, q.y * scale + drop, (q.z + 2.44) * scale + 0.07);
  if (flat) for (const q of p) q.z = lerp(q.z, 0.56 - q.x * q.x * 1.1 - (q.y + 0.1) ** 2 * 0.6, 0.9);
  else {
    for (const eye of [EYE_R, EYE_L]) {
      const c = middle(eye.map((i) => p[i]));
      for (const q of p) {
        const k = 1 + (BIG_EYES - 1) * (1 - smooth(Math.hypot(q.x - c.x, q.y - c.y), 0.08, 0.24));
        q.x = c.x + (q.x - c.x) * k; q.y = c.y + (q.y - c.y) * k;
      }
    }
  }

  // --- colors from the photo ---
  let photo = null, light = p.map(() => 1), skin = [0.86, 0.5, 0.26], beard = 0, hairGuess = null, eyes = null;
  let uv = p.map(() => [0.5, 0.5]);
  let side = p.map(() => 0), dim = p.map(() => 0), glasses = false;
  if (raw) {
    const xs = raw.slice(0, 468).map((q) => q.x), ys = raw.slice(0, 468).map((q) => -q.y);
    const pad = (Math.max(...ys) - Math.min(...ys)) * 0.08;
    const box = { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad };
    box.w = Math.max(...xs) + pad - box.x; box.h = Math.max(...ys) + pad - box.y;
    photo = new Photo(image, box);
    uv = raw.slice(0, 468).map((q) => photo.uv(q));
    const colors = uv.map((q) => photo.color(q));
    light = findLight(colors, pointNormals(real));
    const clean = colors.map((c, i) => c?.map((x) => x / light[i]) ?? null);
    const usual = (ids) => { const l = ids.map((i) => clean[i]).filter(Boolean); return l.length ? [0, 1, 2].map((k) => median(l.map((c) => c[k]))) : null; };
    skin = usual([50, 280, 101, 330, 205, 425, 36, 266, 118, 347, 151, 9, 108, 337, 195]) ?? skin;
    // A beard shows up as most of the jaw and chin being darker than the cheeks.
    const jaw = [152, 175, 199, 200, 18, 148, 377, 176, 400, 32, 262, 170, 395, 169, 394, 210, 430, 211, 431, 164, 165, 391];
    beard = smooth(jaw.filter((i) => clean[i] && brightness(clean[i]) < brightness(skin) * 0.74).length / jaw.length, 0.4, 0.75);
    hairGuess = guessHair(image, raw, skin);
    eyes = [EYE_R, EYE_L].map((e) => eyeColor(photo, raw, e));
    // If the head was turned, borrow the hidden side from the side we can see.
    const facing = pointNormals(raw.slice(0, 468)).map((n) => smooth(n.z, 0.08, 0.45));
    side = facing.map((f, i) => (1 - f) * facing[MIRROR[i]]);
    dim = facing.map((f, i) => 1 - Math.max(f, facing[MIRROR[i]] * 0.8)); // seen edge-on, so blurry
    glasses = wearsGlasses(photo, raw);
  } else if (flat) {
    const w = Math.min(image.width, image.height * 0.8), h = w / 0.8;
    photo = new Photo(image, { x: (image.width - w) / 2, y: (image.height - h) / 2, w, h });
    uv = p.map((q) => [0.5 + q.x / 1.1, 0.5 + (q.y + 0.13) / 1.18]);
    skin = [0, 1, 2].map((k) => median([[0.5, 0.5], [0.42, 0.45], [0.58, 0.45]].map((q) => photo.color(q, 4)[k])));
  }

  // --- smoothing ---
  const eyeIds = [...EYE_L, ...EYE_R];
  const rows = p.map((q, i) => {
    const y = average[i].y, m = MIRROR[i];
    const lips = near(average, [...LIPS_OUT, ...LIPS_IN], average[i], 0.45) * (ring[i] > 2 ? 1 : 0);
    const inBeard = smooth(-y, 1.2, 2.6) * (1 - lips) * (1 - near(average, [2, 98, 327, 1, 4], average[i], 0.7));
    return [q.x, q.y, q.z, ...uv[i], ...uv[m], side[i], ring[i], smooth(y, -1, 1.5) * (1 - smooth(ring[i], 2.5, 4.5)) * (1 - near(average, [...BROW_L, ...BROW_R].flat(), average[i], 0.5)),
      near(average, [...BROW_L, ...BROW_R].flat(), average[i], 0.5), lips,
      Math.max(near(average, [1, 4, 5, 195, 6, 168], average[i], 1.5), near(average, [9, 151, 8, 108, 337], average[i], 2.2), near(average, [199, 175], average[i], 1) * 0.6),
      inBeard * (1 - near(average, eyeIds, average[i], 1)), light[i], light[m],
      Math.max(near(average, [50, 280, 205, 425], average[i], 1.7), near(average, [1, 4], average[i], 1.2) * 0.8),
      dim[i], glasses ? frameZone(average[i]) : 0];
  });
  const mesh = smoothFace(rows, 2);
  const [oval, loopR, loopL, mouth] = mesh.loops;
  const points3 = mesh.rows.map((r) => V(r[0], r[1], r[2]));
  const info = mesh.rows.map((r) => ({ ao: 1, thin: 0, wet: 0, far: 0, soft: 0.85 * (1 - smooth(r[F.ring], 0, 1.7)), row: r }));
  const tris = mesh.tris;
  const add = (point, extra) => { points3.push(point); info.push({ ao: 1, thin: 0, wet: 0, far: 0, soft: 0, row: null, ...extra }); return points3.length - 1; };
  const ways = new Set(tris.flatMap(([a, b, c]) => [`${a}_${b}`, `${b}_${c}`, `${c}_${a}`]));
  // Joins two rows of points with triangles that face the same way as their neighbours.
  const strip = (from, to, flip) => {
    for (let i = 0; i < from.length; i++) {
      const j = (i + 1) % from.length;
      const quad = [[from[i], to[i], to[j]], [from[i], to[j], from[j]]];
      for (const t of quad) tris.push(flip ? t : [t[0], t[2], t[1]]);
    }
  };
  const flipOf = (loop) => ways.has(`${loop[0]}_${loop[1]}`);
  const fan = (loop, mid, flip) => loop.forEach((a, i) => { const b = loop[(i + 1) % loop.length]; tris.push(flip ? [a, mid, b] : [a, b, mid]); });

  // --- eyes: lids that wrap around a real eyeball ---
  const balls = [];
  for (const loop of [loopR, loopL]) {
    const c = middle(loop.map((i) => points3[i])), flip = flipOf(loop);
    if (flat) { fan(loop, add(c.clone(), { row: mix(loop.map((i) => info[i].row)) }), flip); continue; }
    const xs = loop.map((i) => points3[i].x);
    const wide = Math.max(...xs) - Math.min(...xs), R = wide * 0.59;
    const lid = R * 1.05;
    const inner = loop.filter((i) => Math.abs(points3[i].x - c.x) < wide * 0.33);
    c.z = inner.reduce((s, i) => s + points3[i].z - Math.sqrt(Math.max(0, lid * lid - (points3[i].x - c.x) ** 2 - (points3[i].y - c.y) ** 2)), 0) / inner.length;
    const rim = loop.map((i) => points3[i].clone());
    for (let i = 0; i < mesh.rows.length; i++) {
      const q = points3[i], away = Math.hypot(q.x - c.x, q.y - c.y);
      if (away > lid * 1.6) continue;
      const d = Math.min(...rim.map((r) => Math.hypot(r.x - q.x, r.y - q.y)));
      const above = q.y > c.y ? 1 : 0;
      const cover = c.z + Math.sqrt(Math.max(0, (lid + 0.006 * smooth(d, 0, 0.012)) ** 2 - away * away));
      const w = (1 - smooth(d, 0.012, 0.075)) * (1 - smooth(away, lid * 0.82, lid * 1.12));
      if (w > 0) q.z = lerp(q.z, Math.max(cover, q.z - 0.03), w);
      q.z -= above * 0.008 * Math.exp(-(((d - 0.034) / 0.009) ** 2)) * (1 - smooth(away, lid * 0.8, lid * 1.3)); // the fold above the lid
      info[i].ao = Math.min(info[i].ao, 1 - 0.3 * Math.exp(-((d / 0.03) ** 2)) * above);
    }
    const lidRow = (shrink, radius, extra) => loop.map((i) => {
      const q = points3[i].clone().sub(c); const xy = Math.hypot(q.x, q.y) * shrink, k = shrink;
      return add(V(c.x + q.x * k, c.y + q.y * k, c.z + Math.sqrt(Math.max(0.0001, radius * radius - xy * xy))), { ...extra, row: null, uvOf: i });
    });
    const r1 = lidRow(0.975, R * 1.035, { wet: 0.7, ao: 0.85 }), r2 = lidRow(0.95, R * 0.995, { wet: 1, ao: 0.6 }), r3 = lidRow(0.95, R * 0.9, { wet: 1, ao: 0.4 });
    strip(loop, r1, flip); strip(r1, r2, flip); strip(r2, r3, flip);
    balls.push({ center: c, radius: R, rim: r1.map((i) => points3[i].clone()) });
  }

  // --- mouth: lips roll inwards, and the teeth sit behind them ---
  {
    const flip = flipOf(mouth), c = middle(mouth.map((i) => points3[i]));
    const open = Math.max(0, points3[13].y - points3[14].y);
    const rowMid = mix(mouth.map((i) => info[i].row));
    let last = mouth;
    const depth = flat ? 0 : 0.022 + open * 0.16;
    for (let k = 1; k < 7; k++) {
      const t = k / 7, back = depth * smooth(k, 0, 2.2);
      const now = mouth.map((i) => {
        const q = points3[i];
        const s = 1 - t;
        return add(V(c.x + (q.x - c.x) * s, c.y + (q.y - c.y) * s, lerp(q.z, c.z + 0.012 * (1 - s * s), t * 0.6) - back), {
          row: info[i].row.map((x, n) => lerp(rowMid[n], x, s)), thin: flat ? 0 : -1, ao: flat ? 1 : lerp(0.3, 0.85, smooth(t, 0.12, 0.6)),
        });
      });
      strip(last, now, flip); last = now;
    }
    fan(last, add(V(c.x, c.y, points3[last[0]].z), { row: rowMid, thin: flat ? 0 : -1, ao: flat ? 1 : 0.85 }), flip);
  }

  // --- nostrils ---
  if (!flat) {
    for (const ids of NOSTRILS) {
      const c = middle(ids.map((i) => points3[i]));
      for (let i = 0; i < mesh.rows.length; i++) {
        const w = Math.exp(-((points3[i].distanceTo(c) / 0.021) ** 2));
        if (w < 0.01) continue;
        points3[i].add(V(0, 0.034 * w, -0.012 * w));
        info[i].ao *= 1 - 0.75 * w;
      }
    }
  }

  // --- the rest of the head grows out of the edge of the face ---
  const a = base?.width ?? clamp(Math.max(...OVAL.map((i) => Math.abs(points3[i].x))) * 1.065, 0.46, 0.62);
  const skull = new Skull(oval.map((i) => points3[i]), a);
  const ROWS = 36, loft = [];
  let last = oval;
  const flip = flipOf(oval), u = V();
  for (let k = 1; k < ROWS; k++) {
    const t = k / ROWS;
    const now = skull.edge.map(({ around, tilt }) => {
      const angle = lerp(tilt, Math.PI, t);
      u.set(Math.cos(around) * Math.sin(angle), Math.sin(around) * Math.sin(angle), Math.cos(angle));
      return add(skull.point(u), { far: t, around, soft: 0.85 * (1 - smooth(t, 0, 0.22)) });
    });
    strip(last, now, flip); last = now; loft.push(now);
  }
  // The very back is closed with one point per slice, so the skin picture never folds over itself.
  const back = last.map(() => add(skull.point(V(0, 0, -1)), { far: 1, soft: 0, back: true }));
  loft.push(back);
  last.forEach((i, k) => { const j = (k + 1) % last.length; tris.push(flip ? [i, back[k], last[j]] : [i, last[j], back[k]]); });

  relax(points3, tris, info.map((n) => n.soft));

  // --- where every point sits on the skin picture: the face in the middle, the back of the head around the edge ---
  const spread = (q) => 1 + 0.5 * clamp(0.34 - q.z, 0, 0.6);
  const flatXY = (q) => [q.x * spread(q), q.y + 0.125];
  const reach = Math.max(...oval.map((i) => Math.hypot(...flatXY(points3[i])))) / 0.375;
  const place = (q) => flatXY(q).map((n) => 0.5 + n / reach);
  const rimUV = oval.map((i) => place(points3[i]));
  const atlas = points3.map((q, i) => (info[i].far ? null : place(q)));
  loft.forEach((row, k) => row.forEach((id, j) => {
    const [x, y] = rimUV[j].map((n) => n - 0.5), len = Math.hypot(x, y), r = lerp(len, 0.492, (k + 1) / ROWS);
    atlas[id] = [0.5 + (x / len) * r, 0.5 + (y / len) * r];
  }));
  atlas.forEach((q, i) => { if (info[i].uvOf !== undefined) atlas[i] = atlas[info[i].uvOf]; });

  // --- ears ---
  const faceCount = points3.length;
  const ear = earShape();
  const EAR = 0.205;
  for (const s of [1, -1]) {
    const first = points3.length;
    const top = points3[s > 0 ? 356 : 127], low = points3[s > 0 ? 361 : 132];
    const y = lerp(low.y, top.y, 0.56);
    const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, s * 0.42, s * -0.1, 'YXZ'));
    const root = skull.point(skull.toward(V(s * a, y, -0.035)));
    root.x -= s * 0.004;
    for (const e of ear.points) {
      const q = V(e.p.z * EAR * 0.9 * s, e.p.y * EAR, (e.p.x - 0.42) * EAR).applyQuaternion(tilt).add(root); // turned to lean back and stick out
      add(q, { ao: e.shade, thin: e.thin, ear: true });
      atlas.push([0.5 + s * (0.445 + e.p.x * 0.03), 0.5 + e.p.y * 0.05]); // plain skin from the side of the head
    }
    for (const [i, j, k] of ear.tris) tris.push(s > 0 ? [first + i, first + k, first + j] : [first + i, first + j, first + k]);
  }

  // --- done: make the 3D shape ---
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points3.flatMap((q) => [q.x, q.y, q.z]), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(atlas.flat(), 2));
  if (!flat) for (const corner of [points3[78], points3[308]]) { // mouth corners are deep creases, so they stay dark instead of glinting
    points3.forEach((p, i) => { if (Math.abs(p.y - corner.y) < 0.08) info[i].ao *= lerp(0.3, 1, smooth(p.distanceTo(corner), 0.008, 0.062)); });
  }
  geometry.setAttribute('mask', new THREE.Float32BufferAttribute(info.flatMap((n) => [n.ao, n.thin, n.wet, n.far]), 4));
  geometry.setAttribute('scalp', new THREE.Float32BufferAttribute(new Float32Array(points3.length * 2), 2));
  const row = (k, plain = 0) => info.map((n) => n.row?.[k] ?? plain);
  geometry.setIndex(tris.flat());
  geometry.computeVertexNormals();
  info.forEach((n, i) => { if (n.back) geometry.attributes.normal.setXYZ(i, 0, 0, -1); });
  geometry.computeBoundingSphere();

  const hidden = info.map((n) => n.row);
  const skinMaps = bakeSkin({
    geometry, size, skin, photo: photo?.canvas ?? null, flat, beard,
    faceTris: tris.filter((t) => t.every((i) => i < faceCount && hidden[i])),
    rows: { photoUv: [row(F.u), row(F.v)], mirrorUv: [row(F.mu), row(F.mv)], blend: [row(F.side), row(F.ring), row(F.upper)], light: [row(F.light, 1), row(F.mlight, 1), row(F.dim), row(F.frame)], zones: [row(F.brow), row(F.lips), row(F.oil), row(F.blush)] },
  });

  const spot = (...ids) => middle(ids.map((i) => points3[i]));
  const v = (i) => points3[i].clone();
  return {
    found: Boolean(raw), geometry, ...skinMaps, width: a, scale, drop, skull, skin: new THREE.Color(...skin).getStyle(), skinColor: skin, beard, glasses, hairGuess, eyes, balls,
    // Used to grow eyebrows, lashes and beards on the finished shape.
    surface: { tris: mesh.tris.slice(0, triangles.length * 16), points: points3, normals: geometry.attributes.normal, rows: mesh.rows, F, photo, loops: { right: loopR, left: loopL } },
    spots: {
      eyeR: spot(33, 133, 159, 145), eyeL: spot(263, 362, 386, 374),
      eyeSize: (points3[33].distanceTo(points3[133]) + points3[263].distanceTo(points3[362])) / 2,
      mouth: spot(13, 14, 61, 291), mouthSize: points3[61].distanceTo(points3[291]),
      browR: v(105), browL: v(334), forehead: v(151), cheekL: v(280), cheekR: v(50),
    },
  };
}

function mix(rows) { return rows[0].map((_, k) => rows.reduce((s, r) => s + r[k], 0) / rows.length); }

// Irons out the join between the face and the skull.
function relax(points, tris, soft, times = 14) {
  const list = soft.map((s, i) => (s > 0.01 ? i : -1)).filter((i) => i >= 0);
  const links = new Map(list.map((i) => [i, new Set()]));
  for (const t of tris) for (let k = 0; k < 3; k++) { const l = links.get(t[k]); if (l) { l.add(t[(k + 1) % 3]); l.add(t[(k + 2) % 3]); } }
  const s = V();
  for (let n = 0; n < times; n++) {
    const next = list.map((i) => { s.set(0, 0, 0); for (const j of links.get(i)) s.add(points[j]); return s.clone().divideScalar(links.get(i).size); });
    list.forEach((i, k) => points[i].lerp(next[k], soft[i] * 0.6));
  }
}
