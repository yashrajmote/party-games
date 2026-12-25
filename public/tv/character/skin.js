// Skin: paints the photo onto a head-shaped picture, invents what the photo can't show, and lights it softly.
import * as THREE from 'three';
import { shared } from '../engine/stage.js';

const NOISE = /* glsl */`
  float hash(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float noise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float cells(vec3 p){ vec3 i = floor(p), f = fract(p); float best = 9.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = vec3(x, y, z), c = i + g; vec3 o = vec3(hash(c), hash(c + 7.7), hash(c + 15.1)); best = min(best, length(g + o - f)); }
    return best; }
  float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }`;

const flatVertex = 'out vec2 at; void main(){ at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (fragmentShader, uniforms, vertexShader = flatVertex) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, side: THREE.DoubleSide, vertexShader, fragmentShader: `out vec4 color; ${fragmentShader}`,
  uniforms: Object.fromEntries(uniforms.map((u) => [u, { value: null }])),
});

let kit;
function tools() {
  if (kit) return kit;
  kit = {
    camera: new THREE.Camera(), screen: new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), head: new THREE.Mesh(),
    // 1. Photo -> head picture, with the photo's own light and shine taken off.
    photo: pass(/* glsl */`
      in vec2 vOwn, vMirror; in vec3 vBlend; in vec4 vLight;
      uniform sampler2D photo; uniform vec3 skin; uniform float beard, flatPhoto;
      ${NOISE}
      vec3 read(vec2 p, float light){
        vec3 c = texture(photo, p).rgb; c += (c - textureLod(photo, p, 2.2).rgb) * 0.35;
        c = mix(c, textureLod(photo, p, 4.5).rgb, clamp(vLight.z, 0.0, 1.0) * 0.85);
        c = max(c, 0.0) / light;
        float l = lum(c), top = lum(skin) * 1.22; // tones down shiny spots
        float over = max(0.0, l - top); vec3 calm = skin * (top + over * 0.45) / lum(skin);
        return mix(c, calm, smoothstep(0.0, 0.5, over / top) * 0.7 * (1.0 - smoothstep(0.9, 1.0, flatPhoto)));
      }
      void main(){
        vec3 c = mix(read(vOwn, vLight.x), read(vMirror, vLight.y), vBlend.x);
        float edge = vBlend.y, keep = smoothstep(0.0, mix(1.2, 2.4, clamp(vBlend.z, 0.0, 1.0)), edge);
        vec3 tint = c / (lum(c) + 0.02) - skin / (lum(skin) + 0.02);
        float odd = abs(log((lum(c) + 0.01) / (lum(skin) + 0.01))) * 0.75 + length(tint) * 0.35; // hair or background, not skin
        keep *= 1.0 - max(vBlend.z, 0.0) * smoothstep(0.24, 0.5, odd);
        keep *= 1.0 - (1.0 - smoothstep(0.4, 2.0, edge)) * (1.0 - beard) * smoothstep(0.3, 0.6, odd);
        float thinLine = abs(log((lum(texture(photo, vOwn).rgb) + 0.01) / (lum(textureLod(photo, vOwn, 5.5).rgb) + 0.01)));
        keep *= 1.0 - clamp(vLight.w, 0.0, 1.0) * max(smoothstep(0.2, 0.34, odd), smoothstep(0.1, 0.2, thinLine)); // rubs out photographed glasses
        keep = mix(keep, smoothstep(0.0, 1.5, edge), flatPhoto);
        color = vec4(c * keep, keep);
      }`, ['photo', 'skin', 'beard', 'flatPhoto'], /* glsl */`
      in vec2 photoUv, mirrorUv; in vec4 light; in vec3 blend; out vec2 vOwn, vMirror; out vec4 vLight; out vec3 vBlend;
      void main(){ vOwn = photoUv; vMirror = mirrorUv; vLight = light; vBlend = blend; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`),
    // 2. Shrink, then grow back, so colors flow into the empty parts.
    shrink: pass(`in vec2 at; uniform sampler2D from; uniform vec2 px;
      void main(){ color = (texture(from, at + px * vec2(-0.5)) + texture(from, at + px * vec2(0.5, -0.5)) + texture(from, at + px * vec2(-0.5, 0.5)) + texture(from, at + px * 0.5)) * 0.25; }`, ['from', 'px']),
    grow: pass(`in vec2 at; uniform sampler2D own, small; uniform vec2 px; uniform float last;
      void main(){ vec4 o = texture(own, at); vec4 s = vec4(0.0);
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture(small, at + px * vec2(x, y)) * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
        s /= 16.0;
        color = last > 0.5 ? vec4(o.rgb / max(o.a, 0.0001), 1.0) : vec4(o.rgb + s.rgb * (1.0 - o.a), 1.0); }`, ['own', 'small', 'px', 'last']),
    // 3. The finished color, with gentle blotches like real skin.
    paint: pass(/* glsl */`
      in vec2 at; in vec3 p; in vec4 vMask, vZones; uniform sampler2D own, small; uniform vec3 skin; uniform float hasPhoto; ${NOISE}
      void main(){
        vec3 c = skin;
        if (hasPhoto > 0.5) { vec4 o = texture(own, at); c = o.rgb + texture(small, at).rgb * (1.0 - o.a); c = mix(c, skin, smoothstep(0.03, 0.34, vMask.w)); }
        else { c = mix(c, skin * vec3(0.92, 0.5, 0.45), clamp(vZones.y * 1.3, 0.0, 1.0) * 0.75); c = mix(c, skin * vec3(1.05, 0.72, 0.62), vZones.w * 0.55); }
        float made = hasPhoto > 0.5 ? smoothstep(0.0, 0.25, vMask.w) : 0.8;
        float blotch = noise(p * 9.0) * 0.5 + noise(p * 24.0) * 0.3 + noise(p * 70.0) * 0.2 - 0.5;
        c *= 1.0 + blotch * mix(0.03, 0.14, made);
        c.gb *= 1.0 - (noise(p * 13.0 + 5.0) - 0.4) * 0.09 * made;
        c = mix(c, c * vec3(1.05, 0.8, 0.74), max(vMask.y, 0.0) * 0.7); // ears are pinker
        color = vec4(max(c, 0.0), 1.0);
      }`, ['own', 'small', 'skin', 'hasPhoto'], /* glsl */`
      in vec4 mask, zones; out vec2 at; out vec3 p; out vec4 vMask, vZones;
      void main(){ at = uv; p = position; vMask = mask; vZones = zones; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`),
    // 4. Height of pores, wrinkles and brows, then the slopes the light needs.
    height: pass(/* glsl */`
      in vec2 at; in vec3 p; in vec4 vMask, vZones; uniform sampler2D own; uniform float hasPhoto, sharp; ${NOISE}
      void main(){
        float detail = 0.0;
        if (hasPhoto > 0.5) { float a = log(lum(textureLod(own, at, sharp).rgb) + 0.02), b = log(lum(textureLod(own, at, sharp + 3.6).rgb) + 0.02);
          detail = clamp(a - b, -0.4, 0.25) * mix(1.0, -0.5, clamp(vZones.x * 1.4, 0.0, 1.0)) * (1.0 - vMask.w); }
        float lips = clamp(vZones.y * 1.3, 0.0, 1.0), open = 1.0 - lips;
        float pore = 1.0 - smoothstep(0.08, 0.42, cells(p * 62.0));
        float grain = noise(p * 120.0) * 0.6 + noise(p * 210.0) * 0.4;
        float creases = noise(vec3(p.x * 85.0, p.y * 9.0, p.z * 20.0));
        float h = detail * 1.5 - pore * 0.2 * open * (0.45 + vZones.z * 0.8 + vZones.w * 0.5) + grain * 0.12 * open + creases * 0.32 * lips;
        float rough = 0.53 - clamp(vZones.z, 0.0, 1.0) * 0.13 - lips * 0.2 + (grain - 0.5) * 0.12 + pore * 0.08;
        color = vec4(h, clamp(rough, 0.2, 0.9), hash(floor(p * 260.0)), 1.0);
      }`, ['own', 'hasPhoto', 'sharp'], /* glsl */`
      in vec4 mask, zones; out vec2 at; out vec3 p; out vec4 vMask, vZones;
      void main(){ at = uv; p = position; vMask = mask; vZones = zones; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`),
    slope: pass(`in vec2 at; uniform sampler2D own; uniform vec2 px;
      void main(){ vec4 o = texture(own, at); if (o.a < 0.5) { color = vec4(0.5, 0.5, 0.5, 0.5); return; }
        float l = texture(own, at - vec2(px.x, 0.0)).r, r = texture(own, at + vec2(px.x, 0.0)).r, d = texture(own, at - vec2(0.0, px.y)).r, u = texture(own, at + vec2(0.0, px.y)).r;
        vec3 n = normalize(vec3((l - r) * 1.1, (d - u) * 1.1, 1.0));
        color = vec4(n.xy * 0.5 + 0.5, o.g, o.b); }`, ['own', 'px']),
  };
  return kit;
}

const target = (size, extra = {}) => new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, type: THREE.HalfFloatType, ...extra });

export function bakeSkin({ geometry, size, skin, photo, flat, beard = 0, faceTris, rows }) {
  const t = tools(), { renderer } = shared;
  const before = renderer.getRenderTarget(), clear = renderer.autoClear, ink = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  const run = (mesh, material, out, values, wipe = true) => {
    for (const [k, v] of Object.entries(values)) material.uniforms[k].value = v;
    mesh.material = material; mesh.frustumCulled = false;
    renderer.setRenderTarget(out);
    if (wipe) renderer.clear(true, false, false);
    renderer.render(mesh, t.camera);
  };
  renderer.autoClear = false; renderer.setClearColor('#000000', 0);
  const skinColor = new THREE.Vector3(...skin), px = (n) => new THREE.Vector2(1 / n, 1 / n);
  const final = { depthBuffer: false, type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 };
  const map = new THREE.WebGLRenderTarget(size, size, { ...final, colorSpace: THREE.SRGBColorSpace });
  const detail = new THREE.WebGLRenderTarget(size, size, final);

  const sheet = new THREE.BufferGeometry();
  const count = geometry.attributes.position.count;
  const weave = (lists) => { const out = new Float32Array(count * lists.length); lists.forEach((l, k) => { for (let i = 0; i < count; i++) out[i * lists.length + k] = l[i]; }); return new THREE.BufferAttribute(out, lists.length); };
  for (const name of ['position', 'uv', 'mask']) sheet.setAttribute(name, geometry.attributes[name]);
  for (const [name, lists] of Object.entries(rows)) sheet.setAttribute(name, weave(lists));

  const steps = [];
  let picture;
  if (photo) {
    picture = new THREE.CanvasTexture(photo);
    picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 8;
    const first = target(size); steps.push(first);
    sheet.setIndex(faceTris.flat());
    t.head.geometry = sheet;
    run(t.head, t.photo, first, { photo: picture, skin: skinColor, beard, flatPhoto: flat ? 1 : 0 });
    for (let n = size / 2; n >= 1; n /= 2) { const next = target(n); run(t.screen, t.shrink, next, { from: steps.at(-1).texture, px: px(n * 2) }); steps.push(next); }
    for (let i = steps.length - 1; i > 0; i--) {
      const n = steps[i].width, full = target(n), last = i === steps.length - 1;
      run(t.screen, t.grow, full, { own: steps[i].texture, small: last ? null : steps[i + 1].texture, px: px(Math.max(1, n / 2)), last: last ? 1 : 0 });
      steps[i].dispose(); steps[i] = full;
    }
  }
  sheet.setIndex(geometry.index);
  t.head.geometry = sheet;
  const colors = { own: steps[0]?.texture ?? null, small: steps[1]?.texture ?? null, skin: skinColor, hasPhoto: photo ? 1 : 0 };
  if (photo) run(t.screen, t.grow, map, { own: colors.own, small: colors.small, px: px(size / 2), last: 0 });
  else { renderer.setClearColor(new THREE.Color(...skin), 1); renderer.setRenderTarget(map); renderer.clear(); renderer.setClearColor('#000000', 0); }
  run(t.head, t.paint, map, colors, false);
  const bumps = target(size);
  run(t.head, t.height, bumps, { own: map.texture, hasPhoto: photo ? 1 : 0, sharp: Math.max(0, Math.log2(size / 1024)) });
  run(t.screen, t.slope, detail, { own: bumps.texture, px: px(size) });

  for (const s of [...steps, bumps]) s.dispose();
  picture?.dispose();
  for (const name of Object.keys(rows)) sheet.deleteAttribute(name);
  renderer.setRenderTarget(before); renderer.autoClear = clear; renderer.setClearColor(ink, alpha);
  return { map: map.texture, detail: detail.texture, freeSkin() { map.dispose(); detail.dispose(); } };
}

// ---------- The skin material ----------
// Real skin lets some light in, so shadows have soft, warm edges and ears glow from behind.
const lightCode = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', /* glsl */`
  float hard = dot( geometryNormal, directLight.direction ), soft = dot( smoothNormal, directLight.direction );
  vec3 reach = vec3( 0.42, 0.17, 0.1 );
  vec3 lit = saturate( ( vec3( mix( hard, soft, 0.75 ), mix( hard, soft, 0.35 ), hard ) + reach ) / ( ( 1.0 + reach ) * ( 1.0 + reach * 0.6 ) ) );
  reflectedLight.directDiffuse += lit * directLight.color * diffuseBRDF * ( 1.0 - F );
  float glow = pow( saturate( dot( geometryViewDir, normalize( - directLight.direction - geometryNormal * 0.35 ) ) ), 2.0 );
  reflectedLight.directDiffuse += directLight.color * material.diffuseContribution * vec3( 1.0, 0.3, 0.16 ) * glow * thinness * 0.7;`);

export function skinMaterial({ map, detail }) {
  const m = new THREE.MeshPhysicalMaterial({ map, normalMap: detail, roughness: 1, clearcoat: 0.22, clearcoatRoughness: 0.34, normalScale: new THREE.Vector2(0.9, 0.9) });
  m.userData.hair = { value: new THREE.Color('#000000') };
  m.onBeforeCompile = (s) => {
    s.uniforms.hairColor = m.userData.hair;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 mask; attribute vec2 scalp; varying vec4 vMask; varying vec2 vScalp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMask = mask; vScalp = scalp;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vMask; varying vec2 vScalp; uniform vec3 hairColor; vec3 smoothNormal; float thinness;')
      .replace('#include <lights_physical_pars_fragment>', lightCode)
      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        vec4 fine = texture2D( normalMap, vNormalMapUv );
        float stubble = smoothstep( 0.25, 0.8, vScalp.x + ( fine.a - 0.5 ) * 0.55 * ( 1.0 - abs( vScalp.x * 2.0 - 1.0 ) ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, hairColor * vec3( 0.5, 0.55, 0.6 ), stubble * 0.985 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.62, 0.24, 0.2 ), vMask.z * 0.55 );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( fine.b, 0.24, vMask.z ); roughnessFactor = mix( roughnessFactor, 0.7, stubble );')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif ( ! ( dot( normal, normal ) > 0.5 ) ) { normal = vec3( 0.0, 0.0, 1.0 ); nonPerturbedNormal = normal; }')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        smoothNormal = normal; thinness = max( vMask.y, 0.0 );
        vec3 mapN = vec3( ( fine.xy * 2.0 - 1.0 ) * normalScale, 0.0 ); mapN.z = sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) );
        vec3 bent = tbn * mapN;
        normal = dot( bent, bent ) > 0.0001 ? normalize( bent ) : normal; // skips folds where the picture has no direction`)
      .replace('#include <aomap_fragment>', /* glsl */`
        float shade = clamp( vMask.x * ( 1.0 - vScalp.y ), 0.02, 1.0 );
        vec3 warmShade = pow( vec3( shade ), vec3( 0.75, 1.0, 1.1 ) );
        reflectedLight.indirectDiffuse *= warmShade; reflectedLight.directDiffuse *= mix( vec3( 1.0 ), warmShade, 0.6 );
        float shine = shade * ( 1.0 - 0.8 * max( stubble, saturate( - vMask.y ) ) ); // teeth and scalp are not glossy
        reflectedLight.indirectSpecular *= shine * shine; reflectedLight.directSpecular *= shine; clearcoatSpecularIndirect *= shine * shine; clearcoatSpecularDirect *= shine;`);
  };
  m.customProgramCacheKey = () => 'party-skin';
  return m;
}
