// A pretend phone sensor: makes the readings a real one would send while someone stands, creeps, jolts or tilts.
export const RATE = 1 / 60;
// The same "random" numbers every time, so a test never fails by bad luck.
export const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

export class PretendPhone {
  // iPhones report every axis the opposite way round from Androids. Some cheap Androids can't separate movement from gravity.
  constructor({ iphone = true, basic = false, seed = 1, shaky = 0.07, stride = 0.95 } = {}) {
    Object.assign(this, { sign: iphone ? -1 : 1, basic, random: dice(seed), shaky, stride, time: 0, lean: 0, joltLeft: 0 });
  }

  noise() { return (this.random() + this.random() + this.random() - 1.5) * 1.15 * this.shaky; }
  jolt(power = 10) { this.joltLeft = 0.09; this.joltPower = power; }

  // doing: 'still' or 'creep'. Returns [time, moving, all], ready for Motion.push().
  read(doing = 'still') {
    this.time += RATE;
    const t = this.time, m = { x: this.noise(), y: this.noise(), z: this.noise() };
    if (doing === 'creep') {
      m.z += Math.sin(t * 2 * Math.PI * 1.7) * this.stride;
      m.x += Math.sin(t * 2 * Math.PI * 0.85) * this.stride * 0.45;
      m.y += Math.sin(t * 2 * Math.PI * 1.7 + 1) * this.stride * 0.35;
    }
    if (this.joltLeft > 0) { m.z += this.joltPower * Math.sin((this.joltLeft / 0.09) * Math.PI); this.joltLeft -= RATE; }
    const a = (this.lean * Math.PI) / 180, g = { x: 0, y: 9.81 * Math.sin(a), z: 9.81 * Math.cos(a) };
    const all = { x: (m.x + g.x) * this.sign, y: (m.y + g.y) * this.sign, z: (m.z + g.z) * this.sign };
    const moving = this.basic ? { x: null, y: null, z: null } : { x: m.x * this.sign, y: m.y * this.sign, z: m.z * this.sign };
    return [t, moving, all];
  }
}
