// A whole bobblehead: heavy head on a spring, skinny body and noodle limbs.
// Every part is a real physics body. "Strings", like on a puppet, hold it up.
// Cut the strings (limp = 1) and it flops.
import * as THREE from 'three';
import { HITS } from '../engine/physics.js';
import { mergeByMaterial, vinyl } from '../engine/stage.js';
import { Head } from './head.js';
import { Noodle } from './noodle.js';

export const STAND = 0.86; // height of the middle of the body when standing
const HEAD_UP = 0.96; // from the middle of the body to the middle of the head
const ARM = 0.66, LEG = 0.72;
const GRAVITY = 20;
const ink = vinyl('#25233a', { roughness: 0.3 });
const glove = vinyl('#ffffff', { roughness: 0.35 });
const UP = new THREE.Vector3(0, 1, 0);

const V = () => new THREE.Vector3();
const a = V(), b = V(), c = V(), w = V(), axis = V();
const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), yawQ = new THREE.Quaternion(), lean = new THREE.Euler();

export class Character {
  constructor({ id, color, scene, physics, effects, sound, scale = 1 }) {
    Object.assign(this, { id, color, scene, physics, effects, sound, scale });
    this.spot = { x: 0, y: 0, z: 0, yaw: 0 }; // where it stands
    this.pose = { crouch: 0, arms: 0, spin: 0, dance: 0, look: 0, nod: 0, lean: 0, roll: 0, tiptoe: 0 };
    this.walk = 0; // how far through a step it is, when tiptoeing
    this.carry = { x: 0, y: 0, z: 0 }; // speed of whatever it is riding
    this.limp = 0;
    this.air = false;
    this.phase = Math.random() * 9;
    this.squash = { v: 0, x: 0 };
    this.lastHeadSpeed = V();
    this.age = 0;

    this.root = new THREE.Group();
    scene.add(this.root);
    this.head = new Head(color, effects);
    this.root.add(this.head.group);
    this.makeBody();
    this.makeLooks();
    this.stopStep = physics.onStep((dt) => this.step(dt));
  }

  makeBody() {
    const { RAPIER: R, world } = this.physics;
    const body = (x, y, z, spin = 1.2) => world.createRigidBody(
      R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinearDamping(0.25).setAngularDamping(spin).setCcdEnabled(true));
    const shape = (desc, on, mass, hits, bounce) => world.createCollider(
      desc.setMass(mass).setCollisionGroups(hits).setRestitution(bounce).setFriction(0.8), on);
    const y = STAND;
    this.torso = body(0, y, 0, 3);
    shape(R.ColliderDesc.capsule(0.15, 0.08), this.torso, 1.6, HITS.limb, 0.1);
    this.skull = body(0, y + HEAD_UP, 0, 0.6);
    shape(R.ColliderDesc.ball(0.58), this.skull, 1.1, HITS.head, 0.45);
    world.createImpulseJoint(R.JointData.spherical({ x: 0, y: 0.27, z: 0 }, { x: 0, y: 0.27 - HEAD_UP, z: 0 }), this.torso, this.skull, true);
    this.limbs = [];
    for (const [kind, s] of [['arm', -1], ['arm', 1], ['leg', -1], ['leg', 1]]) {
      const arm = kind === 'arm';
      const anchor = new THREE.Vector3(s * (arm ? 0.08 : 0.05), arm ? 0.19 : -0.2, 0);
      const end = body(s * (arm ? 0.45 : 0.17), arm ? y - 0.1 : 0.1, 0, 2);
      shape(R.ColliderDesc.ball(0.095), end, arm ? 0.12 : 0.22, HITS.limb, 0.25);
      world.createImpulseJoint(R.JointData.rope(arm ? ARM : LEG, anchor, { x: 0, y: 0, z: 0 }), this.torso, end, true);
      this.limbs.push({ arm, s, anchor, end, noodle: new Noodle(arm ? ARM : LEG, arm ? 0.038 : 0.044, ink), tip: null });
    }
    this.bodies = [this.torso, this.skull, ...this.limbs.map((l) => l.end)];
  }

  makeLooks() {
    const paint = vinyl(this.color);
    const add = (geo, mat, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.scale.set(sx, sy, sz);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const ball = new THREE.SphereGeometry(1, 20, 16);
    this.shirt = new THREE.Group();
    add(new THREE.CapsuleGeometry(0.095, 0.3, 8, 18), paint, this.shirt); // skinny shirt in the player's color
    add(new THREE.CylinderGeometry(0.036, 0.036, 0.2, 10), ink, this.shirt, 0, 0.28, 0);
    mergeByMaterial(this.shirt);
    this.root.add(this.shirt);
    for (const l of this.limbs) {
      const tip = l.tip = new THREE.Group();
      if (l.arm) { // cartoon glove
        add(ball, glove, tip, 0, 0, 0, 0.105, 0.115, 0.09);
        add(ball, glove, tip, -l.s * 0.085, 0.02, 0.03, 0.045, 0.062, 0.045);
        add(new THREE.TorusGeometry(0.06, 0.028, 8, 18), glove, tip, 0, 0.09, 0).rotation.x = Math.PI / 2;
      } else { // chunky sneaker
        add(ball, paint, tip, 0, 0.02, 0.06, 0.115, 0.095, 0.19);
        add(ball, glove, tip, 0, -0.045, 0.06, 0.125, 0.05, 0.2);
        add(new THREE.TorusGeometry(0.055, 0.026, 8, 18), glove, tip, 0, 0.09, -0.02).rotation.x = Math.PI / 2;
      }
      mergeByMaterial(tip);
      this.root.add(l.noodle.mesh, tip);
    }
  }

  // Fall in from the sky, flop, then get up.
  dropIn(height = 9) {
    this.moveTo(height);
    this.torso.setAngvel({ x: (Math.random() - 0.5) * 5, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 6 }, true);
    this.limp = 1;
    this.falling = true;
    this.getUpIn = Infinity;
  }

  // Jump straight to its spot, or some way above or below it.
  moveTo(height = 0, speed = -2) {
    const s = this.spot;
    const at = [[0, STAND, 0], [0, STAND + HEAD_UP, 0], ...this.limbs.map((l) => [l.s * (l.arm ? 0.4 : 0.15), l.arm ? STAND : 0.2, 0])];
    this.bodies.forEach((body, i) => {
      body.setTranslation({ x: s.x + at[i][0], y: s.y + at[i][1] + height, z: s.z + at[i][2] }, true);
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setLinvel({ x: 0, y: speed, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    });
    this.lastHeadSpeed.set(0, speed, 0);
    this.limp = 0;
    this.air = this.falling = false;
    this.getUpIn = undefined;
  }

  // Thrown out of a boat: goes floppy and flies.
  fling({ x, y, z }) {
    this.limp = 1; this.air = this.falling = false; this.getUpIn = Infinity;
    for (const body of this.bodies) body.setLinvel({ x: x + (Math.random() - 0.5) * 2, y, z: z + (Math.random() - 0.5) * 2 }, true);
    this.torso.setAngvel({ x: z * 1.4, y: (Math.random() - 0.5) * 8, z: -x * 1.4 }, true);
  }

  // A knock: the head whips and squashes, but the player stays on their feet.
  knock(x, z, power) {
    this.squash.v -= Math.min(9, power);
    const v = this.skull.angvel();
    this.skull.setAngvel({ x: v.x + z * power, y: v.y + (Math.random() - 0.5) * power, z: v.z - x * power }, true);
  }

  flop(seconds = 1) { this.limp = 1; this.air = false; this.getUpIn = seconds; }

  jump(power = 1) {
    if (this.limp > 0.3 || this.air) return false;
    this.air = true;
    this.airTime = 0;
    for (const body of this.bodies) { const v = body.linvel(); body.setLinvel({ x: v.x, y: 5 + 4 * power, z: v.z }, true); }
    this.squash.v += 3;
    this.sound?.play('boing', { pitch: 0.9 + power * 0.3 });
    return true;
  }

  react(kind, seconds) { this.head.react(kind, seconds); }

  // ---------- Physics, 120 times a second ----------
  step(dt) {
    this.age += dt;
    const t = this.age;
    const pos = this.torso.translation();
    const vel = this.torso.linvel();

    // Notice hard knocks to the head, for squash and sounds.
    const hv = this.skull.linvel();
    const hit = a.set(hv.x, hv.y, hv.z).distanceTo(this.lastHeadSpeed);
    this.lastHeadSpeed.set(hv.x, hv.y, hv.z);
    if (hit > 3) {
      this.squash.v -= Math.min(hit, 14) * 0.75;
      if (this.falling) { this.falling = false; this.getUpIn = 0.55; this.landed?.(hit); }
    }

    if (this.getUpIn !== undefined && this.limp > 0) {
      this.getUpIn -= dt;
      if (this.getUpIn <= 0) this.limp = Math.max(0, this.limp - dt * 2.6);
    }
    const hold = (1 - this.limp) ** 2; // how strongly the strings pull
    this.spot.yaw += this.pose.spin * dt;
    yawQ.setFromAxisAngle(UP, this.spot.yaw);

    const beat = Math.sin(t * 6 + this.phase), slow = Math.sin(t * 1.7 + this.phase);
    const ground = this.spot.y;
    const wantY = ground + STAND - this.pose.crouch * 0.26 + Math.abs(beat) * 0.05 * (0.35 + this.pose.dance);

    if (this.air) {
      this.airTime += dt;
      if (this.airTime > 0.15 && pos.y <= ground + STAND && vel.y < 0) {
        this.air = false;
        this.squash.v -= 6;
        this.landed?.(6);
      }
    }
    if (hold > 0) {
      this.torso.setGravityScale(this.air ? 1 : 1 - hold, true);
      this.skull.setGravityScale(this.air ? 1 : 1 - hold * 0.8, true);
      const sway = slow * 0.05 * (1 + this.pose.dance * 2);
      this.pull(this.torso, this.spot.x + sway, this.air ? null : wantY, this.spot.z, 520, 38, hold, dt);
      this.turn(this.torso, q.copy(yawQ).multiply(q2.setFromEuler(lean.set(this.pose.crouch * 0.35 + this.pose.lean, 0, -sway * 1.6 + this.pose.roll, 'XYZ'))), 700, 40, hold, dt);
      // Weakly damped on purpose: this is the bobble.
      this.turn(this.skull, q.copy(yawQ).multiply(q2.setFromEuler(lean.set(slow * 0.05 + this.pose.nod + this.pose.lean * 0.5, Math.sin(t * 0.9 + this.phase) * 0.16 + this.pose.look, -sway * 2 + this.pose.roll * 0.5, 'YXZ'))), 900, 13, hold, dt);
    } else {
      this.torso.setGravityScale(1, true);
      this.skull.setGravityScale(1, true);
    }

    const swing = Math.min(1, Math.abs(this.pose.spin) / 6);
    for (const l of this.limbs) {
      if (l.arm) {
        const up = Math.max(this.pose.arms, swing * 0.55);
        a.set(l.s * (0.36 + swing * 0.3 + up * 0.12), -0.2 + up * 0.75 + this.pose.crouch * 0.1 + beat * l.s * 0.05 * (1 + this.pose.dance * 3), 0.12 - this.pose.crouch * 0.5);
      } else a.set(l.s * 0.18, -STAND + 0.1, 0.03 + Math.cos(this.walk + l.s * 1.571) * 0.24 * this.pose.tiptoe);
      const sneak = l.arm ? this.pose.sneak ?? 0 : 0; // hands held out like a burglar, pumping as they creep
      if (sneak) { const pump = Math.sin(this.walk + l.s * 1.571); a.x *= 1 - sneak * 0.2; a.y += sneak * (0.1 - pump * 0.11); a.z += sneak * (0.34 + pump * 0.14); }
      let step = l.arm ? 0 : Math.max(0, Math.sin(this.walk + l.s * 1.571)) * 0.34 * this.pose.tiptoe; // big, careful, cartoon steps
      if (!l.arm && l.s > 0) step += (this.pose.lone ?? 0) * 0.34; // balancing on one leg
      a.applyQuaternion(yawQ);
      const feetOnFloor = !l.arm && !this.air;
      const x = (feetOnFloor ? this.spot.x : pos.x) + a.x, z = (feetOnFloor ? this.spot.z : pos.z) + a.z;
      const y = feetOnFloor ? ground + 0.1 + step : pos.y + a.y + (!l.arm ? 0.18 : 0);
      if (hold > 0) {
        this.pull(l.end, x, y, z, l.arm ? 150 : 700, l.arm ? 9 : 42, hold, dt);
        if (!l.arm) this.turn(l.end, yawQ, 500, 34, hold, dt);
      }
    }
    // Head squash is a small spring of its own.
    this.squash.v += (-this.squash.x * 260 - this.squash.v * 11) * dt;
    this.squash.x = THREE.MathUtils.clamp(this.squash.x + this.squash.v * dt, -0.34, 0.3);
  }

  pull(body, x, y, z, stiff, damp, hold, dt) {
    const p = body.translation(), v = body.linvel(), k = hold * dt, ride = this.carry;
    const lift = body.gravityScale() * GRAVITY;
    body.setLinvel({
      x: v.x + ((x - p.x) * stiff - (v.x - ride.x) * damp) * k,
      y: y === null ? v.y : v.y + ((y - p.y) * stiff - (v.y - ride.y) * damp + lift) * k,
      z: v.z + ((z - p.z) * stiff - (v.z - ride.z) * damp) * k,
    }, true);
  }

  turn(body, target, stiff, damp, hold, dt) {
    const r = body.rotation(), v = body.angvel();
    q2.set(r.x, r.y, r.z, r.w).invert().premultiply(target);
    if (q2.w < 0) q2.set(-q2.x, -q2.y, -q2.z, -q2.w);
    const angle = 2 * Math.acos(Math.min(1, q2.w));
    axis.set(q2.x, q2.y, q2.z);
    if (axis.lengthSq() > 1e-9) axis.normalize(); else axis.set(0, 0, 0);
    w.set(v.x, v.y, v.z);
    w.addScaledVector(axis, angle * stiff * hold * dt).addScaledVector(c.set(v.x, v.y, v.z), -damp * hold * dt);
    body.setAngvel(w, true);
  }

  // ---------- Drawing, once per frame ----------
  update(dt) {
    const copy = (obj, body) => { obj.position.copy(body.translation()); obj.quaternion.copy(body.rotation()); };
    copy(this.shirt, this.torso);
    copy(this.head.group, this.skull);
    const s = this.squash.x;
    this.head.group.scale.set(1 - s * 0.55, 1 + s, 1 - s * 0.55);
    // Keep the chin on the neck while the head squashes.
    this.head.group.position.addScaledVector(a.set(0, 1, 0).applyQuaternion(this.head.group.quaternion), s * 0.6);
    this.head.group.updateMatrixWorld(true);
    this.head.update(dt);
    for (const l of this.limbs) {
      a.copy(l.anchor).applyQuaternion(this.shirt.quaternion).add(this.shirt.position);
      b.copy(l.end.translation());
      if (l.arm) c.set(l.s * 0.85, -0.5, -0.25); else c.set(l.s * 0.45, 0.1, 0.85);
      c.normalize().applyQuaternion(this.shirt.quaternion);
      l.noodle.update(a, b, c);
      l.tip.position.copy(b);
      if (l.arm) l.tip.quaternion.setFromUnitVectors(axis.set(0, -1, 0), l.noodle.end);
      else l.tip.quaternion.copy(l.end.rotation());
    }
  }

  get headTop() { return this.skull.translation(); }

  dispose() {
    this.stopStep();
    for (const body of this.bodies) this.physics.world.removeRigidBody(body);
    this.head.dispose();
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    this.root.removeFromParent();
  }
}
