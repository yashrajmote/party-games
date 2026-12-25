// Foam trails. Boats "paint" white onto a picture of the pool, which slowly fades,
// and the water uses that picture to know where to draw foam.
import * as THREE from 'three';
import { shared } from '../engine/stage.js';

const MOST = 160;

function dab(ring) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (ring) { fill.addColorStop(0, '#000'); fill.addColorStop(0.7, '#000'); fill.addColorStop(0.85, '#fff'); fill.addColorStop(1, '#000'); } else { fill.addColorStop(0, '#fff'); fill.addColorStop(0.45, '#aaa'); fill.addColorStop(1, '#000'); }
  g.fillStyle = fill; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// With long above 1 the picture is that many times wider, and repeats along x. Foam fades long before the repeat shows.
export function createWake(size = 24, pixels = 640, long = 1) {
  const target = new THREE.WebGLRenderTarget(pixels * long, pixels, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: long > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping });
  const scene = new THREE.Scene(), h = size / 2, wide = size * long;
  const camera = new THREE.OrthographicCamera(-wide / 2, wide / 2, h, -h, -1, 1);
  const flat = { transparent: true, depthTest: false, depthWrite: false, fog: false };
  const fade = new THREE.Mesh(new THREE.PlaneGeometry(wide, size), new THREE.MeshBasicMaterial({ ...flat, color: '#000' }));
  fade.renderOrder = 0;
  scene.add(fade);
  const layer = (ring) => {
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ ...flat, map: dab(ring), blending: THREE.AdditiveBlending }), MOST);
    m.count = 0; m.renderOrder = 1; m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const dots = layer(false), circles = layer(true);
  const matrix = new THREE.Matrix4(), color = new THREE.Color();
  let ripples = [], fresh = true;
  function put(on, x, z, r, power) {
    if (long > 1) {
      x -= Math.round(x / wide) * wide;
      if (Math.abs(x) + r > wide / 2) stamp(on, x - Math.sign(x) * wide, z, r, power); // also on the other edge, so there is no seam
    }
    stamp(on, x, z, r, power);
  }
  function stamp(on, x, z, r, power) {
    if (on.count >= MOST) return;
    on.setMatrixAt(on.count, matrix.makeScale(r, r, 1).setPosition(x, z, 0));
    on.setColorAt(on.count, color.setScalar(power));
    on.count++;
  }
  return {
    texture: target.texture, size, wide,
    foam(x, z, r, power) { put(dots, x, z, r, power); },
    ripple(x, z, power = 1, reach = 3) { ripples.push({ x, z, power, reach, age: 0 }); },
    clear() { fresh = true; ripples = []; },
    draw(dt) {
      for (const r of ripples) {
        r.age += dt * 1.5;
        put(circles, r.x, r.z, 0.5 + r.reach * (1 - (1 - r.age) ** 2), r.power * (1 - r.age) * dt * 14);
      }
      ripples = ripples.filter((r) => r.age < 1);
      fade.material.opacity = 1 - Math.exp(-dt * 2.2);
      for (const l of [dots, circles]) { l.instanceMatrix.needsUpdate = true; if (l.instanceColor) l.instanceColor.needsUpdate = true; }
      const { renderer } = shared, auto = renderer.autoClear, before = renderer.getRenderTarget();
      renderer.autoClear = false;
      renderer.setRenderTarget(target);
      if (fresh) { renderer.clear(); fresh = false; }
      renderer.render(scene, camera);
      renderer.setRenderTarget(before);
      renderer.autoClear = auto;
      dots.count = circles.count = 0;
    },
    dispose() { target.dispose(); scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } }); },
  };
}
