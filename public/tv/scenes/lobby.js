// The lobby: a floating party stage where players drop in.
import * as THREE from 'three';
import gsap from 'gsap';
import { Character } from '../character/character.js';
import { mergeByMaterial, vinyl } from '../engine/stage.js';
import { makeText, popIn, wave } from '../engine/titles.js';
import { createWater } from '../engine/water.js';

const PAD = 5.7;

export function createLobby({ stage, physics, effects, sound }) {
  const { scene, camera } = stage;
  const { RAPIER: R } = physics;
  const world = new THREE.Group();
  scene.add(world);
  const water = createWater({ level: -1.5 });
  world.add(water.mesh);
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = world) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // ---------- The stage ----------
  add(new THREE.CylinderGeometry(PAD, PAD, 0.5, 72), [vinyl('#ff8a5c'), vinyl('#ffffff', { map: sunburst(), roughness: 0.5 }), vinyl('#ff8a5c')], 0, -0.25, 0);
  const ring = add(new THREE.TorusGeometry(PAD + 0.12, 0.52, 24, 120), vinyl('#ffffff', { map: stripes() }), 0, -0.5, 0);
  ring.rotation.x = Math.PI / 2;
  add(new THREE.CapsuleGeometry(0.42, 8.2, 12, 32).rotateZ(Math.PI / 2).scale(1, 1, 1.7), vinyl('#2f9bff'), 0, 0.33, -2.5);
  // Three sets of bulbs take turns, for a chasing-lights effect.
  const bulbs = [0, 1, 2].map(() => new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffb52e', emissiveIntensity: 1 }));
  const bulbRing = new THREE.Group();
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * Math.PI * 2;
    add(new THREE.SphereGeometry(0.12, 14, 10), bulbs[i % 3], Math.cos(t) * (PAD - 0.28), 0.06, Math.sin(t) * (PAD - 0.28), bulbRing);
  }
  world.add(mergeByMaterial(bulbRing, { shadows: false }));
  physics.solid(R.ColliderDesc.cylinder(0.5, PAD), { y: -0.5 });
  physics.solid(R.ColliderDesc.cuboid(4.5, 0.375, 0.7), { y: 0.375, z: -2.5 });
  // Unseen walls keep a flopping player on the stage.
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * Math.PI * 2;
    const wall = R.ColliderDesc.cuboid(0.8, 8, 0.2).setRotation({ x: 0, y: Math.sin(-t / 2 + Math.PI / 4), z: 0, w: Math.cos(-t / 2 + Math.PI / 4) });
    physics.solid(wall, { x: Math.cos(t) * PAD, y: 8, z: Math.sin(t) * PAD }, { friction: 0, bounce: 0.4 });
  }

  // ---------- Scenery ----------
  const clouds = Array.from({ length: 9 }, (_, i) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#cfe8ff', emissiveIntensity: 0.35, fog: false });
    for (let k = 0; k < 6; k++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mat);
      m.position.set((k - 2.5) * 1.15, Math.sin(k * 2.1 + i) * 0.35, Math.cos(k * 3 + i) * 0.5);
      m.scale.setScalar(1.1 + Math.sin(k * 1.3 + i) * 0.35 - Math.abs(k - 2.5) * 0.17);
      g.add(m);
    }
    mergeByMaterial(g, { shadows: false });
    g.position.set((i - 4) * 13 + Math.sin(i * 7) * 4, 9 + ((i * 37) % 11), -46 - ((i * 23) % 22));
    g.scale.setScalar(1.5 + (i % 3) * 0.5);
    world.add(g);
    return g;
  });
  const floats = [[-9.5, -5, 1.1, '#ff4d5e'], [9, -9, 1.5, '#ffc21f'], [-14, -17, 1.7, '#a45cff']].map(([x, z, r, color], i) => {
    const m = add(new THREE.SphereGeometry(r, 40, 28), vinyl('#ffffff', { map: beachBall(color) }), x, 0, z);
    return { m, r, i };
  });

  // ---------- Title ----------
  const title = new THREE.Group();
  const top = makeText('BOBBLE', { size: 1.25, color: '#ffd12e', edge: '#e8702a' });
  const low = makeText('BASH', { size: 1.25, color: '#ff4d5e', edge: '#9c1f4d' });
  const gap = 0.55, wide = top.userData.width + gap + low.userData.width;
  top.position.x = -wide / 2 + top.userData.width / 2;
  low.position.x = wide / 2 - low.userData.width / 2;
  title.add(top, low);
  title.position.set(0, 4.75, -2.6);
  title.scale.setScalar(0.9);
  title.rotation.x = -0.08;
  world.add(title);

  // ---------- Players ----------
  const players = new Map(); // id -> { character, info }
  function arrange() {
    const list = [...players.values()];
    const front = list.length <= 8 ? list.length : Math.ceil(list.length / 2);
    list.forEach((p, i) => {
      const back = i >= front, row = back ? list.length - front : front, n = back ? i - front : i;
      const space = Math.min(1.75, 8.7 / Math.max(1, row - 1));
      const x = (n - (row - 1) / 2) * space;
      const spot = { x, y: back ? 0.75 : 0, z: back ? -2.5 : 1.7 - Math.abs(x) * 0.1 };
      const s = p.character.spot;
      if (p.placed) {
        gsap.to(s, { ...spot, duration: 0.6, ease: 'power2.inOut' });
      } else { Object.assign(s, spot); p.placed = true; p.character.dropIn(8 + Math.random() * 2); }
      p.facing = -x * 0.045;
      if (!p.character.pose.spin) gsap.to(s, { yaw: p.facing, duration: 0.5 });
    });
  }

  return {
    players, world,
    show() {
      world.visible = true;
      stage.view.x = 215; // leaves room for the join card
      camera.position.set(0, 9, 30);
      const look = { y: 3.2 };
      camera.lookAt(0, look.y, 0);
      gsap.to(camera.position, { x: 0, y: 3.9, z: 15, duration: 2.2, ease: 'power3.out', onUpdate: () => camera.lookAt(0, look.y, 0) });
      gsap.to(look, { y: 2.45, duration: 2.2, ease: 'power3.out' });
      popIn(top, { delay: 0.5 }); popIn(low, { delay: 0.95 });
      gsap.delayedCall(0.6, () => sound.play('whoosh'));
    },
    addPlayer(info) {
      const character = new Character({ id: info.id, color: info.color, scene: world, physics, effects, sound });
      character.landed = (power) => {
        const at = character.torso.translation();
        effects.burst('puff', new THREE.Vector3(at.x, character.spot.y + 0.15, at.z + 0.2), { count: 12 });
        if (power > 8) effects.burst('stars', new THREE.Vector3(at.x, character.spot.y + 0.8, at.z + 0.4), { color: info.color });
        sound.play('thud', { power: Math.min(1, power / 12) });
        stage.shake(Math.min(0.32, power * 0.022));
      };
      players.set(info.id, { character, info, facing: 0 });
      sound.play('join');
      arrange();
      return character;
    },
    removePlayer(id) {
      const p = players.get(id);
      if (!p) return;
      gsap.killTweensOf(p.character.spot);
      const at = p.character.headTop;
      effects.burst('puff', new THREE.Vector3(at.x, at.y - 0.6, at.z), { count: 22, size: 0.9 });
      sound.play('pop', { pitch: 0.7 });
      p.character.dispose();
      players.delete(id);
      arrange();
    },
    // Trying the buttons: Spin twirls you, Dash crouches then jumps.
    button(id, button, down) {
      const p = players.get(id);
      if (!p) return;
      const { pose, spot } = p.character;
      if (button === 'spin') {
        gsap.to(pose, { spin: down ? 9 : 0, duration: down ? 0.35 : 0.2 });
        if (down) sound.play('whoosh');
        else {
          const turn = Math.PI * 2;
          gsap.to(spot, { yaw: Math.ceil((spot.yaw - p.facing) / turn) * turn + p.facing, duration: 0.7, delay: 0.2, ease: 'back.out(1.6)', onComplete: () => { spot.yaw = p.facing; } });
        }
      }
      if (button === 'dash') {
        if (down) { p.heldAt = performance.now(); gsap.to(pose, { crouch: 1, duration: 0.45, ease: 'power2.out' }); } else {
          const power = Math.min(1, (performance.now() - (p.heldAt ?? 0)) / 900);
          gsap.killTweensOf(pose, 'crouch');
          pose.crouch = 0;
          if (p.character.jump(0.35 + power * 0.65)) {
            gsap.fromTo(pose, { arms: 1.3 }, { arms: 0, duration: 0.9, ease: 'power2.in' });
            if (power > 0.55) p.character.react('shocked', 1.3);
          }
        }
      }
    },
    emote(id, kind) {
      const p = players.get(id);
      if (!p) return;
      const { character: c } = p;
      c.react(kind, 2.6);
      sound.play(kind);
      if (kind === 'hurt' || kind === 'dizzy') { c.flop(kind === 'hurt' ? 0.7 : 0.35); c.skull.setAngvel({ x: -5, y: 0, z: Math.random() * 6 - 3 }, true); }
      if (kind === 'laughing' || kind === 'angry') gsap.fromTo(c.pose, { dance: 2, arms: kind === 'angry' ? 1.2 : 0.5 }, { dance: 0, arms: 0, duration: 2.6, ease: 'power3.in' });
      if (kind === 'shocked') c.jump(0.1);
    },
    update(dt, time) {
      water.update(time);
      wave(top, time); wave(low, time + 1);
      title.position.y = 4.75 + Math.sin(time * 1.1) * 0.07;
      bulbs.forEach((m, i) => { m.emissiveIntensity = (Math.floor(time * 3) + i) % 3 === 0 ? 5 : 0.9; });
      clouds.forEach((g, i) => { g.position.x += dt * (0.25 + i * 0.03); if (g.position.x > 62) g.position.x = -62; });
      for (const f of floats) {
        f.m.position.y = water.heightAt(f.m.position.x, f.m.position.z, time) + f.r * 0.62;
        f.m.rotation.set(Math.sin(time * 0.6 + f.i) * 0.25, time * 0.1 + f.i, Math.cos(time * 0.5 + f.i) * 0.25);
      }
      for (const p of players.values()) p.character.update(dt);
    },
  };
}

// ---------- Painted patterns ----------
function paint(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const sunburst = () => paint(1024, 1024, (g) => {
  g.fillStyle = '#ffe7b0'; g.fillRect(0, 0, 1024, 1024);
  g.translate(512, 512);
  g.fillStyle = '#ffd27a';
  for (let i = 0; i < 16; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 730, (i / 16) * 6.2832, ((i + 0.5) / 16) * 6.2832); g.fill(); }
  g.lineWidth = 34; g.strokeStyle = '#ff8a5c'; g.beginPath(); g.arc(0, 0, 440, 0, 7); g.stroke();
});
const stripes = () => {
  const t = paint(1024, 32, (g) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#ff4d5e'; g.fillRect(i * 64, 0, 64, 32); } });
  t.wrapS = THREE.RepeatWrapping; t.repeat.x = 2;
  return t;
};
const beachBall = (color) => paint(768, 256, (g) => {
  const list = [color, '#ffffff', '#2f9bff', '#ffffff', '#ffc21f', '#ffffff'];
  list.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 128, 0, 129, 256); });
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 768, 14); g.fillRect(0, 242, 768, 14);
});
