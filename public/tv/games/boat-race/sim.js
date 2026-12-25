// How boats move in the race: steering, bends, waterfalls, obstacles and catching up.
// There is no drawing in here, so whole races can be played very fast in tests.
import { HITS } from '../../engine/hits.js';
import { START, smooth, whereIs } from './course.js';

// Change these numbers to change how the race feels.
export const FEEL = {
  boatRadius: 0.95,
  speed: 7.6, // how fast the motor goes
  flow: 1.6, // the river carries everything along
  steer: 0.98, // how far a boat turns when you hold a button
  turnSpeed: 4.6, // how quickly it turns
  help: 0.45, // how much the boat follows the bends by itself
  grip: 2.5, // lower is more slippery
  bounce: 0.45, wallBounce: 0.3, // rocks and walls
  bumpPush: 0.4, // extra shove when boats hit each other
  boost: 15, boostTime: 0.85, // boost pads
  catchUp: 0.2, // boats behind the leader go this much faster
  farBehind: 0.4, // and this much more when they are about to leave the screen
  holdBack: 0.16, // a leader who is far ahead goes this much slower
  hop: 3.2, // jump at the top of a waterfall
  rescueBehind: 26, // this far behind the leader, balloons carry you back to the group
  lateTime: 14, // seconds the others get after the winner finishes
};
const G = 22, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class RaceSim {
  constructor({ RAPIER, world, course, height, random = Math.random, on = {} }) {
    Object.assign(this, { R: RAPIER, world, course, random, on });
    this.height = height ?? ((x) => course.level(x));
    this.boats = new Map();
    this.time = 0; // since GO
    this.clock = 0; // keeps the obstacles moving, also before GO
    this.running = false;
    this.done = []; // boats over the line, in order
    this.solids = course.items.filter((o) => ['rock', 'boom', 'spinner', 'duck'].includes(o.kind));
    this.zones = course.items.filter((o) => ['whirl', 'boost'].includes(o.kind));
    this.balls = course.items.filter((o) => o.kind === 'ball').map((item) => {
      const { R } = this, body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(item.x, course.level(item.x) + item.r * 0.5, item.z).setGravityScale(0).setAngularDamping(0.4));
      world.createCollider(R.ColliderDesc.ball(item.r).setMass(0.5).setFriction(0.4).setRestitution(0.8).setCollisionGroups(HITS.boat), body);
      return { item, body, r: item.r, air: 0 };
    });
  }

  addBoat(id, index, count) {
    const { R, world, course } = this;
    const across = Math.max(2, Math.floor((course.wide * 2 - 0.8) / 2.3)), row = Math.floor(index / across), inRow = Math.min(across, count - row * across);
    const x = START - 2.8 - row * 2.4, z = ((index % across) - (inRow - 1) / 2) * 2.3, y = course.level(x), yaw = Math.PI / 2;
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
      .setGravityScale(0).setCcdEnabled(true).enabledRotations(false, false, false));
    const collider = world.createCollider(R.ColliderDesc.cylinder(1.4, FEEL.boatRadius).setMass(5).setFriction(0.1).setRestitution(FEEL.bounce).setCollisionGroups(HITS.boat), body);
    const boat = {
      id, body, collider, r: FEEL.boatRadius, state: 'race', up: false, down: false, aim: yaw, yaw, twirl: 0, turn: 0, stun: 0, boost: 0, air: 0,
      was: { x: 0, z: 0 }, hits: new Map(), best: x, bestAt: 0, behind: 0, charge: 0, pace: 1, skill: 1,
    };
    this.boats.set(id, boat);
    return boat;
  }

  removeBoat(id) {
    const b = this.boats.get(id);
    if (!b) return;
    this.world.removeRigidBody(b.body);
    this.boats.delete(id);
    this.done = this.done.filter((d) => d !== b);
  }

  dispose() {
    for (const id of [...this.boats.keys()]) this.removeBoat(id);
    for (const b of this.balls) this.world.removeRigidBody(b.body);
    this.balls = [];
  }

  button(id, button, down) {
    const b = this.boats.get(id);
    if (!b) return;
    if (button === 'spin') b.up = down; // the two phone buttons are Up and Down in this game
    if (button === 'dash') b.down = down;
  }

  // Best first: everyone who finished, then whoever is furthest along.
  order() {
    const left = [...this.boats.values()].filter((b) => b.state !== 'done').sort((p, q) => q.body.translation().x - p.body.translation().x);
    return [...this.done, ...left].map((b) => b.id);
  }

  get racing() { return [...this.boats.values()].filter((b) => b.state !== 'done'); }
  get leadX() { let x = 0; for (const b of this.boats.values()) x = Math.max(x, b.body.translation().x); return Math.min(x, this.course.finish + 2); }
  get over() {
    if (!this.running || !this.boats.size) return false;
    return !this.racing.length || (this.wonAt !== undefined && this.time - this.wonAt > FEEL.lateTime) || this.time > 150;
  }

  step(dt) {
    this.clock += dt;
    if (this.running) this.time += dt;
    const lead = this.leadX, second = this.racing.map((b) => b.body.translation().x).sort((a, b) => b - a)[1] ?? lead;
    for (const b of this.boats.values()) if (b.state === 'carried') this.carry(b, dt); else this.sail(b, dt, lead, second);
    for (const ball of this.balls) this.bob(ball, dt);
    this.bumps();
  }

  // Works on plain numbers, then puts them back into the physics world.
  read(o) { const p = o.body.translation(), v = o.body.linvel(); return { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z }; }
  write(o, m) { o.body.setTranslation({ x: m.x, y: m.y, z: m.z }, true); o.body.setLinvel({ x: m.vx, y: m.vy, z: m.vz }, true); }

  sail(b, dt, lead, second) {
    const { course, running } = this, m = this.read(b), done = b.state === 'done';
    const slope = course.slope(m.x), bend = Math.atan(slope);
    b.stun = Math.max(0, b.stun - dt); b.boost = Math.max(0, b.boost - dt);

    // Steering. Let go, and the boat points down the river again.
    const dir = running && !done ? Number(b.up) - Number(b.down) : 0;
    const want = Math.PI / 2 - bend * FEEL.help + dir * FEEL.steer;
    b.aim += Math.max(-1, Math.min(1, wrap(want - b.aim) * 6 / FEEL.turnSpeed)) * FEEL.turnSpeed * dt;
    // After a knock the boat twirls, then straightens up.
    b.turn *= Math.exp(-dt * (b.stun > 0 ? 1.2 : 5));
    if (b.stun <= 0) b.turn += -wrap(b.twirl) * 26 * dt;
    b.twirl += b.turn * dt;
    b.yaw = b.aim + b.twirl;

    const sin = Math.sin(b.aim), cos = Math.cos(b.aim), long = Math.hypot(1, slope);
    let flow = running ? FEEL.flow : 0, push = running ? FEEL.speed * b.pace * b.skill : 0, grip = FEEL.grip;
    if (done) { flow = 0; push = Math.max(0, (course.end - 5 - m.x) * 0.7); grip = 1.6; }
    if (running && !done) b.pace = 1 + FEEL.catchUp * smooth(3, 14, lead - m.x) + FEEL.farBehind * smooth(12, 22, lead - m.x) - FEEL.holdBack * smooth(3, 14, m.x - second);
    if (b.boost > 0) { push = FEEL.boost; grip = 5; }
    if (b.stun > 0) grip *= 0.35;
    if (b.air > 0.05) grip *= 0.12;
    const ease = 1 - Math.exp(-dt * grip);
    m.vx += (sin * push + (flow / long) - m.vx) * ease;
    m.vz += (cos * push + (flow * slope) / long - m.vz) * ease;

    this.zonesFor(b, m, dt);
    this.walls(b, m);
    this.obstacles(b, m);
    this.float(b, m, dt, 0);
    if (!running) { m.vx = m.vz = 0; }
    this.write(b, m);
    b.body.setRotation({ x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) }, true);
    b.was = { x: m.vx, z: m.vz };

    if (!running || done) return;
    if (m.x >= course.finish) {
      b.state = 'done'; b.up = b.down = false;
      this.wonAt ??= this.time;
      this.done.push(b);
      this.on.finish?.(b, this.done.length);
      return;
    }
    // Too far behind, or stuck: balloons carry the boat forward.
    if (m.x > b.best + 1.5) { b.best = m.x; b.bestAt = this.time; }
    b.behind = lead - m.x > FEEL.rescueBehind ? b.behind + dt : 0;
    if (b.air <= 0 && (b.behind > 0.6 || this.time - b.bestAt > 3.2)) this.rescue(b, m);
  }

  // Up and down: riding the waves, or flying off a waterfall.
  float(o, m, dt, lift) {
    const h = this.height(m.x, m.z) + lift, above = m.y - h;
    if (o.lip !== undefined && m.x > o.lip) { m.vy = Math.max(m.vy, FEEL.hop); this.on.fly?.(o); }
    const next = this.course.falls.find((f) => f.x > m.x);
    o.lip = next?.x;
    if (above > 0.2) { m.vy -= G * dt; o.air += dt; return; }
    if (o.air > 0.18) { this.on.land?.(o, -m.vy, m); m.vy = Math.max(m.vy, -3.4); }
    o.air = 0;
    m.vy += (-above * 90 - m.vy * 9) * dt;
  }

  // Pushes something out of a wall or an obstacle, and bounces it. Returns how hard it hit.
  bounceOff(m, nx, nz, depth, bounce, sx = 0, sz = 0) {
    m.x += nx * depth; m.z += nz * depth;
    const into = -((m.vx - sx) * nx + (m.vz - sz) * nz);
    if (into > 0) { m.vx += nx * into * (1 + bounce); m.vz += nz * into * (1 + bounce); }
    return into;
  }

  walls(o, m) {
    const { course } = this;
    for (const side of [-1, 1]) {
      const edge = course.center(m.x) + side * course.half(m.x), past = (m.z - edge) * side + o.r;
      if (past <= 0) continue;
      const lean = course.slope(m.x) + side * (course.half(m.x + 0.1) - course.half(m.x - 0.1)) / 0.2, long = Math.hypot(1, lean);
      const into = this.bounceOff(m, (side * lean) / long, -side / long, past / long, FEEL.wallBounce);
      if (o.id && into > 4) this.crash(o, into, { x: m.x, z: edge }, 'wall', side);
    }
    if (m.x < o.r + 0.4) this.bounceOff(m, 1, 0, o.r + 0.4 - m.x, 0.3);
    if (m.x > course.end - o.r) this.bounceOff(m, -1, 0, m.x - course.end + o.r, 0.3);
  }

  obstacles(o, m) {
    for (const item of this.solids) {
      const reach = (item.arm ?? 0) + item.r + o.r + 1;
      if (Math.abs(item.x - m.x) > reach) { if (item.x > m.x + 12) break; continue; }
      const at = whereIs(item, this.clock);
      if (item.kind === 'boom') this.touch(o, m, item, ...nearest(m, item.x, item.z, item.x2, item.z2));
      else if (item.kind === 'spinner') {
        const c = Math.cos(at.angle) * item.arm, s = Math.sin(at.angle) * item.arm;
        const [px, pz] = nearest(m, at.x - c, at.z - s, at.x + c, at.z + s);
        this.touch(o, m, item, px, pz, -(pz - at.z) * item.speed, (px - at.x) * item.speed);
      } else this.touch(o, m, item, at.x, at.z, 0, at.vz ?? 0);
    }
  }
  touch(o, m, item, px, pz, sx = 0, sz = 0) {
    let dx = m.x - px, dz = m.z - pz, far = Math.hypot(dx, dz);
    const depth = item.r + o.r - far;
    if (depth <= 0) return;
    if (far < 1e-4) { dx = -1; dz = 0; far = 1; }
    const nx = dx / far, nz = dz / far, into = this.bounceOff(m, nx, nz, depth, FEEL.bounce, sx, sz);
    if (o.id && into > 2.6) {
      if (nx < -0.9) m.vz += (nz || this.random() - 0.5 > 0 ? 1 : -1) * Math.sign(nz || 1) * 2.4; // a dead-on hit slides you to one side
      this.crash(o, into, { x: px + nx * item.r, z: pz + nz * item.r }, item.kind, nz > 0 ? 1 : -1);
    }
  }
  crash(b, power, where, kind, side) {
    if (this.clock - (b.hits.get(kind) ?? -9) < 0.35) return;
    b.hits.set(kind, this.clock);
    if (kind !== 'wall') { b.stun = Math.min(0.55, 0.12 + power * 0.035); b.turn += side * Math.min(9, power * 0.8); b.boost = 0; }
    this.on.crash?.(b, power, where, kind);
  }

  zonesFor(b, m, dt) {
    if (b.state !== 'race' || b.air > 0.05) return;
    for (const o of this.zones) {
      const dx = m.x - o.x, dz = m.z - o.z, far = Math.hypot(dx, dz);
      if (o.kind === 'boost') {
        if (far < o.r + 0.5 && b.boost < FEEL.boostTime - 0.3 && this.running) { b.boost = FEEL.boostTime; b.stun = 0; this.on.boost?.(b, o); }
      } else if (far < o.r + 0.3) { // a whirlpool drags you in and round
        const k = 1 - far / (o.r + 0.3), nx = dx / (far || 1), nz = dz / (far || 1);
        m.vx += (-nx * 9 - nz * o.speed * 26 * k - m.vx * 2.6 * k) * dt; m.vz += (-nz * 9 + nx * o.speed * 26 * k - m.vz * 1.2 * k) * dt;
        b.turn -= o.speed * 34 * k * dt; b.stun = Math.max(b.stun, 0.12);
        if (this.clock - (b.hits.get('whirl') ?? -9) > 2.5) { b.hits.set('whirl', this.clock); this.on.whirl?.(b, o); }
      }
    }
  }

  bob(ball, dt) {
    const m = this.read(ball), slow = Math.exp(-dt * (ball.air > 0.05 ? 0.2 : 1.3));
    m.vx *= slow; m.vz *= slow;
    this.walls(ball, m); this.obstacles(ball, m); this.float(ball, m, dt, ball.r * 0.45);
    this.write(ball, m);
  }

  // Rapier does the real bounce between boats. This adds the cartoon shove.
  bumps() {
    const list = [...this.boats.values()].filter((b) => b.state !== 'carried'), touch = FEEL.boatRadius * 2 + 0.05;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], p = a.body.translation(), q = b.body.translation(), dx = q.x - p.x, dz = q.z - p.z, gap = Math.hypot(dx, dz);
      if (gap > touch || gap < 1e-4) continue;
      const nx = dx / gap, nz = dz / gap, fromA = a.was.x * nx + a.was.z * nz, fromB = -(b.was.x * nx + b.was.z * nz), closing = fromA + fromB;
      if (closing < 1.2 || this.clock - (a.hits.get(b.id) ?? -9) < 0.3) continue;
      a.hits.set(b.id, this.clock); b.hits.set(a.id, this.clock);
      const share = Math.min(1, Math.max(0, fromA / closing)), push = closing * FEEL.bumpPush, va = a.body.linvel(), vb = b.body.linvel();
      a.body.setLinvel({ x: va.x - nx * push * (1 - share), y: va.y, z: va.z - nz * push * (1 - share) }, true);
      b.body.setLinvel({ x: vb.x + nx * push * share, y: vb.y, z: vb.z + nz * push * share }, true);
      const twist = Math.min(6, closing * 0.6), way = nz * nx > 0 ? 1 : -1;
      a.turn -= way * twist * (1 - share); b.turn += way * twist * share;
      this.on.bump?.(share >= 0.5 ? a : b, share >= 0.5 ? b : a, closing, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 + 0.4, z: (p.z + q.z) / 2 });
    }
  }

  // ---------- Balloons ----------
  // A ride brings you back to the group, but never past anyone: whoever was ahead of you stays ahead.
  rescue(b, m) {
    const far = b.behind > 0, ahead = far ? this.racing.filter((o) => o !== b && o.state === 'race' && o.body.translation().x > m.x) : [];
    b.state = 'carried'; b.trip = { t: 0, high: 0, wait: 0, look: 0, clear: false, from: m.x, z: m.z, base: m.y, far, ahead };
    b.collider.setCollisionGroups(HITS.none);
    b.twirl = b.turn = b.stun = b.boost = 0;
    this.on.rescue?.(b);
  }
  // The emptiest water across the river at x. Returns [how crowded it is, z].
  emptiest(b, x) {
    const { course } = this;
    let best = [Infinity, course.center(x)];
    for (let i = -3; i <= 3; i++) {
      const z = course.center(x) + (i / 3) * (course.half(x) - 1.4);
      let crowd = Math.abs(i) * 0.05;
      for (const o of [...this.solids, ...this.zones]) {
        if (o.kind === 'boost' || Math.abs(o.x - x) > 9) continue;
        const at = whereIs(o, this.clock);
        if (o.kind === 'boom') { if (Math.abs(o.x - x) < 2.4) crowd += 3; } else crowd += Math.max(0, 2.6 - (Math.hypot(at.x - x, at.z - z) - (o.arm ?? 0) - o.r));
      }
      for (const o of this.boats.values()) if (o !== b) { const q = o.body.translation(); crowd += Math.max(0, 2.4 - Math.hypot(q.x - x, q.z - z)); }
      if (course.falls.some((f) => Math.abs(f.x - x) < 2)) crowd += 3;
      if (crowd < best[0]) best = [crowd, z];
    }
    return best;
  }
  carry(b, dt) {
    const { trip } = b, { course } = this, before = b.body.translation();
    trip.t = Math.min(1, trip.t + dt / 1.7);
    let goal = trip.far ? Math.min(course.finish - 6, Math.max(trip.from + 6, this.leadX - 13)) : trip.from + 6;
    for (const o of trip.ahead) if (o.state !== 'done' && this.boats.has(o.id)) goal = Math.min(goal, o.body.translation().x - 2.4);
    const x = Math.max(before.x, trip.from + (Math.max(goal, trip.from) - trip.from) * smooth(0, 1, trip.t));
    // Hover above the river until there is a free spot, then drop in.
    if ((trip.look -= dt) <= 0) { trip.look = 0.12; const [crowd, z] = this.emptiest(b, x + 2); trip.goalZ = z; trip.clear = crowd < 0.6; }
    if (trip.t >= 1) trip.wait += dt;
    if (trip.t >= 1 && (trip.clear || trip.wait > 1.2)) trip.down = true;
    trip.high = trip.down ? trip.high - 9 * dt : Math.min(3.2, trip.high + 6 * dt);
    trip.z += (trip.goalZ - trip.z) * Math.min(1, dt * 5);
    trip.base += (course.level(x) - trip.base) * Math.min(1, dt * 7);
    const y = trip.base + Math.max(0, trip.high);
    b.body.setLinvel({ x: (x - before.x) / dt, y: (y - before.y) / dt, z: (trip.z - before.z) / dt }, true);
    b.aim += wrap(Math.PI / 2 - b.aim) * dt * 4; b.yaw = b.aim;
    b.body.setRotation({ x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) }, true);
    if (trip.high > 0) return;
    b.state = 'race'; b.trip = null; b.behind = 0; b.air = 0; b.lip = undefined;
    b.best = x; b.bestAt = this.time;
    b.collider.setCollisionGroups(HITS.boat);
    b.body.setLinvel({ x: FEEL.speed, y: -1, z: 0 }, true);
    this.on.land?.(b, 5, { x, y, z: trip.z });
  }
}

// The point on a line that is closest to m.
function nearest(m, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1, t = Math.max(0, Math.min(1, ((m.x - x1) * dx + (m.z - z1) * dz) / (dx * dx + dz * dz || 1)));
  return [x1 + dx * t, z1 + dz * t];
}
