// The long museum rooms: the gallery, the laser hall and the escape corridor.
// Thieves start at z = 0 and creep toward the camera, until z = length.
import * as THREE from 'three';
import { mesh, paint } from '../../engine/scenery.js';
import { mergeByMaterial, vinyl } from '../../engine/stage.js';
import { COLORS, makeBeam, makeDust, makeEmitter, makeGuard, makeLaser, makeMist, makePainting, makePool, shapes } from './props.js';

const HALF = 8.2, TALL = 9.5, BAY = 6;
const { ball, box } = shapes;

function floorTexture(a, b) {
  const t = paint(256, 256, (c) => {
    for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) { c.fillStyle = (x + y) % 2 ? a : b; c.fillRect(x * 128, y * 128, 128, 128); }
    c.strokeStyle = 'rgba(255,255,255,.05)'; c.lineWidth = 2;
    for (let i = 0; i < 12; i++) { c.beginPath(); c.moveTo((i * 61) % 256, 0); c.bezierCurveTo((i * 97) % 256, 90, (i * 31) % 256, 170, (i * 73) % 256, 256); c.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function stand(kind, mats) { // things on pedestals
  const g = new THREE.Group(), { stone, gold, teal, clay } = mats;
  mesh(new THREE.CylinderGeometry(0.62, 0.72, 0.16, 28), stone, g, [0, 0.08, 0]);
  mesh(new THREE.CylinderGeometry(0.48, 0.52, 1.15, 28), stone, g, [0, 0.7, 0]);
  mesh(new THREE.CylinderGeometry(0.64, 0.56, 0.14, 28), stone, g, [0, 1.33, 0]);
  if (kind === 0) mesh(new THREE.LatheGeometry([[0.05, 0], [0.34, 0.06], [0.52, 0.5], [0.4, 0.95], [0.17, 1.15], [0.27, 1.36]].map(([x, y]) => new THREE.Vector2(x, y)), 32), teal, g, [0, 1.4, 0]);
  if (kind === 1) { mesh(ball, stone, g, [0, 2.15, 0], [0.34, 0.42, 0.36]); mesh(ball, stone, g, [0, 1.62, 0], [0.55, 0.28, 0.32]); mesh(ball, stone, g, [0, 2.1, 0.34], [0.07, 0.1, 0.1]); mesh(new THREE.TorusGeometry(0.35, 0.06, 8, 26).rotateX(1.35), gold, g, [0, 2.32, 0]); }
  if (kind === 2) { mesh(new THREE.ConeGeometry(0.62, 1.0, 4), gold, g, [0, 1.9, 0], 1, [0, 0.78, 0]); mesh(ball, clay, g, [0, 1.95, 0.32], 0.1); }
  if (kind === 3) { for (let i = 0; i < 7; i++) mesh(ball, stone, g, [Math.sin(i * 0.5) * 0.3 - 0.3, 1.5 + i * 0.17, 0], 0.13 - i * 0.006); mesh(ball, stone, g, [0.12, 2.68, 0.1], [0.22, 0.2, 0.42]); mesh(ball, clay, g, [0.22, 2.74, 0.3], 0.05); }
  return g;
}

// style: 'gallery', 'hall' or 'escape'
export function createMuseum({ scene, length, style = 'gallery' }) {
  const group = new THREE.Group(), still = new THREE.Group();
  scene.add(group); group.add(still);
  const escape = style === 'escape', hall = style === 'hall', back = -9, front = length + 20, middle = (back + front) / 2, long = front - back;
  const wall = vinyl(escape ? '#2a2f55' : hall ? '#33306e' : COLORS.wall, { roughness: 0.7, clearcoat: 0.1 }), panel = vinyl(escape ? '#1b1f3d' : COLORS.panel, { roughness: 0.55 });
  const gold = vinyl(COLORS.gold, { metalness: 0.45, roughness: 0.28 }), stone = vinyl('#aab4dc', { roughness: 0.6 }), carpet = vinyl(COLORS.carpet, { roughness: 0.95, clearcoat: 0 });
  const mats = { stone, gold, teal: vinyl('#2fa7a0'), clay: vinyl('#e0563f') };

  // ---------- Room ----------
  const tiles = floorTexture(escape ? '#1b2145' : '#27306a', escape ? '#141833' : '#1a2150');
  tiles.repeat.set(6, long / 2.8);
  const floor = mesh(new THREE.PlaneGeometry(HALF * 2 + 2, long).rotateX(-Math.PI / 2), vinyl('#ffffff', { map: tiles, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.6 }), group, [0, 0, middle]);
  floor.castShadow = false;
  mesh(box, carpet, still, [0, 0.012, middle], [style === 'gallery' ? 11.6 : 11.2, 0.03, long]);
  for (const s of [-1, 1]) {
    mesh(box, gold, still, [s * 5.75, 0.02, middle], [0.12, 0.045, long]);
    mesh(box, wall, still, [s * (HALF + 0.25), TALL / 2, middle], [0.5, TALL, long]);
    mesh(box, panel, still, [s * (HALF - 0.05), 0.85, middle], [0.14, 1.7, long]);
    mesh(box, gold, still, [s * (HALF - 0.1), 1.74, middle], [0.2, 0.1, long]);
    mesh(box, gold, still, [s * (HALF - 0.1), TALL - 1.3, middle], [0.26, 0.16, long]);
  }
  mesh(box, wall, still, [0, TALL / 2, back - 0.25], [HALF * 2 + 1, TALL, 0.5]);

  // ---------- Bays: a pillar, then a painting, a window or something on a pedestal ----------
  const paintings = [], windows = [];
  const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fbcff').multiplyScalar(escape ? 0.35 : 1.15), fog: false });
  const bays = Math.ceil(long / BAY);
  for (let i = 0; i < bays; i++) {
    const z = back + 2.2 + i * BAY;
    for (const s of [-1, 1]) {
      mesh(new THREE.CylinderGeometry(0.42, 0.46, TALL - 1.6, 20), panel, still, [s * (HALF - 0.42), TALL / 2, z]);
      mesh(new THREE.CylinderGeometry(0.62, 0.5, 0.4, 20), gold, still, [s * (HALF - 0.42), TALL - 1.6, z]);
      mesh(new THREE.CylinderGeometry(0.52, 0.64, 0.4, 20), gold, still, [s * (HALF - 0.42), 0.2, z]);
      const mid = z + BAY / 2, turn = s < 0 ? Math.PI / 2 : -Math.PI / 2;
      if (s < 0 && i % 2 && !escape) { // a tall moonlit window
        const w = new THREE.Group();
        mesh(new THREE.PlaneGeometry(1.9, 4.6), glass, w, [0, 0, 0.02]).castShadow = false;
        for (const x of [-0.98, 0, 0.98]) mesh(box, panel, w, [x, 0, 0.06], [0.1, 4.7, 0.1]);
        for (const y of [-2.3, -0.8, 0.8, 2.3]) mesh(box, panel, w, [0, y, 0.06], [2, 0.1, 0.1]);
        w.position.set(-HALF + 0.02, 5, mid); w.rotation.y = turn;
        still.add(w); windows.push(mid);
      } else {
        const p = makePainting(i * 2 + (s > 0 ? 1 : 0));
        p.group.position.set(s * (HALF - 0.04), escape ? 3.9 : 4.3, mid); p.group.rotation.y = turn;
        if (escape) p.group.rotation.z = Math.sin(i * 5 + s) * 0.14; // knocked crooked on the way out
        group.add(p.group); paintings.push(p);
      }
      if (!escape || i % 2) { const st = stand((i * 2 + (s > 0 ? 1 : 0)) % 4, mats); st.position.set(s * 6.75, 0, mid + (s < 0 ? 0.8 : -0.8)); st.rotation.y = -s * 0.5; still.add(st); }
    }
  }

  // ---------- Finish line ----------
  const doneMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#45ff9a').multiplyScalar(1.6), fog: false });
  mesh(box, doneMat, still, [0, 0.05, length + 0.75], [11.2, 0.04, 0.12]).castShadow = false;
  mergeByMaterial(still);

  // ---------- Light in the air ----------
  const shafts = windows.map((z) => {
    const b = makeBeam(group, { color: '#7fa2ff', length: 13, spread: 0.08, strength: 0.34, tip: 1.1 });
    b.mesh.position.set(-HALF + 0.1, 6.2, z); b.mesh.lookAt(4, -2.5, z + 1.5);
    return b;
  });
  const mist = makeMist(group, { count: 4, gap: 5.5, z: 3, strength: escape ? 0.2 : 0.14, color: escape ? '#7a3050' : '#4a63c8' });
  const dust = makeDust(group, { to: length + 8, color: escape ? '#ff9aa8' : '#b9c8ff' });
  const pools = [];
  if (!escape) { // moonlight lying across the floor, and a warm pool under every exhibit
    for (const z of windows) { const pool = makePool(group, -3.4, z + 1.2, 11, 4.2, '#5f86ff', 0.5); pool.rotation.y = -0.22; pools.push(pool); }
    for (let i = 0; i < bays; i++) for (const s of [-1, 1]) makePool(group, s * 6.5, back + 5.2 + i * BAY, 3.6, 3.6, '#ffcf8a', 0.42);
    for (let i = 1; i < bays; i += 2) for (const s of [-1, 1]) { const b = makeBeam(group, { color: '#ffd9a0', length: 6.5, spread: 0.2, strength: 0.2, tip: 0.18 }); b.mesh.position.set(s * 6.75, 7.4, back + 5.2 + i * BAY + (s < 0 ? -0.8 : 0.8)); b.mesh.lookAt(s * 6.75, 0, b.mesh.position.z + 0.01); }
  }

  // ---------- Lasers ----------
  // "Low" beams cross the path at head height, and thieves limbo under them. The rest are for show.
  const low = [], high = [];
  if (!escape) {
    const gates = style === 'gallery' ? [4.5, 10] : [4, 8.5, 13, 17.5].filter((z) => z < length - 1);
    const ends = () => [-1, 1].map((s) => { const e = makeEmitter(group); e.rotation.y = s < 0 ? 0 : Math.PI; return e; });
    for (const z of gates) low.push({ z, laser: makeLaser(group), phase: z * 1.7, ends: ends() });
    for (let i = 0; i < (hall ? 9 : 5); i++) high.push({ laser: makeLaser(group, i % 3 === 2 ? '#ff3d8b' : COLORS.red, 0.018), z: -5 + i * ((length + 12) / (hall ? 9 : 5)), phase: i * 1.9, ends: ends() });
  }

  // ---------- The guard on his balcony ----------
  let guard = null, cone = null, spot = null;
  const aim = new THREE.Vector3(6, 4, 0), want = new THREE.Vector3(), from = new THREE.Vector3();
  if (hall) {
    const ledge = new THREE.Group();
    mesh(box, panel, ledge, [HALF - 0.75, 3.95, middle], [1.7, 0.3, long]);
    mesh(box, gold, ledge, [HALF - 1.6, 4.0, middle], [0.1, 0.42, long]);
    mesh(box, gold, ledge, [HALF - 1.55, 5.0, middle], [0.1, 0.09, long]);
    for (let z = back + 1; z < front; z += 1.1) mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 8), gold, ledge, [HALF - 1.55, 4.55, z]);
    group.add(mergeByMaterial(ledge));
    guard = makeGuard();
    guard.group.position.set(HALF - 0.85, 4.1, -3); guard.group.scale.setScalar(0.95);
    group.add(guard.group);
    cone = makeBeam(group, { color: '#fff0c4', length: 19, spread: 0.13, strength: 0.75 });
  }

  // ---------- The escape: spinning red beacons, and two doors behind you ----------
  const beacons = [];
  let doorLeft = null, doorRight = null;
  if (escape) {
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? 1 : -1, z = 1 + i * ((length + 4) / 4);
      const lamp = mesh(ball, new THREE.MeshBasicMaterial({ color: new THREE.Color(COLORS.red).multiplyScalar(3), fog: false }), group, [s * (HALF - 0.35), 6.9, z], 0.24);
      lamp.castShadow = false;
      const b = makeBeam(group, { color: '#ff2a3f', length: 11, spread: 0.24, strength: 0.42 });
      b.mesh.position.copy(lamp.position);
      beacons.push({ b, s, phase: i * 1.7 });
    }
    const frame = (x, open) => {
      const d = new THREE.Group();
      for (const s of [-1, 1]) mesh(box, gold, d, [s * 1.45, 2.1, 0.1], [0.28, 4.4, 0.3]);
      mesh(box, gold, d, [0, 4.3, 0.1], [3.2, 0.3, 0.3]);
      const inside = mesh(new THREE.PlaneGeometry(2.7, 4.2), new THREE.MeshBasicMaterial({ color: open ? new THREE.Color('#7dffb8').multiplyScalar(1.4) : new THREE.Color('#0a0c1c'), fog: false }), d, [0, 2.1, 0.02]);
      inside.castShadow = false;
      const leaf = new THREE.Group();
      mesh(box, vinyl('#7a4326', { roughness: 0.5 }), leaf, [1.32, 2.08, 0], [2.64, 4.1, 0.14]);
      for (const y of [1.1, 3.0]) mesh(box, vinyl('#5e3119'), leaf, [1.32, y, 0.08], [1.9, 1.35, 0.06]);
      mesh(ball, gold, leaf, [2.35, 2.05, 0.15], 0.12);
      leaf.position.set(-1.32, 0, 0.16); leaf.rotation.y = open ? -1.9 : 0;
      d.add(leaf); d.position.set(x, 0, back + 0.02); group.add(d);
      return { group: d, leaf };
    };
    doorLeft = frame(-3.4, true); doorRight = frame(3.4, false);
  }

  let powered = 1; // lasers fade while the alarm rings
  return {
    group, length, low, guard, paintings,
    show(on) { group.visible = on; },
    // The hall's one real spotlight belongs to the game, so every room is lit by the same number of lights.
    useSpot(light) { spot = light; },
    // state: { focus: z of the crew, light, warned, danger: 0 to 1, lasers: 0 to 1 }
    update(dt, time, { focus = 0, light = 'green', warned = false, lasers = 1, players = [] } = {}) {
      mist.update(time); dust.update(time);
      powered += (lasers - powered) * Math.min(1, dt * 4);
      const run = (l, y1, z1, y2, z2) => { l.laser.aim(-HALF, y1, z1, HALF, y2, z2); l.ends[0].position.set(-HALF + 0.17, y1, z1); l.ends[1].position.set(HALF - 0.17, y2, z2); };
      for (const l of low) { l.y = 2.02 + Math.sin(time * 0.5 + l.phase) * 0.05; const tip = Math.sin(time * 0.31 + l.phase) * 0.1; run(l, l.y + tip, l.z, l.y - tip, l.z); const close = players.some((p) => Math.abs(p.z - l.z) < 2.4); l.glow = (l.glow ?? 0.3) + ((close ? 1 : 0.3) - (l.glow ?? 0.3)) * Math.min(1, dt * 4); l.laser.bright(powered * l.glow); }
      high.forEach((h, i) => {
        const t = time * 0.35 + h.phase, y = 5.4 + Math.sin(t) * 1.7, y2 = 5.4 - Math.sin(t * 0.8 + 1) * 1.9;
        if (i % 2) run(h, y, h.z + Math.sin(t * 0.7) * 2, y2, h.z - Math.sin(t * 0.7) * 2); else run(h, 8.6, h.z + Math.cos(t) * 2, 3.1 + Math.sin(t) * 0.9, h.z);
        h.laser.bright(powered * 0.75);
      });
      const tape = lasers < 1; // the security camera brightens everything, so strong lights would white out the faces
      for (const p of pools) p.visible = !tape;
      for (const s of shafts) s.power = (0.3 + Math.sin(time * 0.4 + s.mesh.position.z) * 0.05) * (tape ? 0.2 : 1);
      if (guard) {
        const red = light === 'red', g = guard.group;
        g.position.z += (focus - 4.2 - g.position.z) * Math.min(1, dt * 0.9);
        const near = players.length ? players[Math.floor(time * 0.9) % players.length] : null;
        if (red && near) want.set(near.x * 0.9 + Math.sin(time * 1.3) * 2.2, 1.3, near.z); // sweeps right over the crew
        else if (red || warned) want.set(Math.sin(time * 1.4) * 4, 1, focus);
        else want.set(-HALF + Math.sin(time * 0.6) * 1.2, 5.6 + Math.sin(time * 0.9) * 0.8, focus - 9 + Math.sin(time * 0.45) * 3); // admiring the paintings
        aim.lerp(want, 1 - Math.exp(-dt * (red || warned ? 3.4 : 1.6)));
        g.rotation.y = Math.atan2(aim.x - g.position.x, aim.z - g.position.z);
        g.position.y = 4.1 + Math.abs(Math.sin(time * 3.2)) * 0.05;
        from.set(0.6, 1.3, 0).applyQuaternion(g.quaternion).multiplyScalar(0.95).add(g.position);
        guard.arm.rotation.x = Math.atan2(from.y - aim.y, Math.hypot(aim.x - from.x, aim.z - from.z));
        guard.head.rotation.x = guard.arm.rotation.x * 0.6;
        guard.head.rotation.y = red ? Math.sin(time * 5) * 0.12 : Math.sin(time * 0.8) * 0.3;
        cone.mesh.position.copy(from); cone.mesh.lookAt(aim);
        cone.color(red ? '#ff8a7a' : '#fff0c4'); cone.power = (red ? 0.95 : warned ? 0.85 : 0.6) * (tape ? 0.1 : 1);
        if (spot) { spot.position.copy(from); spot.target.position.copy(aim); spot.color.set(red ? '#ffb0a0' : '#fff0c4'); spot.intensity = (red ? 420 : 300) * (tape ? 0.12 : 1); spot.angle = 0.17; }
      }
      for (const b of beacons) { const t = time * 2.1 + b.phase; b.b.mesh.lookAt(b.b.mesh.position.x + Math.cos(t) * 5, b.b.mesh.position.y - 2.2, b.b.mesh.position.z + Math.sin(t) * 5); }
      if (doorRight) doorRight.leaf.rotation.y = -0.07 * Math.max(0, Math.sin(time * 2.6)) ** 14; // someone is trying to get in
    },
    hang(pictures) { paintings.forEach((p, i) => { if (i % 2 === 0 && pictures.length) p.show(pictures[(i / 2) % pictures.length]); }); },
  };
}
