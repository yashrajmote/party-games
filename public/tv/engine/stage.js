// The 3D stage: camera, lights, sky, glow and the frame loop.
import * as THREE from 'three';
import {
  BloomEffect, EffectComposer, EffectPass, FXAAEffect, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from 'postprocessing';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const WIDTH = 1920;
export const HEIGHT = 1080;
// How good the picture is, best first. Smooth edges cost the most, so later levels use a cheaper trick for them.
const LEVELS = [{ sharpness: 1, smoothing: 4 }, { sharpness: 1, smoothing: 2 }, { sharpness: 0.83, smoothing: 0 }, { sharpness: 0.67, smoothing: 0 }];
export const shared = { renderer: null }; // the one renderer, also used to bake skin and take portraits

export function createStage(canvas) {
  // A solid canvas. Otherwise the soft tips of the hair let the page behind show through as odd colored dots.
  const options = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' };
  const renderer = new THREE.WebGLRenderer({ ...options, canvas, context: canvas.getContext('webgl2', options) });
  shared.renderer = renderer;
  renderer.setPixelRatio(1);
  renderer.setSize(WIDTH, HEIGHT, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.environment = studioLight();
  scene.environmentIntensity = 0.55;
  scene.fog = new THREE.Fog('#bfeaff', 45, 130);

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
  const rim = new THREE.DirectionalLight('#d9ecff', 0.8);
  rim.position.set(9, 8, -12);
  scene.add(sun, sun.target, rim, new THREE.HemisphereLight('#cfeeff', '#ffb98a', 0.5));

  const sky = makeSky();
  scene.add(sky);

  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 4 });
  composer.addPass(new RenderPass(scene, camera));
  const glow = new EffectPass(camera,
    new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.05, luminanceSmoothing: 0.2, intensity: 0.7, radius: 0.7 }),
    new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    new VignetteEffect({ offset: 0.32, darkness: 0.32 }));
  const edges = new EffectPass(camera, new FXAAEffect()); // the cheaper way to smooth edges
  composer.addPass(glow); composer.addPass(edges);
  composer.setSize(WIDTH, HEIGHT, false);

  // Camera shake that dies away by itself.
  let shakePower = 0;
  const view = { x: 0, y: 0 }; // slides the picture sideways without moving the camera
  const callbacks = new Set();
  const stats = { fps: 60, worst: 0, frames: 0, sharpness: 1, level: 0 };
  let last = 0;

  function setLevel(level) {
    const { sharpness, smoothing } = LEVELS[level];
    stats.level = level; stats.sharpness = sharpness;
    composer.multisampling = smoothing;
    edges.enabled = edges.renderToScreen = !smoothing;
    glow.renderToScreen = !!smoothing;
    composer.setSize(Math.round(WIDTH * sharpness), Math.round(HEIGHT * sharpness), false);
  }
  setLevel(0);

  // If the Mac can't keep up, make the picture a little simpler. It looks at the typical frame
  // over about 1.5 seconds, so one hiccup doesn't count.
  let times = [], spent = 0, first = 0, settled = false;
  function keepUp(ms) {
    if (settled || stats.frames < 90) return;
    times.push(ms); spent += ms;
    if (spent < 1500 || times.length < 12) return;
    const typical = times.sort((a, b) => a - b)[times.length >> 1];
    times = []; spent = 0;
    if (typical < 20 || typical > 120) return; // fast enough, or the page is hidden and hardly running
    first ||= typical;
    if (stats.level < LEVELS.length - 1) setLevel(Math.min(LEVELS.length - 1, stats.level + (typical > 28 ? 2 : 1)));
    else {
      settled = true;
      if (typical > first * 0.9) setLevel(0); // simpler didn't help (Low Power Mode does this), so keep it pretty
    }
  }
  document.addEventListener('visibilitychange', () => { // coming back into view: start again from the best picture
    times = []; spent = 0; first = 0; settled = false; last = 0;
    if (!document.hidden && stats.level) setLevel(0);
  });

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
    keepUp(raw * 1000);
    // Snap to exactly one 60 Hz frame when close, which avoids tiny stutters.
    let dt = Math.min(raw, 0.05);
    if (Math.abs(dt - 1 / 60) < 0.003) dt = 1 / 60;
    frame(dt, now / 1000);
  }

  return {
    THREE, renderer, composer, scene, camera, sun, sky, stats, view, frame, setLevel, keepUp,
    onFrame(fn) { callbacks.add(fn); return () => callbacks.delete(fn); },
    shake(power = 0.5) { shakePower = Math.min(1, Math.max(shakePower, power)); },
    start() { requestAnimationFrame(loop); },
  };
}

// What shiny things reflect: a photo studio with big soft lamps, a blue ceiling and a warm floor.
let studioMap;
export function studioLight() {
  if (studioMap) return studioMap;
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 p; void main(){ float h = normalize(p).y;
      vec3 c = mix(vec3(0.62, 0.42, 0.3), vec3(0.75, 0.72, 0.68), smoothstep(-0.7, 0.05, h)); c = mix(c, vec3(0.5, 0.78, 1.15), smoothstep(0.0, 0.8, h));
      gl_FragColor = vec4(c, 1.0); }`,
  })));
  const lamp = (x, y, z, w, h, color, power) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
  };
  lamp(-9, 9, 9, 8, 8, '#fff2dc', 9); // main softbox, up and to the left
  lamp(12, 4, 5, 3, 12, '#ffffff', 5); // tall strip on the right
  lamp(8, 7, -11, 9, 5, '#cfe9ff', 3.5); // cool light from behind
  lamp(-12, 3, -7, 3, 10, '#ffd9b8', 4); // warm light from behind
  const maker = new THREE.PMREMGenerator(shared.renderer);
  studioMap = maker.fromScene(room, 0.02).texture;
  maker.dispose();
  room.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return studioMap;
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
    piles.get(o.material).push({ geo, mesh: o });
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
