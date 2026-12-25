// A sunny cartoon sea. The same wave formula is available to the game code,
// so boats can float on exactly the waves you see.
import * as THREE from 'three';

const WAVES = [ // direction x, direction z, height, length, speed
  [1.0, 0.25, 0.10, 7.5, 1.3],
  [-0.4, 1.0, 0.07, 5.0, 1.7],
  [0.7, -0.8, 0.04, 2.9, 2.3],
];

export function waveHeight(x, z, time) {
  let h = 0;
  for (const [dx, dz, a, len, sp] of WAVES) h += a * Math.sin(((x * dx + z * dz) * 2 * Math.PI) / len + time * sp);
  return h;
}

// The same waves and foam pattern, for use inside materials.
export const WAVES_GLSL = `vec3 waves(vec2 p){ float h = 0.0; vec2 slope = vec2(0.0);\n${WAVES.map(([dx, dz, a, len, sp]) => {
  const k = (2 * Math.PI) / len;
  return `{ float ph = (p.x*${dx.toFixed(3)} + p.y*${dz.toFixed(3)})*${k.toFixed(4)} + uTime*${sp.toFixed(3)};
    h += ${a.toFixed(3)}*sin(ph); vec2 g = vec2(${dx.toFixed(3)}, ${dz.toFixed(3)})*${(a * k).toFixed(4)}*cos(ph); slope += g; }`;
}).join('\n')}\nreturn vec3(h, slope); }`;
export const FOAM_GLSL = `vec2 cell(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3))))*43758.5453); }
  float foam(vec2 p){ vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
    for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){ vec2 g = vec2(x,y); vec2 o = 0.5+0.4*sin(uTime*0.7+6.28*cell(i+g));
      float d = length(g+o-f); if (d<a){ b=a; a=d; } else b=min(b,d); } return b-a; }`;

export function createWater({ size = 260, level = -1.1 } = {}) {
  const time = { value: 0 }, at = { value: new THREE.Vector2() }; // at: where the middle of the mesh is, so it can follow a camera
  const mat = new THREE.MeshPhysicalMaterial({ color: '#12b5dd', roughness: 0.16, clearcoat: 0.6, clearcoatRoughness: 0.1 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = time; s.uniforms.uAt = at;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform vec2 uAt; varying vec3 vSea;\n${WAVES_GLSL}`)
      .replace('#include <beginnormal_vertex>', 'vec3 w = waves(position.xz + uAt); vec3 objectNormal = normalize(vec3(-w.y, 1.0, -w.z));')
      .replace('#include <begin_vertex>', 'vec3 transformed = position; transformed.y += w.x; vSea = vec3(position.xz + uAt, w.x);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform vec2 uAt; varying vec3 vSea;
        ${FOAM_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float far = smoothstep(75.0, 18.0, length(vSea.xy - uAt));
        float line = (1.0 - smoothstep(0.02, 0.10, foam(vSea.xy*0.42 + vSea.z))) * far;
        diffuseColor.rgb = mix(diffuseColor.rgb*0.82, vec3(0.25,0.92,0.93), smoothstep(-0.2, 0.22, vSea.z));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), line*0.55);`);
  };
  // Fine triangles near the middle, large ones far away.
  const geo = new THREE.PlaneGeometry(2, 2, 150, 150).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const curve = (v) => Math.sign(v) * (Math.abs(v) ** 2.2) * (size / 2);
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, curve(pos.getX(i)), 0, curve(pos.getZ(i)));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = level;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, level, follow(x, z = 0) { mesh.position.x = x; mesh.position.z = z; at.value.set(x, z); }, update(t) { time.value = t; }, heightAt: (x, z, t) => level + waveHeight(x, z, t) };
}
