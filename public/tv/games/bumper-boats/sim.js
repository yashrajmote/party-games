// How the boats move: spinning, charging, dashing, bumping and going over the edge.
// There is no drawing in here, so whole matches can be played very fast in tests.
import { HITS } from '../../engine/hits.js';

// Change these numbers to change how the game feels.
export const FEEL = {
  boatRadius: 0.95,
  spinSpeed: 3.3, // how fast Spin turns you
  spinWhileCharging: 0.75, // aiming is a bit slower while you charge
  chargeTime: 1.0, // seconds to a full charge
  dashMin: 4.2, dashMax: 12, // launch speed, for a quick tap and for a full charge
  dashRest: 0.3, // seconds before you can charge again
  drag: 1.4, // how quickly the water slows you
  chargeDrag: 2.6, // charging also acts as a brake
  bounce: 0.75,
  bumpPush: 0.3, // extra shove for whoever gets hit, on top of the real bounce
  recoil: 0.12, // extra shove for whoever did the hitting
  shrinkAt: [16, 30, 44], // seconds until the pool deflates a step
  shrinkTo: [0.8, 0.62, 0.46], // size of the pool after each step
  shrinkTime: 1.5, warning: 3,
  currentAt: 58, // after this, the water pulls everyone to the edge
  seenDelay: 0.12, // seconds between something happening and you seeing it on the TV
};
export const SEA = -3.6; // height of the sea below the pool

export const poolSize = (players) => 5.9 + 0.27 * players;

export class Sim {
  constructor({ RAPIER, world, radius, height = () => 0, seaHeight = () => SEA, random = Math.random, on = {} }) {
    Object.assign(this, { R: RAPIER, world, fullRadius: radius, radius, height, seaHeight, random, on });
    this.boats = new Map();
    this.time = 0;
    this.running = false; // true once the countdown says GO
    this.shrinks = 0;
    this.finished = false;
    this.seenDelay = FEEL.seenDelay;
  }

  // Boats start in a circle, facing sideways, so nobody can win with an instant dash.
  addBoat(id, index, count) {
    const { R, world } = this;
    const angle = (index / count) * Math.PI * 2 + Math.PI / 2;
    const r = this.fullRadius * (count > 9 && index % 2 ? 0.4 : 0.68);
    const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
    const yaw = Math.atan2(-x, -z) + Math.PI * 0.3;
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, 0, z)
      .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setGravityScale(0).setLinearDamping(0).setAngularDamping(0).setCcdEnabled(true).enabledRotations(false, true, false));
    const collider = world.createCollider(R.ColliderDesc.cylinder(0.6, FEEL.boatRadius).setMass(5)
      .setFriction(0.15).setRestitution(FEEL.bounce).setCollisionGroups(HITS.boat), body);
    const boat = {
      id, body, collider, yaw, state: 'float', spin: false, charging: false, charge: 0, rest: 0,
      seen: [], turn: 0, dashing: 0, hitBy: null, hitAt: -99, bumpedAt: new Map(),
    };
    this.boats.set(id, boat);
    return boat;
  }

  removeBoat(id) {
    const boat = this.boats.get(id);
    if (!boat) return;
    this.world.removeRigidBody(boat.body);
    this.boats.delete(id);
  }

  dispose() { for (const id of [...this.boats.keys()]) this.removeBoat(id); }

  floating() { return [...this.boats.values()].filter((b) => b.state === 'float'); }

  button(id, button, down) {
    const b = this.boats.get(id);
    if (!b || b.state !== 'float') return;
    if (button === 'spin') b.spin = down;
    if (button === 'dash') {
      if (down) b.charging = true;
      else { if (this.running && b.charge > 0) this.launch(b); b.charging = false; b.charge = 0; }
    }
  }

  // Launch the way the player SAW the boat pointing, not where it has turned to since.
  launch(b) {
    const wanted = this.time - this.seenDelay;
    const seen = b.seen.find((s) => s.time >= wanted);
    if (b.spin && seen) this.aim(b, seen.yaw);
    const power = b.charge, speed = FEEL.dashMin + (FEEL.dashMax - FEEL.dashMin) * power;
    const v = b.body.linvel(), dx = Math.sin(b.yaw), dz = Math.cos(b.yaw);
    // Most of the old drift is dropped, so a dash goes where you point it.
    b.body.setLinvel({ x: v.x * 0.25 + dx * speed, y: v.y, z: v.z * 0.25 + dz * speed }, true);
    b.dashing = 0.7;
    b.rest = FEEL.dashRest;
    this.on.launch?.(b, power);
  }

  aim(b, yaw) {
    b.yaw = yaw;
    b.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true);
  }

  // How big the pool will be after the next shrink, and how soon.
  get nextShrink() {
    if (this.shrinks >= FEEL.shrinkAt.length) return null;
    return { in: FEEL.shrinkAt[this.shrinks] - this.time, radius: this.fullRadius * FEEL.shrinkTo[this.shrinks] };
  }

  step(dt) {
    if (this.running && !this.finished) {
      this.time += dt;
      const next = this.nextShrink;
      if (next && next.in <= FEEL.warning && this.warned !== this.shrinks) { this.warned = this.shrinks; this.on.warn?.(next); }
      if (next && next.in <= 0) {
        this.from = this.radius; this.to = next.radius; this.shrinking = 0; this.shrinks++;
        this.on.shrink?.(next.radius);
      }
    }
    if (this.shrinking !== undefined) {
      this.shrinking = Math.min(1, this.shrinking + dt / FEEL.shrinkTime);
      const s = this.shrinking * this.shrinking * (3 - 2 * this.shrinking);
      this.radius = this.from + (this.to - this.from) * s;
      if (this.shrinking === 1) this.shrinking = undefined;
    }
    for (const b of this.boats.values()) if (b.state === 'float') this.sail(b, dt); else this.tumble(b, dt);
    this.bumps();
  }

  sail(b, dt) {
    const p = b.body.translation(), v = b.body.linvel(), out = Math.hypot(p.x, p.z);
    b.rest = Math.max(0, b.rest - dt);
    b.dashing = Math.max(0, b.dashing - dt);
    if (this.running && b.charging && b.rest === 0) b.charge = Math.min(1, b.charge + dt / FEEL.chargeTime);

    // Turning. After a bump the boat keeps twirling for a moment.
    const steer = this.running && b.spin ? FEEL.spinSpeed * (b.charge > 0 ? FEEL.spinWhileCharging : 1) : 0;
    b.turn += (steer - b.turn) * Math.min(1, dt * (b.spin ? 12 : 6));
    if (this.finished) b.turn = Math.atan2(Math.sin(-b.yaw), Math.cos(b.yaw)) * 5; // the winner turns to face you
    b.yaw += b.turn * dt;
    b.seen.push({ time: this.time, yaw: b.yaw });
    while (b.seen.length > 60) b.seen.shift();

    const drag = Math.exp(-dt * (FEEL.drag + (b.charge > 0 ? FEEL.chargeDrag : 0)));
    let x = v.x * drag, z = v.z * drag;
    if (this.finished) { // the winner is safe
      const calm = Math.exp(-dt * 3);
      x *= calm; z *= calm;
      if (out > this.radius - 1.2) { x -= (p.x / out) * dt * 30; z -= (p.z / out) * dt * 30; }
    } else if (this.time > FEEL.currentAt && out > 0.01) {
      const pull = Math.min(9, (this.time - FEEL.currentAt) * 0.45);
      x += (p.x / out) * pull * dt; z += (p.z / out) * pull * dt;
    } else if (this.time > FEEL.currentAt) x += dt;
    const lift = (this.height(p.x, p.z) - p.y) * 90 - v.y * 9;
    b.body.setLinvel({ x, y: v.y + lift * dt, z }, true);
    b.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.aim(b, b.yaw);

    if (!this.finished && out > this.radius + 0.1) this.goOver(b, p, out);
  }

  goOver(b, p, out) {
    b.state = 'fall';
    const x = p.x / out, z = p.z / out, v = b.body.linvel();
    const speed = Math.max(3.2, v.x * x + v.z * z), side = (v.x * -z + v.z * x) * 0.6;
    b.body.setEnabledRotations(true, true, true, true);
    b.body.setGravityScale(1, true);
    b.body.setLinvel({ x: x * speed - z * side, y: 2.2, z: z * speed + x * side }, true);
    b.body.setAngvel({ x: z * 5, y: b.turn, z: -x * 5 }, true); // tip over outwards
    b.collider.setCollisionGroups(HITS.none);
    b.spin = b.charging = false; b.charge = 0;
    const by = b.hitBy && this.time - b.hitAt < 4 && this.boats.has(b.hitBy) ? b.hitBy : null;
    this.on.out?.(b, by, { x, z });
  }

  // Over the edge: fall, hit the sea, then float there upside down.
  tumble(b, dt) {
    const p = b.body.translation(), v = b.body.linvel(), sea = this.seaHeight(p.x, p.z);
    if (b.state === 'fall') {
      if (p.y > sea) return;
      b.state = 'sunk';
      b.body.setGravityScale(0, true);
      this.on.splash?.(b, p, Math.abs(v.y));
    }
    const slow = Math.exp(-dt * 2.4), w = b.body.angvel();
    b.body.setLinvel({ x: v.x * slow, y: v.y + ((sea - 0.05 - p.y) * 40 - v.y * 5) * dt, z: v.z * slow }, true);
    b.body.setAngvel({ x: w.x * slow, y: w.y * slow, z: w.z * slow }, true);
  }

  // Rapier does the real bounce. This adds the big cartoon shove, and remembers who did it.
  bumps() {
    const list = this.floating(), touch = FEEL.boatRadius * 2 + 0.03;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], p = a.body.translation(), q = b.body.translation();
        const dx = q.x - p.x, dz = q.z - p.z, gap = Math.hypot(dx, dz);
        if (gap > touch || gap < 1e-4) continue;
        const nx = dx / gap, nz = dz / gap, va = a.body.linvel(), vb = b.body.linvel();
        const fromA = va.x * nx + va.z * nz, fromB = -(vb.x * nx + vb.z * nz), closing = fromA + fromB;
        if (closing < 0.8) continue;
        const now = this.time;
        if (now - (a.bumpedAt.get(b.id) ?? -9) < 0.18) continue;
        a.bumpedAt.set(b.id, now); b.bumpedAt.set(a.id, now);
        // Whoever brings more speed is the bumper, the other one gets the big shove.
        const share = Math.min(1, Math.max(0, fromA / closing)); // 1 = a did it all
        const push = (did) => closing * (FEEL.recoil + (FEEL.bumpPush - FEEL.recoil) * did);
        const ka = push(1 - share), kb = push(share);
        a.body.setLinvel({ x: va.x - nx * ka, y: va.y + closing * 0.1, z: va.z - nz * ka }, true);
        b.body.setLinvel({ x: vb.x + nx * kb, y: vb.y + closing * 0.1, z: vb.z + nz * kb }, true);
        const twist = (this.random() < 0.5 ? -1 : 1) * Math.min(6, closing * 0.55);
        if (!a.spin) a.turn -= twist * (1 - share);
        if (!b.spin) b.turn += twist * share;
        if (share > 0.3) { b.hitBy = a.id; b.hitAt = now; }
        if (share < 0.7) { a.hitBy = b.id; a.hitAt = now; }
        this.on.bump?.(share >= 0.5 ? a : b, share >= 0.5 ? b : a, closing, { x: (p.x + q.x) / 2, y: 0.4, z: (p.z + q.z) / 2 });
      }
    }
  }

  finish() { this.finished = true; for (const b of this.boats.values()) { b.spin = b.charging = false; b.charge = 0; } }
}
