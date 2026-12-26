// Burglar outfits for the crew: a domino mask fitted to each face, black gloves, a striped top, a scarf and a swag bag.
// Everything comes off again when the heist ends.
import * as THREE from 'three';
import { mesh } from '../../engine/scenery.js';
import { mergeByMaterial, vinyl } from '../../engine/stage.js';

// The mask is shaped around the eyes, and pressed onto the face like the glasses are.
function makeMask({ balls, spots, surface }, material) {
  if (!balls?.length) return null;
  const apart = spots.eyeL.x - spots.eyeR.x, midY = (spots.eyeL.y + spots.eyeR.y) / 2;
  const near = surface.points.filter((p) => p.z > 0.1 && Math.abs(p.y - midY) < apart && Math.abs(p.x) < apart * 1.4);
  const depth = (x, y) => {
    let z = -1;
    for (let reach = 0.035; z < 0 && reach < 0.3; reach *= 1.7) for (const p of near) if ((p.x - x) ** 2 + (p.y - y) ** 2 < reach * reach) z = Math.max(z, p.z);
    for (const b of balls) { const d = (x - b.center.x) ** 2 + (y - b.center.y) ** 2; if (d < b.radius ** 2) z = Math.max(z, b.center.z + Math.sqrt(b.radius ** 2 - d)); }
    return z;
  };
  const group = new THREE.Group(), AROUND = 48, OUT = 5;
  for (const { center, radius } of balls) {
    const side = Math.sign(center.x) || 1, tip = side > 0 ? 0.5 : Math.PI - 0.5, pos = [], index = [];
    for (let i = 0; i < AROUND; i++) {
      const t = (i / AROUND) * Math.PI * 2, c = Math.cos(t), n = Math.sin(t);
      const point = 1 + 0.34 * Math.max(0, Math.cos(t - tip)) ** 8; // the pointed outer corner
      const hole = [c * radius * 1.02, n * radius * (n > 0 ? 0.64 : 0.56)];
      const edge = [c * apart * 0.54 * point, n * apart * (n > 0 ? 0.3 : 0.25) * point];
      for (let k = 0; k <= OUT; k++) {
        const x = center.x + THREE.MathUtils.lerp(hole[0], edge[0], k / OUT), y = center.y + THREE.MathUtils.lerp(hole[1], edge[1], k / OUT);
        pos.push(x, y, depth(x, y) + 0.024);
        if (k < OUT) { const a = i * (OUT + 1) + k, b = ((i + 1) % AROUND) * (OUT + 1) + k; index.push(a, a + 1, b + 1, a, b + 1, b); }
      }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(index); geo.computeVertexNormals();
    const half = new THREE.Mesh(geo, material); half.castShadow = false; group.add(half);
  }
  return group;
}

export function createWardrobe() {
  const cloth = vinyl('#12142a', { roughness: 0.62, clearcoat: 0.2 }), leather = vinyl('#171927', { roughness: 0.3 }), sack = vinyl('#c9a56b', { roughness: 0.85, clearcoat: 0.1 });
  const felt = new THREE.MeshStandardMaterial({ color: '#0b0c16', roughness: 0.75, side: THREE.DoubleSide });
  const ball = new THREE.SphereGeometry(1, 18, 14);

  return {
    dress(c) {
      const g = new THREE.Group();
      for (const y of [-0.13, -0.02, 0.09]) mesh(new THREE.TorusGeometry(0.093, 0.024, 8, 22).rotateX(Math.PI / 2), cloth, g, [0, y, 0]); // burglar stripes
      mesh(new THREE.TorusGeometry(0.115, 0.055, 10, 22).rotateX(Math.PI / 2), cloth, g, [0, 0.215, 0]);
      mesh(ball, sack, g, [0.02, 0.0, -0.24], [0.17, 0.2, 0.15]);
      mesh(new THREE.ConeGeometry(0.085, 0.13, 12), sack, g, [0.02, 0.22, -0.2], 1, [Math.PI, 0, 0]);
      mergeByMaterial(g);
      c.shirt.add(g);
      const swapped = [];
      for (const limb of c.limbs) if (limb.arm) limb.tip.traverse((o) => { if (o.isMesh) { swapped.push([o, o.material]); o.material = leather; } });
      const mask = makeMask(c.head.data, felt);
      if (mask) c.head.group.add(mask);
      return {
        mask,
        remove() {
          for (const [o, material] of swapped) o.material = material;
          for (const part of [g, mask]) if (part) { part.removeFromParent(); part.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); }
        },
      };
    },
    dispose() { for (const m of [cloth, leather, sack, felt]) m.dispose(); ball.dispose(); },
  };
}
