// A stitched baseball cap in the player's color.
import * as THREE from 'three';
import { mergeByMaterial } from '../engine/stage.js';

const { lerp, smoothstep: smooth } = THREE.MathUtils;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

let weave;
function cloth(color) {
  weave ??= (() => {
    const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
    for (let i = -S; i < S * 2; i += 8) { g.strokeStyle = '#c8c8c8'; g.lineWidth = 3; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + S, S); g.stroke(); g.strokeStyle = '#383838'; g.lineWidth = 2; g.beginPath(); g.moveTo(i + 4, 0); g.lineTo(i + 4 + S, S); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(26, 26); t.anisotropy = 8;
    return t;
  })();
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.82, bumpMap: weave, bumpScale: 0.5, sheen: 0.35, sheenRoughness: 0.5, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.5) });
}

export function buildCap(skull, color) {
  const group = new THREE.Group(), fabric = cloth(color), thread = cloth('#ffffff');
  const dark = cloth(new THREE.Color(color).multiplyScalar(0.45));
  const edgeOf = (a) => lerp(0.36, 0.2, smooth(Math.abs(a), 0.5, 2.6)); // height of the rim, going around
  const u = V(), n = V();
  const at = (a, t, lift = 0) => { // a: around, t: 0 at the rim to 1 at the top
    const low = Math.asin(THREE.MathUtils.clamp(edgeOf(a) / 0.735, -1, 1)), up = lerp(low, Math.PI / 2, t);
    u.set(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)).normalize();
    const p = skull.point(u); skull.out(u, n);
    const seam = 0.006 * Math.exp(-((Math.sin(a * 3) / 0.09) ** 2));
    return p.addScaledVector(n, 0.075 + 0.035 * Math.sin(Math.min(1, t * 1.6) * 1.57) - seam + lift);
  };
  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); group.add(m); return m; };
  const sheet = (rows, cols, fn) => {
    const pos = [], uv = [], index = [];
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const p = fn(i / rows, j / cols); pos.push(p.x, p.y, p.z); uv.push(j / cols, i / rows);
      if (i < rows && j < cols) { const q = i * (cols + 1) + j; index.push(q, q + 1, q + cols + 2, q, q + cols + 2, q + cols + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
    return g;
  };
  fabric.side = dark.side = THREE.DoubleSide;
  add(sheet(26, 132, (t, a) => at(a * Math.PI * 2 - Math.PI, t)), fabric);
  add(sheet(3, 132, (t, a) => at(a * Math.PI * 2 - Math.PI, 0, -t * 0.045)), dark); // the rim folds inside
  const dash = (points, count) => { // little stitches along a line
    const curve = new THREE.CatmullRomCurve3(points), shape = new THREE.CapsuleGeometry(0.0032, 0.016, 3, 6);
    for (let i = 0; i < count; i++) { const t = (i + 0.5) / count, m = add(shape, thread); curve.getPointAt(t, m.position); m.quaternion.setFromUnitVectors(V(0, 1, 0), curve.getTangentAt(t)); }
  };
  for (let s = 0; s < 6; s++) for (const o of [-0.045, 0.045]) dash(Array.from({ length: 14 }, (_, i) => at((s / 6) * Math.PI * 2 + o * (1 + i * 0.09), (i / 13) * 0.93, 0.003)), 26);
  for (let s = 0; s < 6; s++) { const hole = add(new THREE.TorusGeometry(0.015, 0.005, 8, 18), thread), a = ((s + 0.5) / 6) * Math.PI * 2; hole.position.copy(at(a, 0.62, 0.002)); hole.quaternion.setFromUnitVectors(V(0, 0, 1), n.clone()); }
  const button = add(new THREE.SphereGeometry(0.045, 20, 12), fabric); button.position.copy(at(0, 1, 0.004)); button.scale.y = 0.5;

  const wide = 1.02; // the brim, curved down at the sides
  const brim = (t, k, drop) => {
    const a = lerp(-wide, wide, k), base = at(a, 0, -0.004), out = 0.36 * Math.cos((a / wide) * 1.5) ** 0.55 * t;
    return V(base.x * (1 + 0.1 * t), base.y - 0.012 - drop - 0.07 * t - 0.42 * base.x * base.x * (0.4 + t * 0.6), base.z + out);
  };
  add(sheet(14, 48, (t, k) => brim(t, k, 0)), fabric);
  add(sheet(14, 48, (t, k) => brim(t, k, 0.02)), dark);
  add(sheet(2, 48, (t, k) => brim(1, k, t * 0.02)), fabric);
  for (const t of [0.3, 0.5, 0.7, 0.9]) dash(Array.from({ length: 20 }, (_, i) => brim(t, 0.04 + (i / 19) * 0.92, -0.003)), 44);
  mergeByMaterial(group);
  return group;
}
