// The rules of Laser Heist: which scene it is, who has got how far, and what an alarm does.
// There is no drawing and no networking in here, so it can be tested on its own.
import { SCENES, SETTINGS } from './settings.js';

const QUIET = 1.5; // a phone we haven't heard from for this many seconds counts as still
const LINGER = 0.5; // in the vault and at the lighthouse, tiny pauses are forgiven

export class Heist {
  // on(event, details) hears about everything that happens.
  constructor({ settings = SETTINGS, random = Math.random, on = () => {} } = {}) {
    this.s = settings;
    this.random = random;
    this.on = on;
    this.crew = new Map(); // id -> { progress, level, here, waiting, safe, moved, stirred }
    this.scene = null;
    this.phase = 'waiting'; // 'intro', 'play', 'footage', 'mugshots', 'steady', 'clear', 'waiting' or 'over'
    this.time = 0;
    this.left = 0;
    this.blame = new Map(); // id -> alarms caused in the whole game
  }

  // ---------- The crew ----------
  join(id) {
    if (this.crew.has(id)) return;
    const late = this.scene && this.scene !== 'call';
    this.crew.set(id, { progress: 0, level: 'still', here: false, waiting: Boolean(late), safe: false, moved: -9, stirred: -9 });
  }

  leave(id) { this.away(id); this.crew.delete(id); }

  // A phone is ready (or ready again): it has its limits and is sending movement.
  ready(id) {
    this.join(id);
    const t = this.crew.get(id);
    t.here = true; t.level = 'still'; t.stirred = t.moved = this.time - LINGER;
    this.firstReady ??= this.time;
    if (this.scene === 'escape' && !this.carrier && !t.waiting) this.pickCarrier();
  }

  away(id) {
    const t = this.crew.get(id);
    if (!t) return;
    t.here = false; t.level = 'still';
    if (this.carrier === id) this.pickCarrier();
  }

  // Everyone who counts right now.
  active() { return [...this.crew].filter(([, t]) => t.here && !t.waiting); }

  pickCarrier() {
    const list = this.active().map(([id]) => id);
    this.carrier = list.length ? list[Math.floor(this.random() * list.length)] : null;
    this.on('carrier', { id: this.carrier });
  }

  // ---------- Scenes ----------
  start(scene = 'call') {
    this.scene = scene;
    this.phase = 'intro';
    this.left = this.s[scene].intro;
    this.alarms = this.s.alarms;
    this.culprits = [];
    this.light = 'green'; this.warned = false; this.nextLight = Infinity;
    this.lift = 0; this.hold = 0; this.carrier = null;
    this.clock = this.s[scene].clock ?? null;
    if (scene !== 'call') for (const t of this.crew.values()) t.waiting = false;
    for (const t of this.crew.values()) { t.progress = 0; t.safe = false; t.level = 'still'; }
    this.on('scene', { scene });
    if (scene === 'escape') this.pickCarrier();
  }

  next() {
    const i = SCENES.indexOf(this.scene) + 1;
    if (i < SCENES.length) return this.start(SCENES[i]);
    this.phase = 'over';
    return this.on('over', {});
  }

  play() {
    this.phase = 'play';
    if (this.scene === 'hall') { this.light = 'green'; this.warned = false; this.nextLight = this.time + this.between(this.s.hall.green); }
    for (const t of this.crew.values()) { t.level = 'still'; t.moved = t.stirred = this.time - LINGER; }
    this.on('play', {});
  }

  clear() {
    this.phase = 'clear';
    this.left = this.s.clear;
    this.on('clear', { scene: this.scene });
  }

  between([low, high]) { return low + (high - low) * this.random(); }

  // ---------- News from the phones ----------
  level(id, level) {
    const t = this.crew.get(id);
    if (!t || !t.here) return;
    t.heard = this.time;
    if (level !== t.level) { if (t.level === 'gentle') t.moved = this.time; t.level = level === 'gentle' ? 'gentle' : 'still'; }
    if (t.level === 'gentle') t.stirred = this.time;
  }

  alarm(id, why = 'jolt') {
    const t = this.crew.get(id);
    if (!t || t.waiting || t.safe || !this.risky) return false;
    if (this.phase === 'footage') { // someone else jolted at the same moment: same alarm, more names
      if (this.time - this.alarmAt > this.s.together || this.culprits.some((c) => c.id === id)) return false;
      this.addCulprit(id, why);
      this.on('culprit', { id, why });
      return true;
    }
    if (this.phase !== 'play') return false;
    this.phase = 'footage';
    this.left = this.s.footage;
    this.alarmAt = this.time;
    this.alarms--;
    this.culprits = [];
    this.addCulprit(id, why);
    this.on('alarm', { id, why, left: this.alarms });
    return true;
  }

  addCulprit(id, why) { this.culprits.push({ id, why }); this.blame.set(id, (this.blame.get(id) ?? 0) + 1); }

  // The call and the lighthouse have no alarms.
  get risky() { return this.scene !== 'call' && this.scene !== 'lighthouse'; }

  // ---------- Time ----------
  update(dt) {
    if (!this.scene || this.phase === 'over') return;
    this.time += dt;
    if (this.phase === 'play') { this.playFor(dt); return; }
    this.left -= dt;
    if (this.left > 0) return;
    if (this.phase === 'intro') this.play();
    else if (this.phase === 'footage') {
      if (this.alarms > 0) this.getSteady(); else this.caught('alarms');
    } else if (this.phase === 'mugshots') this.start(this.scene);
    else if (this.phase === 'steady') this.play();
    else if (this.phase === 'clear') this.next();
  }

  getSteady() { this.phase = 'steady'; this.left = this.s.steady; this.light = 'green'; this.on('steady', {}); }
  caught(why) { this.phase = 'mugshots'; this.left = this.s.mugshots; this.on('caught', { why }); }

  playFor(dt) {
    for (const t of this.crew.values()) if (t.level === 'gentle' && this.time - t.heard > QUIET) { t.level = 'still'; t.moved = this.time; }
    const list = this.active();
    if (this.scene === 'call') {
      const waitingFor = [...this.crew.values()].filter((t) => !t.here).length;
      if (list.length && (!waitingFor || this.time - this.firstReady > this.s.call.wait)) this.clear();
      return;
    }
    if (!list.length) return; // everyone dropped out: wait for them
    if (this.scene === 'hall') this.changeLight();
    if (this.phase !== 'play') return;

    if (this.scene === 'vault') {
      if (list.every(([, t]) => t.level === 'gentle' || this.time - t.moved < LINGER)) this.lift = Math.min(1, this.lift + dt / this.s.vault.lift);
      if (this.lift >= 1) this.clear();
      return;
    }
    if (this.scene === 'lighthouse') {
      const calm = list.every(([, t]) => t.level === 'still' && this.time - t.stirred >= LINGER);
      const { hold } = this.s.lighthouse;
      this.hold = Math.max(0, Math.min(1, this.hold + (calm ? dt : -dt * 0.6) / hold));
      if (this.hold >= 1) this.clear();
      return;
    }
    const cross = this.s[this.scene].creep;
    for (const [id, t] of list) {
      if (t.safe || t.level !== 'gentle' || this.light === 'red') continue;
      t.progress = Math.min(1, t.progress + dt / cross);
      if (t.progress >= 1) { t.safe = true; this.on('safe', { id }); }
    }
    if (list.every(([, t]) => t.safe)) { this.clear(); return; }
    if (this.clock !== null) {
      this.clock = Math.max(0, this.clock - dt);
      if (this.clock === 0) this.caught('time');
    }
  }

  changeLight() {
    const { green, red, warn } = this.s.hall;
    if (this.light === 'green' && !this.warned && this.time >= this.nextLight - warn) { this.warned = true; this.on('warn', { in: warn }); }
    if (this.time < this.nextLight) return;
    this.light = this.light === 'green' ? 'red' : 'green';
    this.warned = false;
    this.nextLight = this.time + this.between(this.light === 'red' ? red : green);
    this.on('light', { light: this.light });
  }

  // How far the whole crew is, from 0 to 1.
  get progress() {
    const list = this.active();
    if (this.scene === 'vault') return this.lift;
    if (this.scene === 'lighthouse') return this.hold;
    return list.length ? list.reduce((n, [, t]) => n + t.progress, 0) / list.length : 0;
  }
}
