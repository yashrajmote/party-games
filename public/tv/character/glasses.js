// 3D glasses: a thick rounded frame, clear lenses, a bridge and arms that reach the ears.
import * as THREE from 'three';
import { mergeByMaterial } from '../engine/stage.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

let glass;
export function buildGlasses(data, color = '#17171c') {
  const { spots, skull, width } = data, group = new THREE.Group();
  const frame = new THREE.MeshPhysicalMaterial({ color, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 });
  const metal = new THREE.MeshStandardMaterial({ color: '#c9ccd4', roughness: 0.25, metalness: 1 });
  glass ??= new THREE.MeshPhysicalMaterial({ color: '#dfeaf2', roughness: 0.05, transparent: true, opacity: 0.035, envMapIntensity: 0.3, depthWrite: false, clearcoat: 0.3, clearcoatRoughness: 0.04 });
  glass.userData.keep = true;
  const eyes = [spots.eyeR, spots.eyeL], apart = eyes[1].x - eyes[0].x, midY = (eyes[0].y + eyes[1].y) / 2 - 0.036;
  const w = apart * 0.415, h = w * 0.8, z = Math.max(eyes[0].z, eyes[1].z, spots.browR.z - 0.01, spots.browL.z - 0.01) + 0.075;
  // How far forward the face comes at a spot, so the rims can curve around the nose.
  const near = data.surface.points.filter((p) => p.z > 0.2 && Math.abs(p.x) < apart && Math.abs(p.y - midY) < h * 1.6);
  const face = (x, y) => near.reduce((far, p) => ((p.x - x) ** 2 + (p.y - y) ** 2 < 0.0009 ? Math.max(far, p.z) : far), -1);
  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); group.add(m); return m; };
  const outline = (s, k = 1) => roundNose(s, Array.from({ length: 48 }, (_, i) => { // rounded square, a little wider at the top
    const t = (i / 48) * Math.PI * 2, c = Math.cos(t), n = Math.sin(t), box = (x) => Math.sign(x) * Math.abs(x) ** 0.55;
    const x = box(c) * w * k * (1 + 0.05 * n), y = box(n) * h * k;
    return V(s * (apart / 2 + 0.012) + x, midY + y, z - 0.42 * Math.max(0, Math.abs(s * (apart / 2) + x) - 0.14) ** 2 * 1.6);
  }));
  const roundNose = (s, line) => {
    const push = line.map((p) => { let k = 0; while (k < 30 && face(p.x + s * k * 0.006, p.y) > p.z - 0.012) k++; return Math.min(k * 0.006, w * 0.55); });
    let soft = push;
    for (let pass = 0; pass < 6; pass++) soft = soft.map((v, i) => Math.max(pass < 3 ? v : 0, (soft[(i + 47) % 48] + 2 * v + soft[(i + 1) % 48]) / 4));
    return line.map((p, i) => p.setX(p.x + s * soft[i]));
  };
  for (const s of [-1, 1]) {
    const line = outline(s), pos = [], index = [], C = 10;
    const curve = new THREE.CatmullRomCurve3(line, true);
    const N = 120; // frame with a flat, chunky cross-section
    for (let i = 0; i < N; i++) {
      const p = curve.getPoint(i / N), out = p.clone().sub(V(s * apart / 2, midY, p.z)).setZ(0).normalize(), top = 1 + 0.35 * Math.max(0, out.y);
      for (let j = 0; j < C; j++) { const a = (j / C) * Math.PI * 2, bx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.6, bz = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.6; const q = p.clone().addScaledVector(out, bx * 0.0125 * top); pos.push(q.x, q.y, q.z + bz * 0.0145); const n = (i + 1) % N, k = (j + 1) % C; index.push(i * C + j, n * C + j, n * C + k, i * C + j, n * C + k, i * C + k); }
    }
    const rim = new THREE.BufferGeometry(); rim.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rim.setIndex(index); rim.computeVertexNormals();
    frame.side = THREE.DoubleSide;
    add(rim, frame);
    const lens = new THREE.Shape(outline(s, 0.97).map((p) => new THREE.Vector2(p.x, p.y))), pane = new THREE.ShapeGeometry(lens, 1);
    const lp = pane.attributes.position; for (let i = 0; i < lp.count; i++) lp.setZ(i, z - 0.42 * Math.max(0, Math.abs(lp.getX(i)) - 0.14) ** 2 * 1.6 + 0.002);
    pane.computeVertexNormals();
    const window3 = new THREE.Mesh(pane, glass); window3.renderOrder = 3; window3.userData.lens = true; group.add(window3);
    // The arm follows the side of the head back to the ear.
    const start = line.reduce((a, b) => (Math.abs(b.x) - Math.abs(a.x) + (b.y - a.y) * 0.4 > 0 ? b : a));
    const side = (zz, y) => { const p = skull.point(skull.toward(V(s * width, y, zz))); return V(p.x + s * 0.022, y, zz); };
    const hinge = V(Math.max(Math.abs(start.x) + 0.012, Math.abs(side(start.z - 0.16, midY + h * 0.5).x)) * s, midY + h * 0.5, start.z - 0.012);
    const arm = new THREE.CatmullRomCurve3([V(start.x, midY + h * 0.55, start.z), hinge, side(0.12, midY + 0.035), side(-0.06, midY + 0.02), side(-0.13, midY - 0.06)]);
    add(new THREE.TubeGeometry(arm, 36, 0.0125, 8), frame);
    const stud = add(new THREE.SphereGeometry(0.0065, 10, 8), metal); stud.position.set(start.x, midY + h * 0.6, start.z + 0.014); stud.scale.set(1.7, 0.7, 0.6);
  }
  // The bridge starts wherever the rims ended up.
  const inner = Math.min(...outline(1).filter((p) => Math.abs(p.y - midY - h * 0.4) < h * 0.2).map((p) => p.x)) + 0.006, bz = z + 0.004;
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-inner, midY + h * 0.36, bz), V(-inner * 0.4, midY + h * 0.52, bz + 0.012), V(inner * 0.4, midY + h * 0.52, bz + 0.012), V(inner, midY + h * 0.36, bz)]), 20, 0.0145, 10), frame);
  const lenses = group.children.filter((m) => m.userData.lens); for (const l of lenses) l.removeFromParent();
  mergeByMaterial(group); group.add(...lenses);
  return group;
}
