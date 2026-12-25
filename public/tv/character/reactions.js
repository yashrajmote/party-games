// Cartoon reactions: 3D parts that pop on top of the face. The photo is never changed.
import * as THREE from 'three';
import gsap from 'gsap';
import { vinyl } from '../engine/stage.js';

const INK = '#1f1d2b';
const ball = new THREE.SphereGeometry(1, 28, 20);
const white = vinyl('#ffffff', { roughness: 0.2 });
const ink = vinyl(INK);
const gold = vinyl('#ffc21f', { emissive: '#ff9d00', emissiveIntensity: 0.35 });
const Z = new THREE.Vector3(0, 0, 1);

function mesh(geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  return m;
}
const starShape = (() => {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.48 : 1, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.25, bevelSize: 0.14, bevelThickness: 0.14, bevelSegments: 3 }).center();
})();
class Coil extends THREE.Curve {
  getPoint(t, out = new THREE.Vector3()) { return out.set(Math.cos(t * 31) * 0.55, Math.sin(t * 31) * 0.55, t); }
}
const coil = new THREE.TubeGeometry(new Coil(), 90, 0.11, 6);
const spiral = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = INK; g.lineWidth = 17; g.lineCap = 'round'; g.beginPath();
  for (let i = 0; i <= 200; i++) { const t = (i / 200) * 6 * Math.PI, r = 4 + t * 5.9; g.lineTo(128 + Math.cos(t) * r, 128 + Math.sin(t) * r); }
  g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return vinyl('#ffffff', { map: t });
})();

// ---------- Mouths ----------
const MOUTHS = { // half width, then height above and below the middle
  shocked: { w: 0.62, up: 0.72, down: 1.0, teeth: 0.26 },
  laughing: { w: 1.0, up: 0.2, down: 1.0, teeth: 0.3 },
  crying: { w: 0.95, up: 0.72, down: 0.18, teeth: 0.22, wobble: 0.07 },
  dizzy: { w: 0.7, up: 0.22, down: 0.3, teeth: 0, wobble: 0.13 },
  angry: { w: 0.95, up: 0.42, down: 0.42, teeth: 2, square: true },
  hurt: { w: 0.6, up: 0.18, down: 0.24, teeth: 2, square: true, wobble: 0.05 },
};
function makeMouth(kind, size) {
  const m = MOUTHS[kind];
  const pts = [];
  for (let i = 0; i < 56; i++) {
    const t = (i / 56) * Math.PI * 2;
    const box = m.square ? 0.45 : 1;
    const cx = Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** box, cy = Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** box;
    pts.push(new THREE.Vector2(cx * m.w, cy * (cy > 0 ? m.up : m.down) + (m.wobble ?? 0) * Math.sin(cx * 9)));
  }
  const group = new THREE.Group();
  const plate = (list, mat, z) => mesh(new THREE.ShapeGeometry(new THREE.Shape(list)), mat, 0, 0, z);
  const hole = new THREE.MeshStandardMaterial({ color: '#4a0d1d', roughness: 0.9 });
  group.add(plate(pts, hole, 0));
  if (m.teeth) {
    const cut = m.up - m.teeth * (m.up + m.down);
    group.add(plate(pts.map((p) => new THREE.Vector2(p.x * 0.96, Math.max(p.y * 0.98, cut))), white, 0.015));
  }
  if (m.square) { // gritted teeth
    for (let i = -2; i <= 2; i++) group.add(mesh(new THREE.BoxGeometry(0.035, (m.up + m.down) * 0.9, 0.02), ink, i * m.w * 0.36, (m.wobble ?? 0) * Math.sin(i * 3.2), 0.03));
    group.add(mesh(new THREE.BoxGeometry(m.w * 1.9, 0.035, 0.02), ink, 0, 0, 0.03));
  } else if (m.down > 0.5) {
    group.add(mesh(ball, vinyl('#ff6f86'), 0, -m.down * 0.58, 0.02, m.w * 0.52, m.down * 0.27, 0.1));
  }
  const edge = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y, 0)), true);
  group.add(mesh(new THREE.TubeGeometry(edge, 90, 0.075, 8, true), vinyl('#c92f45'), 0, 0, 0.01));
  group.scale.setScalar(size);
  return group;
}

// ---------- Eyes ----------
const lidOver = (size, skin) => mesh(ball, skin, 0, 0, -0.02, size * 0.86, size * 0.62, size * 0.32);
function arcEye(size, skin, happy) {
  const g = new THREE.Group();
  g.add(lidOver(size, skin));
  const arc = mesh(new THREE.TorusGeometry(size * 0.55, size * 0.12, 10, 24, Math.PI), ink, 0, happy ? -size * 0.22 : size * 0.22, size * 0.26);
  if (!happy) arc.rotation.z = Math.PI;
  g.add(arc);
  return g;
}
function crossEye(size, skin) {
  const g = new THREE.Group();
  g.add(lidOver(size, skin));
  for (const s of [1, -1]) {
    const bar = mesh(new THREE.CapsuleGeometry(size * 0.12, size * 0.85, 6, 12), ink, 0, 0, size * 0.28);
    bar.rotation.z = (s * Math.PI) / 4;
    g.add(bar);
  }
  return g;
}

export class Reactions {
  constructor(headGroup, effects) {
    this.head = headGroup;
    this.effects = effects;
    this.group = new THREE.Group();
    headGroup.add(this.group);
    this.kind = null;
    this.left = 0;
    this.clock = 0;
  }

  // `ownPhoto` is true when the friend's real expression photo is showing.
  play(kind, seconds, { spots, skin, ownPhoto, width = 0.6 }) {
    this.stop(true);
    this.kind = kind;
    this.left = seconds;
    this.clock = 0;
    this.spots = spots;
    this.live = {};
    const skinMat = vinyl(skin);
    const size = Math.max(spots.eyeSize, 0.16);
    const eyes = [spots.eyeR, spots.eyeL];

    const place = (obj, at, { tilt = 0, delay = 0, out = 0 } = {}) => {
      const holder = new THREE.Group();
      holder.position.copy(at);
      // Turn each part to face the way the head surface faces there.
      const dir = new THREE.Vector3(at.x * 0.9, at.y * 0.35, at.z).normalize();
      holder.quaternion.setFromUnitVectors(Z, dir);
      holder.position.addScaledVector(dir, 0.02 + out);
      obj.rotation.z += tilt;
      holder.add(obj);
      holder.scale.setScalar(0.001);
      this.group.add(holder);
      gsap.to(holder.scale, { x: 1, y: 1, z: 1, duration: 0.55, delay, ease: 'elastic.out(1.1, 0.45)' });
      return holder;
    };

    if (!ownPhoto && MOUTHS[kind]) place(makeMouth(kind, Math.max(spots.mouthSize * 0.76, 0.2)), spots.mouth, { out: 0.09 });

    if (kind === 'shocked') {
      if (ownPhoto) this.addBangs(place, spots);
      else {
        this.live.pop = eyes.map((at, i) => {
          const eye = new THREE.Group();
          const spring = mesh(coil, vinyl('#c9ced8', { metalness: 0.6, roughness: 0.25 }), 0, 0, 0, size * 0.5, size * 0.5, 0.01);
          const globe = new THREE.Group();
          globe.add(mesh(ball, white, 0, 0, 0, size * 0.92), mesh(ball, ink, 0, 0, size * 0.72, size * 0.36, size * 0.36, size * 0.25),
            mesh(ball, white, size * 0.12, size * 0.14, size * 0.94, size * 0.09));
          eye.add(spring, globe);
          place(eye, at, { delay: i * 0.05 });
          const state = { out: 0.02 };
          gsap.timeline().to(state, { out: 0.62, duration: 0.7, delay: 0.08 + i * 0.05, ease: 'elastic.out(1.3, 0.28)' })
            .to(state, { out: 0.1, duration: 0.3, ease: 'back.in(2)' }, seconds - 0.4);
          return { spring, globe, state, phase: i * 1.3 };
        });
      }
    }
    if (kind === 'laughing' || kind === 'crying') {
      if (!ownPhoto) eyes.forEach((at) => place(arcEye(size, skinMat, kind === 'laughing'), at));
      this.live.tears = kind === 'crying' ? 0.05 : 0.16;
    }
    if (kind === 'dizzy') {
      this.live.spin = eyes.map((at, i) => {
        const eye = new THREE.Group();
        const face = mesh(new THREE.CircleGeometry(size * 0.9, 40), spiral, 0, 0, size * 0.2);
        eye.add(mesh(new THREE.TorusGeometry(size * 0.9, size * 0.1, 10, 40), ink, 0, 0, size * 0.2), face);
        place(eye, at);
        return { face, way: i ? 1 : -1 };
      });
      this.addHalo();
    }
    if (kind === 'angry') {
      if (!ownPhoto) {
        [spots.browR, spots.browL].forEach((at, i) => {
          const brow = mesh(new THREE.CapsuleGeometry(size * 0.24, size * 1.15, 8, 16), ink);
          brow.rotation.z = Math.PI / 2 + (i ? 0.42 : -0.42);
          place(brow, at.clone().add(new THREE.Vector3(i ? -0.02 : 0.02, -0.045, 0.03)));
        });
      }
      const mark = new THREE.Group(); // the comic "anger" mark
      for (let q = 0; q < 4; q++) {
        const arc = mesh(new THREE.TorusGeometry(0.075, 0.022, 8, 14, Math.PI / 2), vinyl('#e6203a'), 0, 0, 0.02);
        const t = (q / 4) * Math.PI * 2 + Math.PI / 4;
        arc.position.set(Math.cos(t) * 0.115, Math.sin(t) * 0.115, 0.02);
        arc.rotation.z = t + Math.PI * 0.75;
        mark.add(arc);
      }
      this.live.mark = place(mark, spots.forehead.clone().add(new THREE.Vector3(0.26, 0.05, -0.06)), { delay: 0.12 });
      this.live.steam = true;
    }
    if (kind === 'hurt') {
      if (!ownPhoto) { place(crossEye(size, skinMat), eyes[0]); }
      const plaster = new THREE.Group();
      for (const turn of [0.75, -0.75]) {
        const strip = mesh(new THREE.CapsuleGeometry(0.055, 0.24, 6, 14), vinyl('#f3c08e', { roughness: 0.7, clearcoat: 0 }), 0, 0, 0, 1, 1, 0.35);
        strip.rotation.z = turn;
        plaster.add(strip);
      }
      plaster.add(mesh(new THREE.BoxGeometry(0.09, 0.09, 0.02), vinyl('#fff1dc', { roughness: 0.8, clearcoat: 0 }), 0, 0, 0.03));
      place(plaster, spots.cheekL.clone(), { delay: 0.1 });
      const wrap = new THREE.Group(); // a comedy bandage wound around the head
      const cloth = vinyl('#fffaf0', { roughness: 0.85, clearcoat: 0 });
      for (const [tilt, lift] of [[0.16, 0], [-0.05, 0.05]]) {
        const band = mesh(new THREE.TorusGeometry(1, 0.1, 10, 64), cloth, 0, lift, 0, width + 0.07, 0.68, 0.72);
        band.rotation.set(Math.PI / 2, tilt, 0);
        wrap.add(band);
      }
      for (const turn of [0.5, -0.4]) { // loose ends of the knot
        const end = mesh(new THREE.CapsuleGeometry(0.045, 0.2, 6, 12), cloth, width + 0.12, 0.02 - Math.abs(turn) * 0.1, 0.1, 1, 1, 0.5);
        end.rotation.z = turn + 0.5;
        wrap.add(end);
      }
      const holder = place(wrap, new THREE.Vector3(0, 0.4, 0));
      holder.quaternion.identity();
      holder.position.set(0, 0.4, 0);
      this.addHalo(3);
    }
  }

  addBangs(place, spots) {
    const red = vinyl('#ff3b4e');
    [-0.42, 0.42].forEach((x, i) => {
      const bang = new THREE.Group();
      bang.add(mesh(new THREE.CapsuleGeometry(0.055, 0.24, 6, 14), red, 0, 0.14, 0), mesh(ball, red, 0, -0.12, 0, 0.06));
      const holder = place(bang, new THREE.Vector3(x, 0.98, 0.1), { delay: i * 0.08 });
      holder.quaternion.identity();
      holder.rotation.z = -x * 0.7;
    });
    this.live.bangs = spots;
  }

  addHalo(count = 5) {
    const halo = new THREE.Group();
    halo.position.y = 1.04; // above tall hair
    halo.rotation.x = 0.16;
    for (let i = 0; i < count; i++) {
      const t = (i / count) * Math.PI * 2;
      halo.add(mesh(starShape, gold, Math.cos(t) * 0.78, 0, Math.sin(t) * 0.78, 0.13));
    }
    halo.scale.setScalar(0.001);
    this.group.add(halo);
    gsap.to(halo.scale, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'back.out(2)' });
    this.live.halo = halo;
  }

  stop(now = false) {
    const parts = this.group.children.slice();
    this.kind = null;
    this.live = {};
    const clear = (p) => {
      gsap.killTweensOf(p.scale);
      p.removeFromParent();
      p.traverse((o) => { if (o.isMesh && ![ball, coil, starShape].includes(o.geometry)) o.geometry.dispose(); });
    };
    if (now) parts.forEach(clear);
    else for (const p of parts) gsap.to(p.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.22, ease: 'back.in(2)', onComplete: () => clear(p) });
  }

  // Returns true at the moment the reaction ends.
  update(dt) {
    if (!this.kind) return false;
    this.clock += dt;
    this.left -= dt;
    const t = this.clock, live = this.live;
    for (const e of live.pop ?? []) {
      const sway = 0.09 * Math.exp(-t * 0.8);
      e.spring.scale.z = Math.max(0.01, e.state.out);
      e.globe.position.set(Math.sin(t * 17 + e.phase) * sway, Math.cos(t * 14 + e.phase) * sway, e.state.out);
      e.spring.rotation.set(-Math.cos(t * 14 + e.phase) * sway, Math.sin(t * 17 + e.phase) * sway, 0);
    }
    for (const e of live.spin ?? []) e.face.rotation.z += dt * 7 * e.way;
    if (live.halo) {
      live.halo.rotation.y += dt * 3.4;
      for (const s of live.halo.children) s.rotation.y += dt * 4;
    }
    if (live.mark) live.mark.scale.setScalar(Math.min(1, t * 6) * (1 + Math.sin(t * 16) * 0.12));
    if (live.tears && (live.nextTear = (live.nextTear ?? 0.15) - dt) < 0) {
      live.nextTear = live.tears;
      [this.spots.eyeR, this.spots.eyeL].forEach((eye, i) => this.spray('tear', eye, new THREE.Vector3(i ? 0.75 : -0.75, 0.75, 0.55), 2));
    }
    if (live.steam && (live.nextSteam = (live.nextSteam ?? 0.1) - dt) < 0) {
      live.nextSteam = 0.09;
      for (const s of [-1, 1]) this.spray('steam', new THREE.Vector3(s * 0.66, -0.02, 0), new THREE.Vector3(s, 0.35, 0), 2);
    }
    if (this.left > 0) return false;
    this.stop();
    return true;
  }

  spray(kind, at, dir, count) {
    const position = this.head.localToWorld(at.clone());
    const direction = dir.clone().transformDirection(this.head.matrixWorld);
    this.effects?.burst(kind, position, { count, direction });
  }
}
