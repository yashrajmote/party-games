// A bendy cartoon limb drawn between two points. It keeps its length by bending.
import * as THREE from 'three';

const ALONG = 12, AROUND = 8;
const p = new THREE.Vector3(), tangent = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), mid = new THREE.Vector3();

export class Noodle {
  constructor(length, thickness, material) {
    this.length = length;
    this.thickness = thickness;
    this.end = new THREE.Vector3(0, -1, 0); // the direction the limb points at its end
    const geo = new THREE.BufferGeometry();
    const count = (ALONG + 1) * AROUND;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const index = [];
    for (let i = 0; i < ALONG; i++) {
      for (let j = 0; j < AROUND; j++) {
        const a = i * AROUND + j, b = i * AROUND + ((j + 1) % AROUND);
        index.push(a, b, a + AROUND, b, b + AROUND, a + AROUND);
      }
    }
    geo.setIndex(index);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  update(from, to, bend) {
    const span = Math.min(from.distanceTo(to), this.length);
    const slack = Math.sqrt(Math.max(0, this.length ** 2 - span ** 2)) * 0.5;
    mid.copy(from).add(to).multiplyScalar(0.5).addScaledVector(bend, slack * 1.5);
    const { position, normal } = this.mesh.geometry.attributes;
    for (let i = 0; i <= ALONG; i++) {
      const t = i / ALONG, u = 1 - t;
      p.set(0, 0, 0).addScaledVector(from, u * u).addScaledVector(mid, 2 * u * t).addScaledVector(to, t * t);
      tangent.set(0, 0, 0).addScaledVector(from, -2 * u).addScaledVector(mid, 2 - 4 * t).addScaledVector(to, 2 * t).normalize();
      side.crossVectors(tangent, Math.abs(tangent.z) < 0.9 ? up.set(0, 0, 1) : up.set(1, 0, 0)).normalize();
      up.crossVectors(side, tangent);
      for (let j = 0; j < AROUND; j++) {
        const a = (j / AROUND) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = i * AROUND + j;
        const nx = side.x * c + up.x * s, ny = side.y * c + up.y * s, nz = side.z * c + up.z * s;
        position.setXYZ(n, p.x + nx * this.thickness, p.y + ny * this.thickness, p.z + nz * this.thickness);
        normal.setXYZ(n, nx, ny, nz);
      }
    }
    this.end.copy(tangent);
    position.needsUpdate = true;
    normal.needsUpdate = true;
  }
}
