// Big 3D words that float in front of the camera: titles and the 3-2-1-GO countdown.
import * as THREE from 'three';
import gsap from 'gsap';
import { makeText } from './titles.js';

const UP = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion();

export function createSigns(world) {
  const counts = {
    3: makeText('3', { size: 2.7, color: '#ff4d5e', edge: '#8f1d3a' }), 2: makeText('2', { size: 2.7, color: '#ffc21f', edge: '#c96a12' }),
    1: makeText('1', { size: 2.7, color: '#2fc56d', edge: '#156b46' }), go: makeText('GO!', { size: 1.9, color: '#2f9bff', edge: '#1f3f8f' }),
  };
  const all = [];
  const add = (sign) => { sign.visible = false; sign.traverse((o) => { o.castShadow = false; }); world.add(sign); all.push(sign); return sign; };
  Object.values(counts).forEach(add);
  function show(sign, y = 3.2, x = 0) {
    for (const s of all) s.visible = s === sign;
    if (sign) Object.assign(sign.userData, { x, y });
  }
  return {
    all, add, show,
    count(n, x = 0) { // 3, 2, 1 or 'go'. x moves it to the side
      const sign = counts[n];
      show(sign, 1.5, x);
      gsap.killTweensOf(sign.scale); gsap.killTweensOf(sign.userData);
      sign.userData.turn = -1.6;
      gsap.fromTo(sign.scale, { x: 0.01, y: 0.01, z: 0.01 }, { x: 1, y: 1, z: 1, duration: 0.55, ease: 'elastic.out(1, 0.5)' });
      gsap.to(sign.userData, { turn: 0, duration: 0.6, ease: 'back.out(1.8)' });
      gsap.to(sign.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.2, delay: n === 'go' ? 0.5 : 0.62, ease: 'back.in(2)', onComplete: () => { sign.visible = false; } });
    },
    shrink(sign) { gsap.to(sign.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.3, ease: 'back.in(2)', onComplete: () => { sign.visible = false; } }); },
    update(camera) {
      for (const s of all) {
        if (!s.visible) continue;
        s.quaternion.copy(camera.quaternion).multiply(turn.setFromAxisAngle(UP, s.userData.turn ?? 0));
        s.position.set(s.userData.x ?? 0, s.userData.y, -14).applyQuaternion(camera.quaternion).add(camera.position);
      }
    },
  };
}
