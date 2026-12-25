// The arena: a giant paddling pool that is too full, so water pours over the edge all the way round.
// When it deflates, everything here shrinks by changing one number: radius.
import * as THREE from 'three';
import { paint } from '../../engine/scenery.js';
import { vinyl } from '../../engine/stage.js';
import { FOAM_GLSL, WAVES_GLSL, waveHeight } from '../../engine/water.js';
import { SEA } from './sim.js';

const CALM = 0.42; // the pool has smaller waves than the sea
const BASE = 10;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createPool(wake) {
  const group = new THREE.Group();
  const u = {
    uTime: { value: 0 }, uR: { value: 8 }, uDanger: { value: 0 }, uNext: { value: 99 }, uFlow: { value: 0 },
    uWake: { value: wake.texture }, uWakeSize: { value: wake.size },
  };

  // ---------- Water: a flat disc that rolls over the edge and falls into the sea ----------
  // Each point stores its direction from the middle, and how far along that path it is.
  const AROUND = 200, FLAT = 40, FALL = 26, spots = [], index = [];
  for (let j = 0; j <= FLAT + FALL; j++) {
    const k = j <= FLAT ? (j / FLAT) ** 0.8 : 1 + (j - FLAT) / FALL;
    for (let i = 0; i <= AROUND; i++) { const t = (i / AROUND) * Math.PI * 2; spots.push(Math.cos(t), k, Math.sin(t)); }
  }
  for (let j = 0; j < FLAT + FALL; j++) for (let i = 0; i < AROUND; i++) {
    const a = j * (AROUND + 1) + i, b = a + AROUND + 1;
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(spots.length), 3));
  geo.setIndex(index);
  const mat = new THREE.MeshPhysicalMaterial({ color: '#19c3e6', roughness: 0.12, clearcoat: 0.7, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime, uR; varying vec3 vPool; varying float vAng;\n${WAVES_GLSL}
        void shape(vec3 p, out vec3 at, out vec3 n) {
          vec2 d = p.xz; float k = p.y;
          if (k <= 1.0) {
            float r = k * (uR - 0.25); vec2 xz = d * r; vec3 w = waves(xz) * ${CALM} * (1.0 - 0.85 * smoothstep(uR - 1.8, uR - 0.3, r));
            at = vec3(xz.x, w.x, xz.y); n = normalize(vec3(-w.y, 1.0, -w.z));
          } else {
            float t = k - 1.0, a = min(t / 0.22, 1.0) * 1.45, f = max(0.0, (t - 0.22) / 0.78), ang = atan(d.y, d.x);
            float wob = 0.05 * sin(ang * 34.0 + uTime * 2.0) * f + 0.04 * sin(ang * 13.0 - uTime * 3.0 + f * 5.0) * f;
            at = vec3(d.x, 0.0, d.y) * (uR - 0.25 + 0.58 * sin(a) + 0.32 * f + wob);
            at.y = -0.5 * (1.0 - cos(a)) - f * ${(-SEA - 0.3).toFixed(2)};
            n = normalize(vec3(d.x * sin(a), cos(a) + 0.02, d.y * sin(a)));
          }
        }`)
      .replace('#include <beginnormal_vertex>', 'vec3 spotAt, objectNormal; shape(position, spotAt, objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed = spotAt; vPool = vec3(spotAt.xz, position.y); vAng = atan(position.z, position.x);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime, uR, uDanger, uNext, uFlow, uWakeSize; uniform sampler2D uWake; varying vec3 vPool; varying float vAng;\n${FOAM_GLSL}
        float hash1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hash1(i), hash1(i+vec2(1,0)), f.x), mix(hash1(i+vec2(0,1)), hash1(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float r = length(vPool.xy), k = vPool.z;
        vec3 deep = vec3(0.02, 0.42, 0.78), shallow = vec3(0.10, 0.80, 0.90);
        if (k <= 1.0) {
          float edge = smoothstep(uR - 2.4, uR - 0.2, r);
          vec3 c = mix(deep, shallow, 0.35 + 0.65 * edge);
          float line = 1.0 - smoothstep(0.02, 0.10, foam(vPool.xy * (0.55 - uFlow / max(r, 1.5))));
          c = mix(c, vec3(0.75, 0.98, 1.0), line * (0.32 + 0.3 * edge));
          // Danger: the ring that is about to go flashes, with stripes running outwards.
          float zone = smoothstep(uNext - 0.06, uNext + 0.06, r) * uDanger;
          float stripes = smoothstep(0.42, 0.5, abs(fract((r - uTime * 2.2) * 0.62) - 0.5) * 1.6);
          c = mix(c, mix(vec3(0.85, 0.0, 0.03), vec3(1.0, 0.45, 0.0), stripes), zone);
          float w = min(1.0, texture2D(uWake, vPool.xy / uWakeSize + 0.5).r);
          float bubbly = smoothstep(0.22, 0.95, w + (vnoise(vPool.xy * 4.5 + uTime * 0.3) + vnoise(vPool.xy * 11.0) * 0.5 - 0.75) * 0.85 * smoothstep(0.02, 0.3, w));
          c = mix(c, vec3(0.96, 1.0, 1.0), bubbly * 0.88);
          c = mix(c, vec3(1.0), smoothstep(uR - 0.42, uR - 0.22, r + 0.1 * sin(vAng * 40.0 + uTime * 3.0)) * 0.75);
          diffuseColor.rgb = c;
        } else {
          float f = k - 1.0, across = vAng * 26.0;
          float streak = vnoise(vec2(across, f * 3.0 - uTime * 2.6)) * 0.6 + vnoise(vec2(across * 2.7, f * 5.0 - uTime * 4.2)) * 0.4;
          float gap = vnoise(vec2(across * 0.55 + 7.0, f * 1.4 - uTime * 1.1));
          if (f > 0.2 && gap < 0.30 + 0.16 * f) discard; // the pool shows through between the streams
          float rim = 1.0 - smoothstep(0.30 + 0.16 * f, 0.38 + 0.16 * f, gap);
          vec3 c = mix(vec3(0.12, 0.66, 0.92), vec3(0.92, 0.99, 1.0), smoothstep(0.42, 0.72, streak));
          c = mix(c, vec3(1.0), max(max(rim * step(0.2, f), 1.0 - smoothstep(0.0, 0.16, f)) * 0.8, smoothstep(0.75, 1.0, f)));
          diffuseColor.rgb = c;
        }`);
  };
  const water = new THREE.Mesh(geo, mat);
  water.frustumCulled = false;
  water.receiveShadow = true;
  group.add(water);

  // ---------- The inflatable pool under it ----------
  const grow = (material) => { // moves every point out or in, so the tubes stay fat when the pool shrinks
    material.onBeforeCompile = (s) => {
      s.uniforms.uR = u.uR;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uR;')
        .replace('#include <begin_vertex>', `float far = length(position.xz); vec3 transformed = position; transformed.xz *= (far - ${BASE.toFixed(1)} + uR) / far;`);
    };
    material.customProgramCacheKey = () => 'grow';
    return material;
  };
  const band = (a, b, n) => paint(1024, 64, (g) => {
    g.fillStyle = a; g.fillRect(0, 0, 1024, 64); g.fillStyle = b;
    for (let i = 0; i < n; i++) { g.beginPath(); g.arc(((i + 0.5) / n) * 1024, 14, 13, 0, 7); g.fill(); }
  });
  [['#ff4d5e', '#ffffff'], ['#ffc21f', '#ff8a2a'], ['#2f9bff', '#ffffff']].forEach(([a, b], i) => {
    const map = band(a, b, 16); map.wrapS = THREE.RepeatWrapping; map.repeat.x = 4;
    const tube = new THREE.Mesh(new THREE.TorusGeometry(BASE - 0.42, 0.62, 22, 160).rotateX(Math.PI / 2), grow(vinyl('#ffffff', { map })));
    tube.position.y = -0.72 - i * 1.08;
    tube.frustumCulled = false; tube.receiveShadow = true;
    group.add(tube);
  });

  // ---------- Churning foam where the waterfall lands ----------
  const churnGeo = new THREE.RingGeometry(BASE - 0.3, BASE + 2.6, 160, 6).rotateX(-Math.PI / 2);
  const churn = new THREE.Mesh(churnGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: u,
    vertexShader: `uniform float uTime, uR; varying vec2 at; varying float off;\n${WAVES_GLSL}
      void main(){ float far = length(position.xz); off = far - ${BASE.toFixed(1)}; at = position.xz / far * (off + uR);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(at.x, waves(at).x + 0.06, at.y, 1.0); }`,
    fragmentShader: `uniform float uTime; varying vec2 at; varying float off;\n${FOAM_GLSL}
      void main(){ float f = foam(vec2(atan(at.x, at.y) * 13.0, off * 1.6 - uTime * 1.1)); // rolls outwards
        float a = (1.0 - smoothstep(0.5, 2.5, off)) * smoothstep(0.55, 0.1, f + off * 0.18 - 0.12);
        gl_FragColor = vec4(vec3(0.95, 1.0, 1.0), clamp(a, 0.0, 1.0) * 0.95); }`,
  }));
  churn.position.y = SEA;
  churn.frustumCulled = false;
  group.add(churn);

  return {
    group, u,
    get radius() { return u.uR.value; },
    set radius(r) { u.uR.value = r; },
    heightAt(x, z, time) { return waveHeight(x, z, time) * CALM * (1 - 0.85 * smooth(u.uR.value - 1.8, u.uR.value - 0.3, Math.hypot(x, z))); },
    update(time) { u.uTime.value = time; },
  };
}
