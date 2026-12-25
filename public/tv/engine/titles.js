// Chunky 3D lettering with bouncy entrances.
import * as THREE from 'three';
import gsap from 'gsap';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { Font, FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { vinyl } from './stage.js';

let font;
export async function loadFont() {
  try { font = new Font(await new TTFLoader().loadAsync('/font.ttf')); } catch {
    font = await new FontLoader().loadAsync('/lib/three/examples/fonts/helvetiker_bold.typeface.json');
  }
}

// Returns a group with one mesh per letter, centered on its own middle.
export function makeText(text, { size = 1, depth = 0.34, color = '#ffffff', edge = '#1f3f8f', gap = 0.04 } = {}) {
  const group = new THREE.Group();
  const mats = [vinyl(color, { roughness: 0.25 }), vinyl(edge)];
  let x = 0;
  for (const ch of text) {
    if (ch === ' ') { x += size * 0.4; continue; }
    const geo = new TextGeometry(ch, {
      font, size, depth: depth * size, curveSegments: 8, bevelEnabled: true, bevelThickness: size * 0.07, bevelSize: size * 0.045, bevelSegments: 4,
    });
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox;
    const wide = max.x - min.x;
    geo.translate(-(min.x + wide / 2), -size * 0.36, -(depth * size) / 2);
    const m = new THREE.Mesh(geo, mats);
    m.position.x = x + wide / 2;
    m.castShadow = true;
    group.add(m);
    x += wide + size * gap;
  }
  for (const m of group.children) { m.position.x -= (x - size * gap) / 2; m.userData.home = m.position.clone(); }
  group.userData.width = x;
  return group;
}

export function popIn(group, { delay = 0, each = 0.06 } = {}) {
  group.children.forEach((m, i) => {
    const at = delay + i * each, home = m.userData.home;
    m.scale.setScalar(0.001);
    gsap.to(m.scale, { x: 1, y: 1, z: 1, duration: 0.9, delay: at, ease: 'elastic.out(1, 0.45)' });
    gsap.fromTo(m.position, { y: home.y + 1.6 }, { y: home.y, duration: 0.7, delay: at, ease: 'bounce.out' });
    gsap.fromTo(m.rotation, { z: (i % 2 ? 1 : -1) * 0.9 }, { z: (i % 2 ? 1 : -1) * 0.045, duration: 0.9, delay: at, ease: 'elastic.out(1, 0.4)' });
  });
}

export function wave(group, time) {
  group.children.forEach((m, i) => { m.rotation.y = Math.sin(time * 1.6 - i * 0.45) * 0.16; });
}
