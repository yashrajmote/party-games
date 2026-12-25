// Takes a picture of a player's 3D head, to show on their phone.
import * as THREE from 'three';
import { shared, studioLight } from '../engine/stage.js';

const SIZE = 640;
let kit;
function studio() {
  if (kit) return kit;
  const scene = new THREE.Scene();
  scene.environment = studioLight();
  scene.environmentIntensity = 0.62;
  const sun = new THREE.DirectionalLight('#fff3df', 2.1), rim = new THREE.DirectionalLight('#9fd4ff', 1.6);
  sun.position.set(-3, 4, 6); rim.position.set(4, 3, -5);
  // The same kind of lights as the game, so the Mac doesn't have to prepare new materials.
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.normalBias = 0.02; sun.shadow.bias = -0.0004; sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -1.7, right: 1.7, top: 1.7, bottom: -1.7, near: 1, far: 14 });
  scene.fog = new THREE.Fog('#bfeaff', 45, 130);
  scene.add(sun, rim, new THREE.HemisphereLight('#dff3ff', '#ffc9a3', 0.6));
  const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 20);
  camera.position.set(0, 0.15, 4.7);
  camera.lookAt(0, 0.06, 0);
  const photo = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
  const print = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false });
  // Turns the bright 3D picture into normal screen colors.
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, uniforms: { map: { value: photo.texture }, toneMappingExposure: { value: 1 } },
    vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 at; uniform sampler2D map;
      vec3 neutral(vec3 c){ float x = min(c.r, min(c.g, c.b)), o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o;
        float p = max(c.r, max(c.g, c.b)); if (p < 0.76) return c;
        float n = 1.0 - 0.0576 / (p + 0.24 - 0.76); c *= n / p; return mix(c, vec3(n), 1.0 - 1.0 / (0.15 * (p - n) + 1.0)); }
      void main(){ vec4 t = texture2D(map, at); vec3 c = t.a > 0.001 ? neutral(max(t.rgb / t.a, 0.0)) : vec3(0.0);
        gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(0.41666)) - 0.055, step(0.0031308, c)), t.a); }`,
  }));
  paper.frustumCulled = false;
  kit = { scene, camera, photo, print, paper, flat: new THREE.Camera() };
  return kit;
}

export async function takePortrait(head, expression = 'normal') {
  const { scene, camera, photo, print, paper, flat } = studio(), { renderer } = shared;
  const { group } = head, home = group.parent;
  const place = [group.position.clone(), group.quaternion.clone(), group.scale.clone()];
  const before = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), clear = renderer.autoClear;
  const relax = head.pose(expression);
  // Borrow the real head for one picture, then put it straight back.
  group.position.set(0, 0, 0); group.quaternion.setFromEuler(new THREE.Euler(0.04, 0.3, 0)); group.scale.setScalar(1);
  // Step back for long hair, so the ends are in the picture.
  const long = ['long', 'shag'].includes(head.hairStyle.style);
  camera.position.set(0, long ? -0.02 : 0.15, long ? 5.6 : 4.7); camera.lookAt(0, long ? -0.12 : 0.06, 0);
  scene.add(group);
  try {
    renderer.autoClear = true; renderer.setClearColor('#000000', 0);
    renderer.setRenderTarget(photo); renderer.render(scene, camera);
    renderer.setRenderTarget(print); renderer.render(paper, flat);
  } finally {
    relax();
    group.position.copy(place[0]); group.quaternion.copy(place[1]); group.scale.copy(place[2]);
    if (home) home.add(group); else group.removeFromParent();
    renderer.setRenderTarget(before); renderer.setClearColor(color, alpha); renderer.autoClear = clear;
  }
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  await renderer.readRenderTargetPixelsAsync(print, 0, 0, SIZE, SIZE, pixels);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d'), image = g.createImageData(SIZE, SIZE), row = SIZE * 4;
  for (let y = 0; y < SIZE; y++) image.data.set(pixels.subarray((SIZE - 1 - y) * row, (SIZE - y) * row), y * row);
  g.putImageData(image, 0, 0);
  const blob = await new Promise((done) => { canvas.toBlob(done, 'image/png'); });
  return blob.arrayBuffer();
}
