// The 3D stage: camera, lights, sky, glow and the frame loop.
import * as THREE from 'three';
import {
  BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from 'postprocessing';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const WIDTH = 1920;
export const HEIGHT = 1080;

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH, HEIGHT, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  scene.fog = new THREE.Fog('#bfeaff', 45, 130);
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(32, WIDTH / HEIGHT, 0.1, 400);

  // Soft studio lighting: warm sun, cool sky, and a rim light from behind.
  const sun = new THREE.DirectionalLight('#fff1d6', 2.0);
  sun.position.set(-7, 14, 11);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -13; sun.shadow.camera.right = 13;
  sun.shadow.camera.top = 13; sun.shadow.camera.bottom = -13;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 45;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  const rim = new THREE.DirectionalLight('#8fd0ff', 1.0);
  rim.position.set(9, 8, -12);
  scene.add(sun, sun.target, rim, new THREE.HemisphereLight('#cfeeff', '#ffb98a', 0.5));

  scene.add(makeSky());

  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 4 });
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new EffectPass(camera,
    new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.05, luminanceSmoothing: 0.2, intensity: 0.7, radius: 0.7 }),
    new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    new VignetteEffect({ offset: 0.32, darkness: 0.32 })));
  composer.setSize(WIDTH, HEIGHT, false);

  // Camera shake that dies away by itself.
  let shakePower = 0;
  const view = { x: 0, y: 0 }; // slides the picture sideways without moving the camera
  const callbacks = new Set();
  const stats = { fps: 60, worst: 0, frames: 0, sharpness: 1 };
  let slowFor = 0;
  let last = 0;

  function frame(dt, time) {
    for (const fn of callbacks) fn(dt, time);
    shakePower = Math.max(0, shakePower - dt * 2.4);
    const s = shakePower * shakePower * 40;
    camera.setViewOffset(WIDTH, HEIGHT,
      view.x + Math.sin(time * 71) * s, view.y + Math.sin(time * 83 + 1) * s, WIDTH, HEIGHT);
    composer.render(dt);
  }
  function loop(now) {
    requestAnimationFrame(loop);
    const raw = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    stats.frames++;
    stats.fps += (1 / Math.max(raw, 0.001) - stats.fps) * 0.05;
    if (stats.frames > 60 && raw < 0.5) stats.worst = Math.max(stats.worst * 0.995, raw * 1000);
    // If the Mac gets hot and slows down, draw slightly fewer pixels.
    slowFor = stats.fps < 50 && stats.fps > 18 && stats.frames > 300 ? slowFor + raw : 0;
    if (slowFor > 4 && stats.sharpness > 0.67) {
      slowFor = 0;
      stats.sharpness = stats.sharpness === 1 ? 0.83 : 0.67;
      composer.setSize(Math.round(WIDTH * stats.sharpness), Math.round(HEIGHT * stats.sharpness), false);
    }
    // Snap to exactly one 60 Hz frame when close, which avoids tiny stutters.
    let dt = Math.min(raw, 0.05);
    if (Math.abs(dt - 1 / 60) < 0.003) dt = 1 / 60;
    frame(dt, now / 1000);
  }

  return {
    THREE, renderer, composer, scene, camera, sun, stats, view, frame,
    onFrame(fn) { callbacks.add(fn); return () => callbacks.delete(fn); },
    shake(power = 0.5) { shakePower = Math.min(1, Math.max(shakePower, power)); },
    start() { requestAnimationFrame(loop); },
  };
}

function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color('#1f8fff') }, mid: { value: new THREE.Color('#8fdcff') },
      low: { value: new THREE.Color('#ffe9c9') },
    },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, mid, low; varying vec3 p;
      void main(){ float h = normalize(p).y;
        vec3 c = mix(low, mid, smoothstep(-0.04, 0.16, h)); c = mix(c, top, smoothstep(0.12, 0.6, h));
        gl_FragColor = vec4(c, 1.0); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 24), mat);
  sky.renderOrder = -10;
  return sky;
}

// Shiny plastic toy material, used for almost everything.
export function vinyl(color, extra = {}) {
  return new THREE.MeshPhysicalMaterial({
    color, roughness: 0.38, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.22, ...extra,
  });
}

// Joins every mesh in a group that shares a material, so there is much less to draw.
export function mergeByMaterial(group, { shadows = true } = {}) {
  group.updateMatrixWorld(true);
  const home = group.matrixWorld.clone().invert();
  const piles = new Map();
  group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material)) return;
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld.clone().premultiply(home));
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (!piles.has(o.material)) piles.set(o.material, []);
    piles.get(o.material).push({ geo: geo.index ? geo : geo.toNonIndexed(), mesh: o });
  });
  for (const [material, list] of piles) {
    const flat = list.map((x) => (list.every((y) => y.geo.index) ? x.geo : x.geo.index ? x.geo.toNonIndexed() : x.geo));
    const merged = new THREE.Mesh(mergeGeometries(flat), material);
    merged.castShadow = shadows; merged.receiveShadow = shadows;
    for (const x of list) { x.mesh.removeFromParent(); x.geo.dispose(); }
    group.add(merged);
  }
  return group;
}
