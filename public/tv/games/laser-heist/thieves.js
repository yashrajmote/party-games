// The crew on the TV: where each bobblehead stands, and how it sneaks, freezes, limbos, lifts and celebrates.
import * as THREE from 'three';
import { createWardrobe } from './costume.js';

const near = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const PLAIN = { crouch: 0, arms: 0, spin: 0, dance: 0, look: 0, nod: 0, lean: 0, roll: 0, tiptoe: 0, sneak: 0, lone: 0 };

export function createThieves({ players, physics }) {
  const { RAPIER: R, world } = physics;
  const floor = physics.solid(R.ColliderDesc.cuboid(40, 0.5, 70), { y: -0.5 }); // something to land on
  const crew = new Map(); // id -> { c, sack, goal, ... }
  const wardrobe = createWardrobe();

  function reset(c) {
    Object.assign(c.pose, PLAIN); Object.assign(c.carry, { x: 0, y: 0, z: 0 });
    c.root.visible = true; c.walk = 0;
  }

  // Someone who isn't on screen waits far behind the scenery, so nobody trips over them.
  const parked = new Set();
  function park(id) {
    const { character: c } = players.get(id);
    parked.add(id);
    c.root.visible = false; players.get(id).hideTag = true;
    Object.assign(c.spot, { x: 24 + (parked.size % 8) * 1.8, y: 0, z: -60, yaw: 0 }); c.moveTo(0, 0);
  }

  const api = {
    crew,
    // Hides everyone who isn't in this scene, including people in the lobby who aren't playing.
    hideOthers() {
      for (const [id, p] of players) if (!crew.get(id)?.shown && (!parked.has(id) || p.character.root.visible)) park(id);
      for (const id of parked) if (!players.has(id)) parked.delete(id);
    },
    // The players who are in the game, in joining order. That is also their lane, left to right.
    sync(ids) {
      for (const id of [...crew.keys()]) if (!ids.includes(id) || !players.has(id)) api.remove(id);
      for (const id of ids) {
        const p = players.get(id);
        if (!p || crew.has(id)) continue;
        reset(p.character);
        crew.set(id, { id, c: p.character, outfit: wardrobe.dress(p.character), x: 0, y: 0, z: 0, yaw: 0, speed: 0, limbo: 0, seed: crew.size * 1.7, turn: crew.size, mood: null, unmasked: false, shown: false });
        park(id);
      }
    },
    remove(id) {
      const t = crew.get(id);
      if (!t) return;
      t.outfit.remove();
      crew.delete(id);
    },
    // Put someone somewhere at once, optionally dropping in from above.
    place(id, spot, { drop = 0 } = {}) {
      const t = crew.get(id);
      if (!t) return;
      Object.assign(t, { yaw: 0, y: 0, ...spot }); t.speed = 0; t.limbo = 0; t.mood = null; t.unmasked = false; t.shown = true; parked.delete(id);
      reset(t.c);
      Object.assign(t.c.spot, { x: t.x, y: t.y, z: t.z, yaw: t.yaw });
      if (drop) t.c.dropIn(drop); else t.c.moveTo(0, 0);
      players.get(id).hideTag = false;
    },
    hide(id) { const t = crew.get(id); if (t) { t.shown = false; park(id); } },
    // want: { x, y, z, yaw, mood, masked, beams }. Called every frame for everyone on screen.
    move(id, want, dt, time) {
      const t = crew.get(id);
      if (!t?.shown) return;
      const { c } = t, { pose, spot } = c, before = t.z;
      t.x = near(t.x, want.x ?? t.x, 5, dt); t.z = near(t.z, want.z ?? t.z, 7, dt); t.y = near(t.y, want.y ?? t.y, 7, dt);
      t.yaw = near(t.yaw, want.yaw ?? 0, 6, dt);
      const v = dt > 0 ? (t.z - before) / dt : 0;
      t.speed = near(t.speed, Math.abs(v), 8, dt);
      Object.assign(spot, { x: t.x, y: t.y, z: t.z, yaw: t.yaw });
      c.carry.z = near(c.carry.z, v, 10, dt);

      const { mood = 'sneak' } = want, stepping = Math.min(1, t.speed / 0.3);
      if (mood === 'freeze' && t.mood !== 'freeze') { // caught mid-step, a different silly statue every time
        t.turn++;
        t.statue = { pose: t.turn % 4, tiptoe: pose.tiptoe, look: pose.look };
        c.squash.v -= 3.5;
      }
      t.mood = mood;
      if (mood !== 'freeze') c.walk = (c.walk ?? 0) + (2.2 + t.speed * 5) * stepping * dt;
      // Limbo under any beam that is close.
      const beam = Math.max(0, ...(want.beams ?? []).map((z) => 1 - Math.abs(z - t.z) / 1.35));
      t.limbo = near(t.limbo, Math.min(1, beam * 1.8), 7, dt);
      const goal = { ...PLAIN }, peek = Math.sin(time * 1.1 + t.seed * 2.3);
      if (mood === 'sneak') { // high knees, paws out, and a nervous look around
        const step = Math.abs(Math.sin(c.walk));
        Object.assign(goal, { crouch: 0.42 + stepping * (0.12 + step * 0.26), sneak: 0.55 + stepping * 0.45, arms: 0.18, tiptoe: stepping * 1.25, lean: 0.06 + 0.13 * stepping, roll: Math.sin(c.walk) * 0.09 * stepping, look: stepping > 0.4 ? Math.sin(time * 0.8 + t.seed) * 0.22 : Math.sign(peek) * Math.min(1, Math.abs(peek) * 1.8) * 0.65 });
      }
      if (mood === 'freeze') {
        const s = t.statue;
        Object.assign(goal, [{ crouch: 0.3, arms: 1.1 }, { lone: 1, arms: 0.75, roll: 0.14 }, { sneak: 1, crouch: 0.6, lean: 0.2 }, { crouch: 0.85, arms: 0.7, nod: 0.14 }][s.pose], { tiptoe: s.tiptoe, look: s.look });
      }
      if (mood === 'safe') Object.assign(goal, { arms: 1.05 + Math.sin(time * 8 + t.seed) * 0.12, dance: 0.9 });
      if (mood === 'stand') Object.assign(goal, { look: Math.sin(time * 0.6 + t.seed) * 0.4 });
      if (mood === 'lift') Object.assign(goal, { arms: 0.35 + (want.lift ?? 0) * 0.85, nod: -0.12 - (want.lift ?? 0) * 0.32, crouch: 0.3 - (want.lift ?? 0) * 0.3 });
      if (mood === 'party') Object.assign(goal, { arms: 1.15 + Math.sin(time * 9 + t.seed) * 0.2, dance: 1.7 });
      goal.lean -= t.limbo * 0.95; goal.crouch = Math.max(goal.crouch, t.limbo); goal.nod -= t.limbo * 0.15;
      for (const [k, v2] of Object.entries(goal)) pose[k] = near(pose[k] ?? 0, v2, mood === 'freeze' ? 18 : 9, dt);
      // Masks come off when someone is caught, and when the job is done.
      if (t.outfit.mask) t.outfit.mask.visible = want.masked !== false && !t.unmasked && c.head.showing === 'normal';
    },
    startle(id) {
      const t = crew.get(id);
      if (!t) return;
      t.unmasked = true;
      if (t.outfit.mask) t.outfit.mask.visible = false;
      t.c.jump(0.3); t.c.knock((Math.random() - 0.5) * 1.4, 1, 9); t.c.react('shocked', 5);
    },
    remask() { for (const t of crew.values()) t.unmasked = false; },
    // Remembering and replaying where every part of everyone was, for the security footage.
    snapshot() {
      return [...crew.values()].filter((t) => t.shown).map((t) => [t.id, t.c.bodies.map((body) => { const p = body.translation(), r = body.rotation(); return [p.x, p.y, p.z, r.x, r.y, r.z, r.w]; })]);
    },
    restore(frame) {
      for (const [id, parts] of frame) {
        const t = crew.get(id);
        if (!t) continue;
        t.c.bodies.forEach((body, i) => {
          const [x, y, z, rx, ry, rz, rw] = parts[i];
          body.setTranslation({ x, y, z }, true); body.setRotation({ x: rx, y: ry, z: rz, w: rw }, true);
          body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        });
      }
    },
    dispose() {
      for (const id of [...crew.keys()]) { const { c } = crew.get(id); reset(c); api.remove(id); }
      for (const p of players.values()) { p.hideTag = false; p.character.root.visible = true; }
      world.removeCollider(floor, false);
      wardrobe.dispose();
    },
  };
  return api;
}

// Lanes across the room, for one to eight thieves. Bigger crews stand in two staggered rows.
export function lane(i, n) {
  const gap = Math.min(1.95, 9.4 / Math.max(1, n - 1));
  return { x: (i - (n - 1) / 2) * gap, back: n > 3 && i % 2 ? 1.35 : 0 };
}
