// Steers a boat for the pretend players in the race. It looks a little way ahead, picks the
// clearest path, and presses the same two buttons as a person. It makes mistakes too.
import { whereIs } from './course.js';
import { FEEL } from './sim.js';

const AHEAD = 13;

export class RacePilot {
  constructor(id, random = Math.random) { this.id = id; this.random = random; this.wait = random() * 0.3; this.goal = 0; this.nerve = 0.5 + random() * 0.9; }

  update(sim, dt) {
    const me = sim.boats.get(this.id);
    if (!me || !sim.running || me.state !== 'race') return;
    this.wait -= dt;
    const p = me.body.translation();
    if (this.wait <= 0) { this.wait = 0.12 + this.random() * 0.2; this.goal = this.choose(sim, me, p); }
    const off = this.goal - p.z - me.body.linvel().z * 0.2; // stop turning a bit early
    this.press(sim, me, 'spin', 'up', off < -0.5); // Up is away from the camera, which is -z
    this.press(sim, me, 'dash', 'down', off > 0.5);
  }
  press(sim, me, button, is, down) { if (me[is] !== down) sim.button(this.id, button, down); }

  choose(sim, me, p) {
    const { course, clock } = sim, x = p.x + AHEAD * 0.42;
    const near = course.items.filter((o) => o.kind !== 'ball' && o.x > p.x - 1 && o.x < p.x + AHEAD);
    let best = Infinity, goal = p.z;
    for (let i = -5; i <= 5; i++) {
      const z = course.center(x) + (i / 5) * (course.half(x) - 1.25);
      let cost = Math.abs(z - p.z) * 0.1 + Math.abs(i) * 0.05 + this.random() * 0.9 * this.nerve;
      for (const o of near) {
        const gap = Math.max(0, o.x - p.x), at = whereIs(o, clock + gap / (FEEL.speed + FEEL.flow));
        const reach = (gap / 9) * 6, pathZ = p.z + Math.max(-reach, Math.min(reach, z - p.z)), far = Math.abs(pathZ - at.z);
        if (o.kind === 'boost') cost -= far < 1.4 ? 1.6 : 0;
        else if (o.kind === 'boom') { const lo = Math.min(o.z, o.z2) - 1.5, hi = Math.max(o.z, o.z2) + 1.5; if (pathZ > lo && pathZ < hi) cost += 3 + Math.min(pathZ - lo, hi - pathZ) * 0.6; }
        else if (o.kind === 'spinner') { const arm = Math.abs(Math.sin(at.angle)) * o.arm; cost += far < arm + 1.3 ? 1.6 : 0; if (far < 1.8) cost += 2; }
        else cost += Math.max(0, o.r + 1.7 - far) * 2.2;
      }
      for (const b of sim.boats.values()) if (b !== me) { const q = b.body.translation(); if (q.x > p.x && q.x < p.x + 3.5 && Math.abs(q.z - z) < 1.6) cost += 0.7; }
      if (cost < best) { best = cost; goal = z; }
    }
    return goal;
  }
}
