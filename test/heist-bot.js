// A pretend player for Laser Heist. It uses the same motion code as a real phone, fed with made-up movement.
import { io } from 'socket.io-client';
import { Calibration, Judge, Motion } from '../public/shared/heist/motion.js';
import { PretendPhone, RATE } from '../public/shared/heist/pretend.js';
import { SETTINGS } from '../public/shared/heist/settings.js';

const now = () => performance.now() / 1000;

// slips: how often it makes mistakes. 0 is perfect, 1 is normal, 4 is hopeless.
// Resolves when the game ends and it's time to go back to the lobby.
export function playHeist(link, { seed = 1, slips = 1, answerIn = 2 } = {}) {
  const [url, hash] = link.split('/#'), [ticket] = hash.split('~');
  const phone = new PretendPhone({ iphone: seed % 2 === 0, seed: seed * 991 }), motion = new Motion(SETTINGS), judge = new Judge(motion, SETTINGS), { random } = phone;
  const s = io(url, { auth: { ticket }, transports: ['websocket'], forceNew: true });
  const send = (data) => s.emit('move', data);
  let state = {}, step = 'wait', calibration = null, turn = null, last = null, sent = 0, stopAt = Infinity, startAt = 0, slipAt = 0;
  phone.time = now();
  s.on('are-you-there', (cb) => setTimeout(cb, 5 + random() * 40));

  function react() {
    if (step === 'wait' && state.scene) { step = 'ringing'; send({ type: 'gloves' }); setTimeout(() => { send({ type: 'answered' }); step = 'fit'; calibration = new Calibration(motion, SETTINGS); }, (state.scene === 'call' ? answerIn * 1000 : 200)); }
    if (step !== 'in') return;
    const live = state.phase === 'play' && !state.waiting && !state.safe && !['call', 'lighthouse', 'check'].includes(state.scene);
    if (!live) { judge.watch(false); turn = null; } else if (turn !== state.turn) { turn = state.turn; judge.watch(true); startAt = now() + 0.2 + random() * 0.6; stopAt = Infinity; slipAt = now() + (20 + random() * 160) / Math.max(0.001, slips); }
    if (!live) return;
    if (state.light === 'red' && judge.red === null) stopAt = now() + (random() < 0.035 * slips ? 1.4 : 0.2 + random() * 0.3);
    if (state.light !== 'red' && judge.red !== null) { startAt = now() + 0.2 + random() * 0.5; stopAt = Infinity; }
    judge.light(state.light, now());
  }
  s.on('cue', (cue) => {
    if (cue.roll && step === 'in') send({ type: 'ready' });
    if (cue.state) { state = cue.state; react(); }
    if (cue.home) s.disconnect();
  });
  s.on('connect', () => { if (step === 'in') send({ type: 'ready' }); });

  const timer = setInterval(() => {
    for (let i = 0; i < 30 && phone.time + RATE <= now(); i++) {
      const t = phone.time, live = judge.on;
      let doing = 'still';
      if (step === 'fit') doing = calibration.step === 'creep' ? 'creep' : 'still';
      else if (step === 'in' && live && t >= startAt && t < stopAt) doing = 'creep';
      else if (step === 'in' && state.scene === 'check') doing = Math.floor(t / 4 + seed) % 2 ? 'creep' : 'still';
      if (state.scene === 'check') phone.lean = Math.sin(t * 0.7 + seed) * 18;
      if (live && t > slipAt) { phone.jolt(13); slipAt = Infinity; }
      const reading = motion.push(...phone.read(doing));
      if (step === 'fit') { const done = calibration.push(RATE, reading); if (done?.ok) { motion.limits = done.limits; step = 'in'; send({ type: 'ready' }); react(); } continue; }
      if (step !== 'in') continue;
      const why = judge.check(phone.time, reading);
      if (why) send({ type: 'alarm', why });
      if (reading.level !== last || phone.time - sent > 0.5) { last = reading.level; sent = phone.time; send({ type: 'level', level: last }); }
      if (state.scene === 'check' && Math.random() < 0.2) { const { x, y, z } = motion.gravity, f = z < 0 ? -1 : 1; send({ type: 'sample', ...reading, down: [x * f, y * f, z * f], limits: motion.limits }); }
    }
    if (now() - phone.time > 1) phone.time = now();
  }, 16);
  return new Promise((done) => { const stop = () => { clearInterval(timer); s.disconnect(); done(); }; s.on('disconnect', (why) => { if (why.startsWith('io ')) stop(); }); s.on('connect_error', (err) => { if (err.message === 'no ticket') stop(); }); });
}
