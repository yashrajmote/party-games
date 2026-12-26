// The vault: a round steel room with the diamond on its pedestal.
import * as THREE from 'three';
import { mesh } from '../../engine/scenery.js';
import { mergeByMaterial, vinyl } from '../../engine/stage.js';
import { COLORS, makeBeam, makeDiamond, makeDust, makeLaser, makeMist, makePool, shapes } from './props.js';

const R = 10.5;
export const PLINTH = 1.55; // height of the top of the pedestal

export function createVault({ scene }) {
  const group = new THREE.Group(), still = new THREE.Group();
  scene.add(group); group.add(still);
  const steel = vinyl('#7383b8', { metalness: 0.55, roughness: 0.35 }), dark = vinyl('#232c5c', { roughness: 0.5 }), gold = vinyl(COLORS.gold, { metalness: 0.45, roughness: 0.28 }), velvet = vinyl('#7a1739', { roughness: 0.95, clearcoat: 0 });
  const { ball, box } = shapes;
  mesh(new THREE.CylinderGeometry(R, R, 0.2, 72), vinyl('#2a3468', { roughness: 0.2, clearcoat: 1 }), still, [0, -0.1, 0]);
  for (const r of [3.1, 6.4]) mesh(new THREE.TorusGeometry(r, 0.06, 8, 96).rotateX(Math.PI / 2), gold, still, [0, 0.01, 0]);
  for (let i = 0; i < 24; i++) { // a wall of safe-deposit boxes, open toward the camera
    const t = Math.PI + ((i + 0.5) / 24) * Math.PI, x = Math.cos(t) * R, z = Math.sin(t) * R, turn = -t - Math.PI / 2;
    for (let k = 0; k < 6; k++) {
      mesh(box, (i + k) % 5 ? steel : gold, still, [x, 0.75 + k * 1.42, z], [1.28, 1.32, 0.3], [0, turn, 0]);
      mesh(ball, dark, still, [Math.cos(t) * (R - 0.2), 0.75 + k * 1.42, Math.sin(t) * (R - 0.2)], 0.1);
    }
  }
  // The great round door, wide open behind the diamond
  const door = new THREE.Group();
  mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.7, 64).rotateX(Math.PI / 2), steel, door);
  mesh(new THREE.TorusGeometry(3.1, 0.28, 16, 64), gold, door);
  mesh(new THREE.TorusGeometry(1.25, 0.12, 12, 48), gold, door, [0, 0, 0.6]);
  for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2; mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.3, 10), gold, door, [Math.cos(t) * 0.62, Math.sin(t) * 0.62, 0.6], 1, [0, 0, t + Math.PI / 2]); mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.95, 14), steel, door, [Math.cos(t + 0.5) * 3.05, Math.sin(t + 0.5) * 3.05, 0], 1, [0, 0, t + 0.5 + Math.PI / 2]); }
  door.position.set(0, 4.1, -R + 1.0);
  still.add(door);
  // Pedestal
  mesh(new THREE.CylinderGeometry(1.35, 1.5, 0.3, 48), dark, still, [0, 0.15, 0]);
  mesh(new THREE.CylinderGeometry(0.72, 0.9, 1.05, 40), steel, still, [0, 0.8, 0]);
  mesh(new THREE.CylinderGeometry(0.95, 0.78, 0.2, 40), gold, still, [0, 1.38, 0]);
  mesh(ball, velvet, still, [0, PLINTH - 0.08, 0], [0.75, 0.16, 0.75]);
  mergeByMaterial(still);

  const diamond = makeDiamond(0.62);
  group.add(diamond.group);
  const shaft = makeBeam(group, { color: '#9fe9ff', length: 12, spread: 0.13, strength: 0.5, tip: 0.25 });
  shaft.mesh.position.set(0, 11, 0); shaft.mesh.lookAt(0, 0, 0);
  const mist = makeMist(group, { count: 3, gap: 4, z: 4, strength: 0.13 });
  const dust = makeDust(group, { count: 180, width: 9, height: 8, from: -5, to: 5, color: '#bfefff' });
  const pool = makePool(group, 0, 0, 9, 9, '#4fd8ff', 0.35, 0.02);
  const lasers = Array.from({ length: 7 }, (_, i) => ({ laser: makeLaser(group, i % 2 ? '#ff3d8b' : COLORS.red, 0.018), phase: (i / 7) * Math.PI * 2 }));

  return {
    group, diamond,
    show(on) { group.visible = on; },
    // lift goes from 0 to 1
    update(dt, time, { lift = 0, moving = false } = {}) {
      mist.update(time); dust.update(time);
      pool.material.opacity = 0.3 + lift * 0.45;
      const y = PLINTH + 0.72 + lift * 3.1 + Math.sin(time * 1.6) * 0.05 * (0.4 + lift);
      diamond.group.position.y += (y - diamond.group.position.y) * Math.min(1, dt * 6);
      diamond.group.rotation.y += dt * (0.35 + lift * 1.6);
      diamond.glow(1 + lift * 1.1 + (moving ? 0.25 : 0) + Math.sin(time * 3) * 0.08);
      shaft.power = 0.42 + lift * 0.5;
      for (const { laser, phase } of lasers) { // a cage that opens as the diamond rises
        const t = phase + time * 0.12, r = 2.2 + lift * 3.4;
        laser.aim(Math.cos(t) * r, 0, Math.sin(t) * r, Math.cos(t + 1.1) * (r + 1.2), 9, Math.sin(t + 1.1) * (r + 1.2) - 1);
        laser.bright(1 - lift * 0.85);
      }
    },
  };
}
