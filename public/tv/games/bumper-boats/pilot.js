// Steers a boat for the pretend players. It presses the same two buttons as a person,
// takes a moment to react, and doesn't aim perfectly.
import { FEEL } from './sim.js';

const turnTo = (from, to) => { const d = (to - from) % (Math.PI * 2); return d < 0 ? d + Math.PI * 2 : d; }; // Spin only turns one way

export class Pilot {
  constructor(id, random = Math.random) { this.id = id; this.random = random; this.wait = random() * 0.8; this.plan = null; }

  update(sim, dt) {
    const me = sim.boats.get(this.id);
    if (!me || me.state !== 'float' || !sim.running) return;
    const p = me.body.translation(), out = Math.hypot(p.x, p.z), rnd = this.random;
    this.wait -= dt;
    if (!this.plan) {
      if (this.wait > 0) return;
      const danger = out > sim.radius * 0.62;
      const others = sim.floating().filter((b) => b !== me);
      if (!others.length) return;
      let x = -p.x * 0.6, z = -p.z * 0.6; // by default, head for the middle
      let hunting = false;
      if (!danger || rnd() < 0.25) {
        const near = others.map((b) => { const q = b.body.translation(); return { q, v: b.body.linvel(), score: Math.hypot(q.x - p.x, q.z - p.z) - Math.hypot(q.x, q.z) * 0.6 + rnd() * 2 }; })
          .sort((a, b) => a.score - b.score)[0];
        x = near.q.x + near.v.x * 0.35 - p.x; z = near.q.z + near.v.z * 0.35 - p.z;
        hunting = true;
      }
      const far = Math.hypot(x, z);
      const speed = Math.min(FEEL.dashMax, (far + (hunting ? 3.5 : 0.8)) * FEEL.drag);
      this.plan = {
        yaw: Math.atan2(x, z) + (rnd() - 0.5) * 0.4,
        charge: Math.min(1, Math.max(0.08, (speed - FEEL.dashMin) / (FEEL.dashMax - FEEL.dashMin))) * (0.8 + rnd() * 0.4),
        until: sim.time + 4,
      };
      sim.button(this.id, 'dash', true);
    }
    const left = turnTo(me.yaw, this.plan.yaw), aimed = left < 0.16 || left > Math.PI * 2 - 0.16;
    if (me.spin === aimed) sim.button(this.id, 'spin', !aimed);
    if ((aimed && me.charge >= Math.min(1, this.plan.charge)) || sim.time > this.plan.until) {
      sim.button(this.id, 'dash', false);
      sim.button(this.id, 'spin', false);
      this.plan = null;
      this.wait = 0.25 + rnd() * 0.9;
    }
  }
}
