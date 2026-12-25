// Every eyebrow, eyelash and beard hair is its own tiny curved strand.
import * as THREE from 'three';

const { clamp, lerp, smoothstep: smooth } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const brightness = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

export function buildFuzz(data, hairHex) {
  const { surface, beard, skinColor, balls, found } = data;
  let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const out = { position: [], normal: [], color: [], across: [] }, index = [];
  const skinLight = brightness(skinColor);
  const hair = new THREE.Color(hairHex).toArray();

  // One strand: `steps` short pieces that get thinner towards the tip.
  const strand = (root, normal, dir, length, width, color, { curve = V(), steps = 2, rank = rnd() } = {}) => {
    const first = out.position.length / 3;
    const p = root.clone().addScaledVector(normal, -0.002), d = dir.clone().normalize();
    const sideways = d.clone().cross(normal).normalize();
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, w = width * (1 - t ** 1.6 * 0.92) * 0.5, k = 0.7 + t * 0.45;
      for (const e of [-1, 1]) {
        out.position.push(p.x, p.y, p.z); out.normal.push(normal.x, normal.y, normal.z);
        out.color.push(color[0] * k, color[1] * k, color[2] * k);
        out.across.push(sideways.x * w * e, sideways.y * w * e, sideways.z * w * e, rank);
      }
      if (s < steps) { const a = first + s * 2; index.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      p.addScaledVector(d, length / steps); d.addScaledVector(curve, 1 / steps).normalize();
    }
  };

  if (surface.photo || !found) {
    const { tris, points, rows, F, photo, normals } = surface;
    const pick = (t, k) => { let a = rnd(), b = rnd(); if (a + b > 1) { a = 1 - a; b = 1 - b; } return k(t[0]) * (1 - a - b) + k(t[1]) * a + k(t[2]) * b; };
    const n = V();
    for (const t of tris) {
      const zoneB = Math.max(...t.map((i) => rows[i][F.brow])), zoneD = beard * Math.max(...t.map((i) => rows[i][F.beard]));
      if (zoneB < 0.35 && zoneD < 0.2) continue;
      const area = points[t[1]].clone().sub(points[t[0]]).cross(points[t[2]].clone().sub(points[t[0]])).length() / 2;
      const isBrow = zoneB >= 0.35 && zoneB > zoneD;
      const want = area * (isBrow ? 26000 : 13000), many = Math.floor(want) + (rnd() < want % 1 ? 1 : 0);
      for (let h = 0; h < many; h++) {
        const a = rnd(), b = rnd() * (1 - a), mix = (k) => rows[t[0]][k] * (1 - a - b) + rows[t[1]][k] * a + rows[t[2]][k] * b;
        const root = points[t[0]].clone().multiplyScalar(1 - a - b).addScaledVector(points[t[1]], a).addScaledVector(points[t[2]], b);
        n.fromBufferAttribute(normals, t[0]).normalize();
        let color, dark = 1;
        if (photo) {
          const seen = photo.color([mix(F.u), mix(F.v)], 0);
          if (!seen) continue;
          color = seen.map((x) => x / Math.max(0.3, mix(F.light)));
          dark = smooth(1 - brightness(color) / skinLight, isBrow ? 0.22 : 0.26, isBrow ? 0.55 : 0.62);
          color = color.map((x, k) => lerp(x, hair[k], 0.15) * 0.9);
        } else { if (!isBrow || zoneB < 0.72) continue; color = hair; }
        if (rnd() > dark || (isBrow ? mix(F.brow) < 0.25 : mix(F.beard) * beard < 0.25)) continue;
        const s = Math.sign(root.x) || 1, tone = 0.75 + rnd() * 0.5;
        color = color.map((x) => x * tone);
        if (isBrow) {
          const outward = smooth(Math.abs(root.x), 0.06, 0.26);
          const dir = V(s * (0.45 + outward * 0.9), 0.75 - outward * 1.15, 0.05).addScaledVector(n, 0.3).add(V(rnd() - 0.5, rnd() - 0.5, 0).multiplyScalar(0.35));
          strand(root, n, dir, 0.021 + rnd() * 0.013, 0.0034, color, { curve: V(s * 0.3, -0.35, -0.2).addScaledVector(n, -0.75) });
        } else {
          const low = smooth(-root.y, 0.3, 0.62);
          const dir = V(root.x * 1.1, -1, 0.1).addScaledVector(n, 0.42 + rnd() * 0.25).add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.8));
          strand(root, n, dir, (0.018 + rnd() * 0.02) * (1 + low * 0.7), 0.0042, color, { curve: V((rnd() - 0.5) * 0.9, -0.7, -0.15) });
        }
      }
    }
  }

  // Lashes fan out from the edge of each lid.
  const lash = hair.map((x) => Math.min(x, 0.05) * 0.45);
  balls.forEach(({ center, radius, rim }) => {
    const xs = rim.map((r) => r.x), left = Math.min(...xs), wide = Math.max(...xs) - left, out1 = Math.sign(center.x) || 1;
    const N = rim.length;
    for (let i = 0; i < N * 2; i++) {
      const k = Math.floor(i / 2), a = rim[k], b = rim[(k + 1) % N], root = a.clone().lerp(b, (i % 2) * 0.5 + rnd() * 0.3);
      const x = clamp((root.x - left) / wide, 0, 1), outer = out1 > 0 ? x : 1 - x, up = root.y > center.y + (outer - 0.5) * 0.01;
      if (x < 0.05 || x > 0.96) continue;
      const n = root.clone().sub(center).normalize();
      const fan = (outer - 0.42) * out1;
      const reach = (up ? 0.034 : 0.015) * (0.55 + 0.65 * Math.sin(Math.min(1, outer * 1.08) * Math.PI * 0.62)) * (0.8 + rnd() * 0.35);
      const dir = V(fan * 1.5 + (rnd() - 0.5) * 0.2, up ? 0.12 : -0.45, 0.95);
      strand(root.clone().addScaledVector(n, 0.003), V(0, up ? 1 : -1, 0.3).normalize(), dir, reach, up ? 0.0042 : 0.0026, lash, { curve: V(fan * 0.5, up ? 1.35 : -0.5, -0.25), steps: 4, rank: 0 });
    }
  });

  const geometry = new THREE.BufferGeometry();
  for (const [name, list] of Object.entries(out)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, name === 'across' ? 4 : 3));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, fuzzMaterial());
  mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}

let shared;
function fuzzMaterial() {
  if (shared) return shared;
  const m = shared = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
  m.userData.keep = true;
  m.onBeforeCompile = (s) => {
    // Far away, hairs are thinner than a pixel and would flicker. So fewer are drawn, and each one is thicker.
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 across;')
      .replace('#include <project_vertex>', /* glsl */`
        float pixel = - ( modelViewMatrix * vec4( position, 1.0 ) ).z / ( projectionMatrix[ 1 ][ 1 ] * 540.0 );
        float share = clamp( 0.0034 / ( pixel * 1.1 ), 0.12, 1.0 );
        transformed += across.w > share ? vec3( 0.0 ) : across.xyz / share;
        #include <project_vertex>`);
  };
  m.customProgramCacheKey = () => 'party-fuzz';
  return m;
}
