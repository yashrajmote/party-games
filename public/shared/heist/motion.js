// Turns a phone's motion readings into "still", "gentle" or an alarm.
// There is nothing about web pages in here, so it can be tested on its own.
const size = (v) => Math.hypot(v.x, v.y, v.z);
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const middle = (list, part = 0.5) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * part))] ?? 0;
const degrees = (a, b) => {
  const s = size(a) * size(b);
  return s ? (Math.acos(clamp((a.x * b.x + a.y * b.y + a.z * b.z) / s, -1, 1)) * 180) / Math.PI : 0;
};

const WINDOW = 0.25; // seconds of movement to average
const UNSTILL = 4 / 3; // it takes this much more to count as moving again, so the level never flickers

// Reads the sensor. iPhones and Androids point their axes opposite ways, so this only ever
// compares a phone with itself.
export class Motion {
  constructor(limits) {
    this.limits = { ...limits };
    this.level = 'still';
    this.gravity = null;
    this.flat = null; // which way was down while the phone was held flat
    this.recent = []; // [time, movement squared]
    this.hard = 0; // hard readings in a row
    this.steep = 0; // seconds spent too tilted
    this.last = null;
  }

  // time in seconds. moving: movement only (some Androids don't have it). all: movement plus gravity.
  push(time, moving, all) {
    const dt = this.last === null ? 0 : clamp(time - this.last, 0, 0.2);
    this.last = time;
    const has = moving && Number.isFinite(moving.x) && Number.isFinite(moving.y) && Number.isFinite(moving.z);
    const down = has ? { x: all.x - moving.x, y: all.y - moving.y, z: all.z - moving.z } : all;
    if (!this.gravity) this.gravity = { ...down };
    const k = 1 - Math.exp(-dt / (has ? 0.12 : 0.3)); // without the movement sensor, gravity is the slow part
    for (const axis of ['x', 'y', 'z']) this.gravity[axis] += (down[axis] - this.gravity[axis]) * k;
    const now = has ? moving : { x: all.x - this.gravity.x, y: all.y - this.gravity.y, z: all.z - this.gravity.z };

    const power = size(now);
    this.recent.push([time, power * power]);
    while (this.recent[0][0] < time - WINDOW) this.recent.shift();
    this.movement = Math.sqrt(this.recent.reduce((n, r) => n + r[1], 0) / this.recent.length);
    this.power = power;

    const { still, jolt, tilt } = this.limits;
    if (this.level === 'still' ? this.movement > still * UNSTILL : this.movement >= still) this.level = 'gentle'; else this.level = 'still';

    this.hard = power > jolt ? this.hard + 1 : 0; // one odd reading alone doesn't count
    this.tilted = this.flat ? degrees(this.gravity, this.flat) : 0;
    this.steep = this.tilted > tilt ? this.steep + dt : 0;
    return { level: this.level, movement: this.movement, power, tilt: this.tilted, jolt: this.hard >= 2, steep: this.steep > 0.12 };
  }

  // Forget the last moment, so stopping in time is never punished for the step before it.
  fresh() { this.recent = []; this.level = 'still'; this.hard = 0; this.steep = 0; }

  // How far from lying on a table, without needing to calibrate first.
  get fromTable() {
    const g = this.gravity;
    return g ? (Math.acos(clamp(Math.abs(g.z) / (size(g) || 1), 0, 1)) * 180) / Math.PI : 90;
  }
}

// Decides when this phone sets off the alarm. The phone does this itself, so a slow
// connection can never cause a false alarm.
export class Judge {
  constructor(motion, { grace = 0.7 } = {}) {
    this.motion = motion;
    this.grace = grace;
    this.on = false;
    this.red = null; // when the light turned red
    this.checking = false;
  }

  watch(on) { this.on = on; this.red = null; this.checking = false; this.level = false; this.motion.fresh(); }
  light(color, time) {
    if (color === 'red') { this.red ??= time; } else { this.red = null; this.checking = false; }
  }

  // Returns null, or why the alarm went off: 'jolt', 'tilt' or 'moved'.
  check(time, reading) {
    if (!this.on) return null;
    let why = null;
    // A phone that starts out tilted gets to level itself first.
    if (!this.level && reading.tilt < this.motion.limits.tilt * 0.8) this.level = true;
    if (reading.jolt) why = 'jolt';
    else if (reading.steep && this.level) why = 'tilt';
    else if (this.red !== null && time >= this.red + this.grace) {
      if (!this.checking) { this.checking = time; this.motion.fresh(); } // only movement from now on counts
      else if (time - this.checking > 0.15 && reading.level !== 'still') why = 'moved';
    }
    if (why) this.on = false; // one alarm each, until the game starts again
    return why;
  }
}

// Two seconds still, then five seconds creeping. Gives each person limits that suit them.
export const CALIBRATE = { still: 2, creep: 5 };
export class Calibration {
  constructor(motion, base) {
    this.motion = motion;
    this.base = base;
    this.step = 'still';
    this.left = CALIBRATE.still;
    this.rest = []; this.walk = []; this.peaks = [];
    this.sum = { x: 0, y: 0, z: 0 };
  }

  // Returns null while measuring, then { ok, limits } once.
  push(dt, reading) {
    if (this.step === 'done') return null;
    if (this.step === 'still') {
      // Starts again if the phone isn't flat, or is being moved about.
      if (this.motion.fromTable > 25 || reading.movement > 0.9) { this.left = CALIBRATE.still; this.rest = []; this.sum = { x: 0, y: 0, z: 0 }; this.hint = this.motion.fromTable > 25 ? 'flat' : 'still'; return null; }
      this.hint = null;
      this.rest.push(reading.movement);
      for (const axis of ['x', 'y', 'z']) this.sum[axis] += this.motion.gravity[axis];
      this.left -= dt;
      if (this.left <= 0) { this.motion.flat = { ...this.sum }; this.step = 'creep'; this.left = CALIBRATE.creep; }
      return null;
    }
    this.walk.push(reading.movement); this.peaks.push(reading.power);
    this.left -= dt;
    if (this.left > 0) return null;
    const rest = middle(this.rest), walk = middle(this.walk), peak = middle(this.peaks, 0.97);
    if (walk < Math.max(rest * 1.5, this.base.still)) { // hardly moved: try the creeping part again
      this.left = CALIBRATE.creep; this.walk = []; this.peaks = []; this.hint = 'more';
      return { ok: false };
    }
    this.step = 'done';
    return { ok: true, limits: personalLimits(this.base, { rest, walk, peak }) };
  }
}

// Personal limits never go far from the normal ones, so stomping about while calibrating doesn't help.
export function personalLimits(base, { rest, walk, peak }) {
  const still = clamp(Math.min(rest * 1.8, walk * 0.65), base.still * 0.7, base.still * 1.5);
  return { still, jolt: clamp(peak * 1.7, base.jolt * 0.75, base.jolt * 1.5), tilt: base.tilt };
}
