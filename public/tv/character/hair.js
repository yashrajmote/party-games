// Hair made of hundreds of combed locks. Each lock is a curved ribbon that carries many fine strands.
import * as THREE from 'three';
import { vinyl } from '../engine/stage.js';
import { buildCap } from './cap.js';

const { clamp, lerp, smoothstep: smooth } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// ---------- Where hair grows ----------
// Height of the hairline, going from the middle of the forehead (0 degrees) round to the back (180).
const LINE = [[0, 0.44], [22, 0.435], [40, 0.4], [54, 0.29], [64, 0.1], [73, -0.03], [80, 0.1], [92, 0.15], [106, 0.08], [120, -0.16], [142, -0.34], [180, -0.38]];
export function hairline(p) {
  const deg = Math.abs(Math.atan2(p.x, p.z)) * 57.2958;
  let i = 1;
  while (i < LINE.length - 1 && LINE[i][0] < deg) i++;
  const [a, ya] = LINE[i - 1], [b, yb] = LINE[i], t = clamp((deg - a) / (b - a), 0, 1);
  return lerp(ya, yb, t * t * (3 - 2 * t));
}
const wobble = (p) => 0.012 * Math.sin(p.x * 31 + 1) + 0.008 * Math.sin(p.x * 67 + p.z * 40);

// ---------- The styles ----------
// comb: which way a lock wants to go. lift: how high it floats above the head. t runs from root (0) to tip (1).
// Long hair is combed sideways first, and only falls once it is past the face.
const falling = (q, t) => Math.max(smooth(Math.abs(q.x), 0.27, 0.43), smooth(-q.z, -0.05, 0.25)) * smooth(t, 0.02, 0.16);
const away = (p, from) => p.clone().sub(from).normalize();
const sideways = (x) => Math.sign(x || 1) * clamp(Math.abs(x), 0.4, 1); // near a parting, hair still leans to one side
const CROWN = V(0.06, 0.66, -0.42);
const STYLES = {
  buzz: {
    count: 9000, steps: 2, width: 0.0085, thin: true,
    lock: (p, n, r) => ({ length: 0.04 + r() * 0.03, comb: () => away(p, CROWN).addScaledVector(n, 0.8).add(V((r() - 0.5) * 0.5, 0, 0.3)), lift: null }),
  },
  short: {
    count: 900, steps: 8, width: 0.075,
    lock: (p, n, r) => {
      const top = smooth(p.y, 0.3, 0.52), front = smooth(p.z, 0.05, 0.4) * top;
      const length = lerp(0.17, 0.36, top) + front * 0.06, high = lerp(0.035, 0.1, top) + front * 0.07;
      return {
        length: length * (0.8 + r() * 0.35),
        comb: (q, t) => V(lerp(p.x * 0.7, 0.75, top), lerp(-1, 0.1, top), lerp(-0.35, 0.35 - front * 0.75, top)).addScaledVector(n, front * (0.9 - t)),
        lift: (t) => high * Math.sin(Math.min(1, t * 1.35 + 0.12) * 1.75),
      };
    },
  },
  messy: {
    count: 900, steps: 15, width: 0.08, wave: 0.03, waves: 1.7,
    lock: (p, n, r) => {
      const top = smooth(p.y, 0.25, 0.55), front = smooth(p.z, 0.0, 0.42) * top, way = sideways((p.x + 0.07) / 0.13);
      return {
        length: (lerp(0.42, 0.86, top) - smooth(-p.z, 0.2, 0.6) * 0.1) * (0.8 + r() * 0.35),
        comb: (q, t) => V(way * lerp(1.15, 0.35, t), lerp(0.75 * front, -1.15, smooth(t, 0.12, 0.62)), lerp(-0.35, -0.6, t)),
        lift: (t) => (0.1 + front * 0.11) * Math.sin(Math.min(1, t * 1.5 + 0.12) * 1.9) + 0.03,
      };
    },
  },
  shag: {
    count: 800, steps: 19, width: 0.075, curl: 0.034, curls: 3,
    lock: (p, n, r) => {
      const fringe = smooth(p.z, 0.3, 0.46) * smooth(p.y, 0.3, 0.42) * (Math.abs(p.x) < 0.3 ? 1 : 0), way = sideways((p.x - 0.02) / 0.12);
      if (fringe > 0.5) return { length: 0.34 + r() * 0.16, comb: (q, t) => V(way * (0.35 + Math.abs(p.x) * 2), lerp(0.15, -1.1, smooth(t, 0.05, 0.4)), lerp(0.8, -0.1, t)), lift: (t) => 0.075 + 0.05 * Math.sin(t * 2.6) };
      return {
        length: (0.85 + r() * 0.4) * lerp(0.8, 1.05, smooth(p.y, 0, 0.5)),
        comb: (q, t) => { const f = falling(q, t); return V(way * lerp(0.9, 0.2, f), lerp(0.15, -1.2, f), lerp(-0.45, -0.04, f) - (p.z < 0 ? 0.3 : 0)); },
        lift: (t) => 0.09 + 0.12 * smooth(t, 0, 0.35), clear: 0.45,
      };
    },
  },
  curly: {
    count: 640, steps: 17, width: 0.055, curl: 0.043, curls: 3.2,
    lock: (p, n, r) => ({ length: 0.36 + r() * 0.16, comb: (q, t) => n.clone().multiplyScalar(1.1 - t).add(V((r() - 0.5) * 0.8, lerp(0.5, -0.7, t), (r() - 0.5) * 0.8)), lift: (t) => 0.21 * Math.sin(Math.min(1, t * 1.3) * 1.9) }),
  },
  spiky: {
    count: 620, steps: 6, width: 0.062, clump: 0.65,
    lock: (p, n, r) => {
      const top = smooth(p.y, 0.15, 0.5);
      return { length: lerp(0.15, 0.34, top) * (0.85 + r() * 0.35), comb: () => n.clone().add(V(0, 0.75, 0.12)).add(V(0, (1 - top) * -0.9, -(1 - top) * 0.5)), lift: null };
    },
  },
  bob: {
    count: 640, steps: 15, width: 0.09, part: 0.09,
    lock: (p, n, r) => {
      const way = p.x > 0.09 ? 1 : -1;
      return {
        length: (0.5 + Math.max(0, p.y + 0.32) * 0.92) * (0.95 + r() * 0.07),
        comb: (q, t) => { const f = falling(q, t); return V(way * lerp(1, 0.08, f) - smooth(t, 0.84, 1) * way * 1.5, lerp(0.1, -1, f), p.z > 0.1 ? lerp(-0.38, -0.02, f) : -0.4 * (1 - t)); },
        lift: (t) => 0.055 + 0.035 * Math.sin(t * 3), clear: 0.44,
      };
    },
  },
  long: {
    count: 860, steps: 20, width: 0.085, wave: 0.02, waves: 1.6, part: 0.03,
    lock: (p, n, r) => {
      const way = p.x > 0.03 ? 1 : -1;
      return {
        length: (1.12 + Math.max(0, p.y + 0.38) * 0.98) * (0.88 + r() * 0.16),
        comb: (q, t) => { const f = falling(q, t); return V(way * lerp(1, 0.04, f), lerp(0.12, -1.1, f), p.z > 0.05 ? lerp(-0.4, 0.03, f) : lerp(-0.45, 0, t)); },
        lift: (t) => 0.045 + 0.03 * Math.sin(t * 3), clear: 0.43,
      };
    },
  },
  ponytail: { tie: V(0, 0.12, -0.68), count: 900, steps: 11, width: 0.058 },
  bun: { tie: V(0, 0.66, -0.36), count: 900, steps: 11, width: 0.058 },
  mohawk: {
    count: 330, steps: 8, width: 0.075, only: (p) => Math.abs(p.x) < 0.12 && p.y > -0.2, clump: 0.3,
    lock: (p, n, r) => ({ length: (0.42 + 0.1 * smooth(p.z, -0.2, 0.4)) * (0.85 + r() * 0.25), comb: (q, t) => n.clone().add(V(-p.x * 2.5, 0.5, -0.55 * t)), lift: null }),
  },
  cap: { base: 'short', only: (p) => p.y < 0.3 && p.z < 0.42 },
  bald: null,
};

// ---------- Growing the locks ----------
class Grower {
  constructor(skull, seed = 3) {
    this.skull = skull; this.seed = seed;
    this.out = { position: [], normal: [], uv: [], color: [], strand: [], shade: [] }; this.index = [];
    this.rnd = () => { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; };
  }

  // Follows the comb direction in small steps, staying just above the head.
  path(root, normal, { length, comb, lift, clear = 0 }, steps, layer) {
    const { skull } = this, fine = steps > 3 ? 2 : 1, step = length / steps / fine, p = root.clone().addScaledVector(normal, -0.02), dir = normal.clone();
    let line = []; const outs = [], u = V(), s = V(), n = normal.clone();
    for (let k = 0; k <= steps * fine; k++) {
      const t = k / steps / fine;
      if (k % fine === 0) { line.push(p.clone()); outs.push(n.clone()); }
      const want = comb(p, t);
      skull.toward(p, u); skull.point(u, s); skull.out(u, n);
      const high = p.length() - s.length();
      if (lift) {
        want.addScaledVector(n, -want.dot(n) * (p.y > -0.3 ? 0.85 : 0.2)).normalize();
        want.addScaledVector(n, clamp((lift(t) * layer + 0.012 - high) * 14, -0.9, 1.6) * (p.y > -0.42 ? 1 : 0));
      }
      dir.lerp(want.normalize(), fine === 1 ? 0.6 : 0.3).normalize();
      p.addScaledVector(dir, step);
      if (clear && p.y < 0.2 && p.z > -0.08 && Math.abs(p.x) < clear + layer * 0.07) p.x += (Math.sign(root.x) * (clear + layer * 0.07) - p.x) * 0.35; // stay out of the face
      skull.toward(p, u); skull.point(u, s);
      const low = s.length() + 0.012 + 0.03 * layer * Math.min(1, t * 4);
      if (k && p.length() < low) p.setLength(lerp(p.length(), low, 0.7));
    }
    for (let k = 0; k < 2; k++) line = line.map((q, i) => (i && i < line.length - 1 ? q.clone().multiplyScalar(2).add(line[i - 1]).add(line[i + 1]).divideScalar(4) : q)); // rounds off corners
    return { line, outs, inFace: Boolean(clear) && line.some((q) => (q.y < 0.05 && q.z > 0.12 && Math.abs(q.x) < clear * 0.86) || (q.y < 0.33 && q.z > 0.3 && Math.abs(q.x) < 0.27)) };
  }

  // Wraps a ribbon of hair around a path.
  ribbon({ line, outs }, { width, thick = 0.32, layer = 1, curl = 0, curls = 0, wave = 0, waves = 0, twist = 0, taper = 1, thin = false }) {
    const { out, index, rnd } = this, K = line.length - 1, C = thin ? 1 : this.across;
    const first = out.position.length / 3, spin = rnd() * 6.283, shift = rnd(), hand = rnd() < 0.5 ? -1 : 1;
    const pts = line.map((p) => p.clone());
    const long = line.reduce((sum, p, i) => (i ? sum + p.distanceTo(line[i - 1]) : 0), 0), fade = Math.min(1, 0.4 / long); // roots and tips fade over the same distance on short and long hair
    const T = V(), N = V(), S = V();
    const frame = (k) => {
      T.copy(line[Math.min(K, k + 1)]).sub(line[Math.max(0, k - 1)]).normalize();
      N.copy(outs[k]).addScaledVector(T, -outs[k].dot(T)); if (N.lengthSq() < 0.01) N.set(0, 0, 1).addScaledVector(T, -T.z);
      N.normalize(); S.crossVectors(T, N).normalize();
    };
    for (let k = 0; k <= K; k++) {
      const t = k / K, a = spin + hand * t * Math.PI * 2 * (curls || waves);
      frame(k);
      if (curl) { const r = curl * smooth(t, 0, 0.2) * (1 - 0.25 * t); pts[k].addScaledVector(S, Math.cos(a) * r).addScaledVector(N, (Math.sin(a) + 0.6) * r); }
      if (wave) pts[k].addScaledVector(S, Math.sin(a) * wave * smooth(t, 0, 0.3)).addScaledVector(N, Math.cos(a * 0.9) * wave * 0.5 * t);
    }
    const tone = 0.8 + rnd() * 0.42, warm = (rnd() - 0.5) * 0.12, roll = (rnd() - 0.5) * 0.7 + twist;
    const m = V(), nn = V();
    for (let k = 0; k <= K; k++) {
      const t = k / K;
      frame(k);
      T.copy(pts[Math.min(K, k + 1)]).sub(pts[Math.max(0, k - 1)]).normalize();
      S.crossVectors(T, N).normalize(); N.crossVectors(S, T).normalize();
      const w = width * lerp(thin ? 1 : 0.42, 1, smooth(t, 0, 0.3 * fade)) * lerp(1, 0.4, smooth(t, 1 - 0.45 * Math.min(1, fade * 2), 1) * taper) * 0.5;
      const c = Math.cos(roll * t), s = Math.sin(roll * t);
      for (let j = 0; j <= C; j++) {
        const x = (j / C) * 2 - 1, up = (1 - x * x) * w * thick * 2;
        m.copy(pts[k]).addScaledVector(S, x * w * c - up * s).addScaledVector(N, x * w * s + up * c);
        nn.copy(N).multiplyScalar(0.75).addScaledVector(outs[k], 0.45).addScaledVector(S, x * 0.75).normalize();
        out.position.push(m.x, m.y, m.z); out.normal.push(nn.x, nn.y, nn.z);
        out.uv.push(shift + (x * 0.5 + 0.5) * width * 4.2, t);
        out.color.push(tone * (1 + warm), tone, tone * (1 - warm));
        out.strand.push(T.x, T.y, T.z);
        out.shade.push(lerp(0.3, 1, smooth(t, 0, 0.34 * Math.min(1, fade * 1.6))) * lerp(0.5, 1, layer), x, fade, layer);
        if (k < K && j < C) { const q = first + k * (C + 1) + j; index.push(q, q + 1, q + C + 2, q, q + C + 2, q + C + 1); }
      }
    }
  }

  mesh(material) {
    const g = new THREE.BufferGeometry();
    for (const [name, list] of Object.entries(this.out)) g.setAttribute(name, new THREE.Float32BufferAttribute(list, { uv: 2, shade: 4 }[name] ?? 3));
    g.setIndex(this.index);
    const m = new THREE.Mesh(g, material);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
}

// Evenly spread places on the part of the head that grows hair.
function roots(skull, count, only, rnd) {
  const out = [], total = Math.round(count * 1.75), u = V();
  for (let i = 0; i < total; i++) {
    const y = 1 - (i / (total - 1)) * 1.75, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + rnd() * 0.25;
    u.set(Math.cos(a) * r, y, Math.sin(a) * r);
    const p = skull.point(u);
    const over = p.y - hairline(p) - wobble(p), edge = over < 0.07 && p.y > 0; // extra, finer locks along the hairline
    if (over < 0.004 || (only && !only(p))) continue;
    out.push({ p, n: skull.out(u), edge });
    if (edge && count < 2000 && count > 330) out.push({ p: p.clone().add(V((rnd() - 0.5) * 0.04, rnd() * 0.02, 0)), n: skull.out(u), edge });
  }
  return out;
}

// Extra locks on both sides of a parting, so only a thin line of scalp shows.
function parting(skull, x, rnd) {
  const out = [], u = V();
  for (let i = 0; i < 130; i++) {
    const a = lerp(-0.5, 1.15, rnd()), side = i % 2 ? 1 : -1;
    const p = skull.point(u.set(0, Math.cos(a), Math.sin(a)));
    skull.toward(p.setX(x + side * (0.006 + rnd() * 0.03)), u); skull.point(u, p);
    if (p.y > hairline(p) + 0.01) out.push({ p, n: skull.out(u), edge: false });
  }
  return out;
}

// detail: 1 is for close-ups. Lower numbers use fewer, wider locks, which look the same from far away.
export function buildHair(name, hex, playerColor, skull, detail = 1) {
  const group = new THREE.Group();
  let style = STYLES[name];
  if (!style) return group; // bald
  const { only } = style, cap = name === 'cap';
  if (style.base) style = STYLES[style.base];
  if (detail < 1) style = { ...style, count: Math.round(style.count * detail), width: style.width / detail ** 0.6, steps: Math.max(2, Math.round(style.steps * lerp(0.5, 1, detail))) };
  const g = new Grower(skull), { rnd } = g;
  g.across = detail < 1 ? 2 : 3;
  const places = roots(skull, style.count, only ?? style.only, rnd);
  if (style.part !== undefined && !only) places.push(...parting(skull, style.part, rnd));
  const look = (layer) => ({ thin: style.thin, width: style.width * (0.75 + rnd() * 0.5), layer, curl: style.curl, curls: (style.curls ?? 0) * (0.8 + rnd() * 0.4), wave: style.wave, waves: (style.waves ?? 0) * (0.8 + rnd() * 0.4) });

  if (style.tie) { // combed back to a hair tie
    const { tie } = style;
    for (const { p, n, edge } of places) {
      const layer = 0.35 + rnd() * 0.65, gap = p.distanceTo(tie), round = gap * (1 + gap * 0.22);
      const path = g.path(p, n, { length: round, comb: (q, t) => tie.clone().addScaledVector(n, 0.02).sub(q).normalize().addScaledVector(UP, name === 'ponytail' ? 0.12 * (1 - t) : 0.1), lift: (t) => 0.03 + 0.05 * Math.sin(t * 3.1) }, style.steps, layer);
      const last = path.line.length - 1;
      path.line.forEach((q, k) => q.lerp(tie, smooth(k / last, 0.72, 1) * 0.92));
      const shape = look(layer);
      if (edge) shape.width *= 0.6;
      g.ribbon(path, { ...shape, taper: 1.1 });
    }
    const side = V(1, 0, 0);
    if (name === 'ponytail') {
      for (let i = 0; i < 150; i++) {
        const a = rnd() * 6.283, r = Math.sqrt(rnd()), layer = 0.4 + r * 0.6, length = 0.62 + rnd() * 0.2, line = [], outs = [];
        for (let k = 0; k <= 12; k++) {
          const t = k / 12, fat = 0.035 + 0.1 * Math.sin(Math.min(1, t * 1.25) * 2.3) * (1 - t * 0.35), n = V(Math.cos(a), Math.sin(a) * 0.5, -Math.sin(a) * 0.85);
          line.push(tie.clone().add(V(Math.sin(t * 3 + 0.4) * 0.03, 0.1 * Math.sin(t * 3.4) - length * t ** 1.5, -0.24 * Math.sin(Math.min(1, t * 1.5) * 1.57) + 0.06 * t)).addScaledVector(n, fat * r)); outs.push(n);
        }
        g.ribbon({ line, outs }, { width: 0.06 + rnd() * 0.03, layer, wave: 0.012, waves: 1.3 });
      }
    } else {
      const c = tie.clone().add(V(0, 0.17, -0.1)), R = 0.17;
      for (let i = 0; i < 110; i++) { // locks wound round and round
        const line = [], outs = [], start = rnd() * 6.283, lat = Math.asin(rnd() * 1.7 - 0.85), turn = 1.6 + rnd() * 1.4;
        for (let k = 0; k <= 12; k++) {
          const t = k / 12, a = start + turn * t, b = lat + Math.sin(t * 3 + i) * 0.16, n = V(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)).applyAxisAngle(side, -0.5);
          line.push(c.clone().addScaledVector(n, R * (0.94 + rnd() * 0.02 + 0.08 * Math.sin(t * 3.14)))); outs.push(n);
        }
        g.ribbon({ line, outs }, { width: 0.07 + rnd() * 0.03, layer: 0.55 + rnd() * 0.45, thick: 0.4 });
      }
    }
    const band = new THREE.Mesh(new THREE.TorusGeometry(name === 'bun' ? 0.09 : 0.05, 0.024, 12, 30), vinyl(playerColor, { roughness: 0.6, clearcoat: 0.1 }));
    band.position.copy(tie).add(name === 'bun' ? V(0, 0.045, -0.03) : V(0, 0.01, -0.03));
    if (name === 'bun') band.rotation.x = Math.PI / 2 - 0.5;
    band.castShadow = true;
    group.add(band);
  } else {
    const tips = [];
    for (const { p, n, edge } of places) {
      const layer = 0.3 + rnd() * 0.7, plan = style.lock(p, n, rnd);
      const path = g.path(p, n, plan, style.steps, layer);
      if (style.clump) { // neighbouring tips stick together
        const tip = path.line.at(-1); let lead = tips.find((q) => q.distanceTo(tip) < 0.13);
        if (!lead) { lead = tip.clone(); tips.push(lead); }
        const last = path.line.length - 1;
        path.line.forEach((q, k) => q.addScaledVector(lead.clone().sub(tip), style.clump * (k / last) ** 1.6));
      }
      if (path.inFace) continue;
      const shape = look(layer);
      if (edge && !style.thin) shape.width *= 0.6;
      g.ribbon(path, shape);
    }
    if (name !== 'buzz' && !cap) { // a few loose hairs, because perfect hair looks fake
      for (let i = 0; i < 46; i++) {
        const { p, n } = places[Math.floor(rnd() * places.length)], plan = style.lock(p, n, rnd);
        const path = g.path(p, n, { ...plan, length: plan.length * 1.05 }, style.steps, 1.25);
        if (!path.inFace) g.ribbon(path, { ...look(1), width: 0.012, curl: (style.curl ?? 0) * 0.5, wave: 0.03, waves: 2 });
      }
    }
  }
  const locks = g.mesh(hairMaterial(hex)); locks.userData.locks = true;
  group.add(locks);
  if (cap) group.add(buildCap(skull, playerColor));
  return group;
}

// Colors the scalp under the hair, and adds the soft shadow hair leaves on the skin.
export function paintScalp(geometry, name) {
  const pos = geometry.attributes.position, scalp = geometry.attributes.scalp, mask = geometry.attributes.mask, p = V();
  const none = name === 'bald', deep = name === 'buzz' || name === 'mohawk' ? 0.15 : 0.5, cap = name === 'cap';
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const over = p.y - hairline(p) - wobble(p), ear = mask.getY(i) > 0.1;
    const tint = none || ear ? 0 : smooth(over, -0.012, 0.045);
    let shadow = none || ear ? 0 : deep * Math.exp(-((Math.min(0, over + 0.005) / 0.055) ** 2)) * smooth(p.y, -0.45, -0.1);
    if (cap && p.z > 0.2) shadow = Math.max(shadow, 0.55 * smooth(p.y, 0.16, 0.36));
    scalp.setXY(i, tint, shadow);
  }
  scalp.needsUpdate = true;
}

// ---------- The hair material ----------
let strands;
function strandTexture() {
  if (strands) return strands;
  const W = 256, H = 128, d = new Uint8Array(W * H * 4);
  let seed = 9; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let x = 0;
  while (x < W) { // each strand is a few pixels wide, with its own brightness, roundness and length
    const w = Math.min(W - x, 2 + Math.floor(rnd() * 4)), light = 0.35 + rnd() * 0.65, end = 0.62 + rnd() * 0.42, phase = rnd() * 6;
    for (let k = 0; k < w; k++) for (let y = 0; y < H; y++) {
      const i = (y * W + x + k) * 4, across = w > 1 ? (k / (w - 1)) * 2 - 1 : 0;
      d[i] = 255 * clamp(light * (0.88 + 0.12 * Math.sin((y / H) * 6.283 * 2 + phase)) * (1 - 0.35 * across * across), 0, 1);
      d[i + 1] = 127.5 + across * 110; d[i + 2] = 255 * clamp(end, 0, 1); d[i + 3] = 255 * rnd();
    }
    x += w;
  }
  strands = new THREE.DataTexture(d, W, H);
  Object.assign(strands, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true });
  return strands;
}

// Hair shines in two bands: a clear one from the surface, and a wider, tinted one from inside.
const lightCode = THREE.ShaderChunk.lights_physical_pars_fragment
  .replace('reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;', /* glsl */`
    vec3 halfway = normalize( directLight.direction + geometryViewDir );
    float facing = smoothstep( -0.25, 0.45, dot( geometryNormal, directLight.direction ) );
    float a1 = dot( normalize( strandDir + geometryNormal * ( 0.06 + shineShift ) ), halfway ), a2 = dot( normalize( strandDir - geometryNormal * ( 0.13 - shineShift ) ), halfway );
    float s1 = pow( sqrt( saturate( 1.0 - a1 * a1 ) ), 130.0 ), s2 = pow( sqrt( saturate( 1.0 - a2 * a2 ) ), 26.0 );
    vec3 glint = vec3( 0.085 ) * s1 + ( material.diffuseContribution * 1.6 + 0.006 ) * s2 * 0.5;
    reflectedLight.directSpecular += directLight.color * glint * facing * RECIPROCAL_PI * 3.0;`)
  .replace('reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', /* glsl */`
    float wrapped = saturate( ( dot( geometryNormal, directLight.direction ) + 0.3 ) / 1.5 );
    reflectedLight.directDiffuse += wrapped * directLight.color * diffuseBRDF;`);

function hairMaterial(hex) {
  const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.52, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.35, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.strands = { value: strandTexture() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 strand; attribute vec4 shade; varying vec3 vStrand; varying vec4 vShade; varying vec2 vHair;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStrand = normalMatrix * strand; vShade = shade; vHair = uv;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStrand; varying vec4 vShade; varying vec2 vHair; uniform sampler2D strands; vec3 strandDir; float shineShift;')
      .replace('#include <lights_physical_pars_fragment>', lightCode)
      .replace('#include <map_fragment>', /* glsl */`
        vec4 hairs = texture2D( strands, vHair );
        diffuseColor.rgb *= ( 0.45 + 0.95 * hairs.r ) * mix( 0.62, 1.25, smoothstep( 0.0, 0.7, vHair.y ) );
        float tip = 1.0 - ( 1.0 - hairs.b * ( 1.0 - 0.22 * vShade.y * vShade.y ) ) * min( 1.0, vShade.z * 2.0 );
        float start = hairs.a * 0.09 * vShade.z;
        diffuseColor.a = ( 1.0 - smoothstep( tip - 0.1 * vShade.z, tip + 0.02 * vShade.z, vHair.y ) ) * smoothstep( start - 0.02 * vShade.z, start + 0.02 * vShade.z, vHair.y );
        diffuseColor.a *= 1.0 - smoothstep( 0.55, 1.0, abs( vShade.y ) ) * step( hairs.r, 0.62 ) * step( 0.62, vShade.w ); // inner locks are solid, so no sky shows through`)
      .replace('#include <normal_fragment_maps>', /* glsl */`
        strandDir = normalize( vStrand );
        vec3 across = normalize( cross( strandDir, normalize( vNormal ) ) );
        normal = normalize( normalize( vNormal ) + across * ( hairs.g * 2.0 - 1.0 ) * 0.42 ); // both sides are lit the same
        shineShift = ( hairs.r - 0.5 ) * 0.16;`)
      .replace('#include <aomap_fragment>', /* glsl */`
        float inside = vShade.x;
        reflectedLight.indirectDiffuse *= inside; reflectedLight.directDiffuse *= mix( 0.45, 1.0, inside );
        reflectedLight.directSpecular *= inside; reflectedLight.indirectSpecular *= inside * inside * 0.4;`);
  };
  m.customProgramCacheKey = () => 'party-hair';
  return m;
}
