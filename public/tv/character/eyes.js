// Real eyeballs: a wet, clear front with a colored iris sitting deeper inside.
import * as THREE from 'three';

// Fine threads of the iris, drawn once in grey and tinted for each person.
let threads;
function irisThreads() {
  if (threads) return threads;
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, S, S); g.translate(S / 2, S / 2); g.lineCap = 'round';
  for (let i = 0; i < 1500; i++) {
    const t = rnd() * Math.PI * 2, from = S * (0.13 + rnd() * 0.12), to = S * (0.28 + rnd() * 0.2), bend = (rnd() - 0.5) * 0.16;
    const light = rnd() < 0.55 ? 215 : 30;
    g.strokeStyle = `rgba(${light},${light},${light},${0.1 + rnd() * 0.25})`; g.lineWidth = 0.8 + rnd() * 2.2;
    g.beginPath(); g.moveTo(Math.cos(t) * from, Math.sin(t) * from);
    g.quadraticCurveTo(Math.cos(t + bend) * (from + to) / 2, Math.sin(t + bend) * (from + to) / 2, Math.cos(t + bend * 0.4) * to, Math.sin(t + bend * 0.4) * to); g.stroke();
  }
  for (let i = 0; i < 26; i++) { // small dark pits
    const t = rnd() * 6.283, r = S * (0.2 + rnd() * 0.14); g.fillStyle = `rgba(20,20,20,${0.12 + rnd() * 0.16})`;
    g.beginPath(); g.ellipse(Math.cos(t) * r, Math.sin(t) * r, 9 + rnd() * 9, 4 + rnd() * 3, t, 0, 7); g.fill();
  }
  threads = new THREE.CanvasTexture(c); threads.anisotropy = 4;
  return threads;
}

// Both eyes are one mesh. `balls` come from the face: { center, radius, rim }.
export function buildEyes(balls, colors) {
  const parts = { position: [], normal: [], from: [], lid: [], tint: [] }, index = [];
  const brown = [0.075, 0.03, 0.014];
  const seen = colors?.filter(Boolean) ?? [];
  const tint = (seen.length ? [0, 1, 2].map((k) => seen.reduce((s, c) => s + c[k], 0) / seen.length) : brown);
  const peak = Math.max(...tint), lift = (THREE.MathUtils.clamp(peak * 1.7, 0.075, 0.24)) / peak; // photos show eyes darker than they are
  const color = tint.map((x) => { const grey = (tint[0] + tint[1] + tint[2]) / 3; return Math.max(0.004, grey + (x - grey) * 1.25) * lift; });
  const ACROSS = 40, DOWN = 26;
  for (const { center, radius, rim } of balls) {
    const first = parts.position.length / 3;
    for (let i = 0; i <= DOWN; i++) {
      for (let j = 0; j <= ACROSS; j++) {
        const tilt = (i / DOWN) * 1.75, around = (j / ACROSS) * Math.PI * 2;
        const x = Math.sin(tilt) * Math.cos(around), y = Math.sin(tilt) * Math.sin(around), z = Math.cos(tilt);
        const bulge = 1 + 0.035 * (1 - THREE.MathUtils.smoothstep(tilt, 0.2, 0.52));
        const p = [center.x + x * radius * bulge, center.y + y * radius * bulge, center.z + z * radius * bulge];
        let d = 9, above = 9;
        for (const r of rim) { const n = Math.hypot(r.x - p[0], r.y - p[1]); if (n < d) d = n; if (r.y > center.y && Math.abs(r.x - p[0]) < radius * 0.25) above = Math.min(above, r.y - p[1]); }
        parts.position.push(...p); parts.normal.push(x, y, z); parts.from.push(x, y, z);
        parts.lid.push(d / radius, Math.max(0, above) / radius); parts.tint.push(...color);
        if (i < DOWN && j < ACROSS) { const a = first + i * (ACROSS + 1) + j, b = a + ACROSS + 1; index.push(a, b, b + 1, a, b + 1, a + 1); }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, list] of Object.entries(parts)) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, name === 'lid' ? 2 : 3));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, eyeMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

let shared;
function eyeMaterial() {
  if (shared) return shared;
  const m = shared = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03 });
  m.userData.keep = true; // used by every head, so never thrown away
  m.onBeforeCompile = (s) => {
    s.uniforms.threads = { value: irisThreads() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 from, tint; attribute vec2 lid; varying vec3 vFrom, vTint, vLook; varying vec2 vLid;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrom = from; vTint = tint; vLid = lid; vLook = ( inverse( modelViewMatrix ) * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz - position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFrom, vTint, vLook; varying vec2 vLid; uniform sampler2D threads;')
      .replace('#include <map_fragment>', /* glsl */`
        vec3 d = normalize( vFrom );
        vec3 ray = refract( - normalize( vLook ), d, 0.75 );
        const float EDGE = 0.405, DEEP = 0.9; // iris size and how far inside it sits
        vec2 spot = ( d + ray * ( DEEP - d.z ) / min( ray.z, -0.2 ) ).xy / EDGE;
        float r = length( spot ), outside = length( d.xy ) / EDGE;
        vec3 fiber = texture2D( threads, spot * 0.48 + 0.5 ).rgb;
        vec3 iris = vTint * ( 0.35 + 1.5 * fiber.r );
        iris = mix( iris, iris * vec3( 1.5, 1.05, 0.6 ), smoothstep( 0.62, 0.36, r ) * 0.6 ); // warmer near the pupil
        iris *= 1.0 + 0.9 * smoothstep( 0.2, -0.75, spot.y ); // light gathers at the bottom
        iris *= 1.0 - 0.8 * smoothstep( 0.72, 1.0, r );
        iris = mix( vec3( 0.002 ), iris, smoothstep( 0.35, 0.41, r ) );
        float corner = smoothstep( 0.5, 0.95, abs( d.x ) );
        float veins = smoothstep( 0.6, 0.95, texture2D( threads, d.xy * vec2( 0.55, 0.9 ) + 0.21 ).r ) * corner;
        vec3 white = mix( vec3( 0.74, 0.71, 0.68 ), vec3( 0.66, 0.4, 0.35 ), corner * 0.6 + veins * 0.25 );
        float isIris = 1.0 - smoothstep( 0.93, 1.07, outside );
        diffuseColor.rgb = mix( white, iris, isIris );
        float lidShade = mix( 0.3, 1.0, smoothstep( 0.0, 0.2, vLid.x ) ) * mix( 0.45, 1.0, smoothstep( 0.0, 0.42, vLid.y ) );
        diffuseColor.rgb *= lidShade;`)
      .replace('#include <aomap_fragment>', /* glsl */`
        clearcoatSpecularIndirect *= smoothstep( 0.05, 0.4, vLid.y ) * smoothstep( 0.0, 0.12, vLid.x );
        // A window reflection that is always there, so the eyes look alive.
        vec3 bounce = reflect( - geometryViewDir, geometryClearcoatNormal );
        vec2 pane = abs( bounce.xy - vec2( -0.4, 0.46 ) ) - vec2( 0.13, 0.17 );
        reflectedLight.directSpecular += vec3( 1.1 ) * smoothstep( 0.045, -0.02, max( pane.x, pane.y ) ) * smoothstep( 0.02, 0.1, vLid.x );
        reflectedLight.directSpecular += iris * isIris * 0.12;`);
  };
  m.customProgramCacheKey = () => 'party-eye';
  return m;
}
