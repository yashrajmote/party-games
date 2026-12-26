// The phone during Laser Heist. It feels how you move, decides whether that set off the alarm,
// and shows one big color and one word. The TV runs the story and tells it what is going on.
import { Calibration, CALIBRATE, Judge, Motion } from './shared/heist/motion.js';
import { SETTINGS } from './shared/heist/settings.js';
import { createPhoneSound } from './sound.js';

const $ = (sel) => document.querySelector(sel);
const sound = createPhoneSound();
// The part of the address after # never leaves this phone: a private ticket, and the way back to the lobby.
const [ticket = '', home = ''] = location.hash.slice(1).split('~').map(decodeURIComponent);
const here = location.hostname === 'localhost'; // testing on the Mac, where there is no sensor
const KEEP = `heist-${ticket.slice(0, 12)}`;

let settings = { still: SETTINGS.still, jolt: SETTINGS.jolt, tilt: SETTINGS.tilt, grace: SETTINGS.grace };
let state = { scene: null, phase: 'waiting' }; // the last news from the TV
let step = 'tap'; // 'tap', 'wait', 'ring', 'fit' or 'in'
let calibration = null, limits = null, lastEvent = 0, lastSent = 0, lastLevel = null, turn = null, nervous = 0;
const motion = new Motion(settings), judge = new Judge(motion, settings);

function show(name) { for (const s of document.querySelectorAll('section')) s.classList.toggle('on', s.id === `s-${name}`); }
function banner(text) { $('#banner').hidden = !text; $('#banner').textContent = text ?? ''; }
function room(name) { if (document.body.dataset.room !== name) document.body.dataset.room = name; }
function words(word, hint = '') { if ($('#word').textContent !== word) $('#word').textContent = word; if ($('#hint').textContent !== hint) $('#hint').textContent = hint; }
const send = (data) => socket.emit('move', data);
const goHome = () => { if (/^http:\/\//.test(home)) location.replace(home); else end('All done', 'Scan the code on the TV to go back to the lobby.', false); };
$('#home').onclick = goHome;
let sure = null;
$('#quit').onclick = () => { // only the host sees this, and it takes two taps
  if (sure) { send({ type: 'quit' }); return; }
  $('#quit').textContent = 'Tap again to end the game';
  sure = setTimeout(() => { sure = null; $('#quit').textContent = 'End game'; }, 2500);
};
function end(title, text, button = true) { room(''); sound.heartbeat(null); show('end'); $('#end-title').textContent = title; $('#end-text').textContent = text; $('#home').hidden = !button || !home; }

// ---------- 1. Gloves on: motion, sound and a screen that stays awake all need one tap ----------
async function askForMotion() {
  if (typeof DeviceMotionEvent === 'undefined') return 'none';
  if (typeof DeviceMotionEvent.requestPermission !== 'function') return 'granted';
  try { return await DeviceMotionEvent.requestPermission(); } catch { return 'denied'; }
}
let lock = null;
async function stayAwake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { /* older phones: the screen may dim */ } }

$('#tap').onclick = async () => {
  const error = $('#s-tap .error');
  error.textContent = '';
  const unlocking = sound.unlock(); // both must start inside the tap
  const allowed = here ? 'granted' : await askForMotion();
  await Promise.race([unlocking.catch(() => {}), new Promise((done) => { setTimeout(done, 1500); })]); // some phones never answer
  if (allowed === 'denied') { error.textContent = 'Motion is turned off for this page. Close this tab, scan the TV code again, and tap Allow.'; return; }
  if (here) (await import('./pretend.js')).start(onMotion); else addEventListener('devicemotion', (e) => onMotion(performance.now() / 1000, e.acceleration, e.accelerationIncludingGravity));
  const since = lastEvent;
  await new Promise((done) => { setTimeout(done, 900); });
  if (lastEvent === since) { error.textContent = 'This phone is not sharing its movement. Try Safari on iPhone, or Chrome on Android.'; return; }
  stayAwake();
  sound.play('click');
  sound.loadVoices();
  step = 'wait';
  send({ type: 'gloves' });
  try { limits = JSON.parse(sessionStorage.getItem(KEEP)); } catch { /* private mode */ }
  if (limits?.flat) { motion.limits = { ...limits, flat: undefined }; motion.flat = limits.flat; getIn(); } // the page was reloaded during the game
  react();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (step === 'in') send({ type: 'level', level: 'still' }); return; }
  sound.wake();
  if (step !== 'tap') stayAwake();
  if (judge.on) judge.watch(true); // picking the phone back up isn't a jolt
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ---------- 2. The call ----------
$('#answer').onclick = () => { sound.ringing(false); sound.play('click'); send({ type: 'answered' }); fit(); };
function startRinging() {
  if (step === 'ring') return;
  step = 'ring';
  show('ring');
  $('#s-ring').classList.add('ringing');
  $('#ring-note').textContent = 'Your phone is ringing.';
  $('#answer').hidden = false;
  sound.ringing(true);
}

// ---------- 3. Two seconds still, five seconds creeping ----------
function fit() {
  step = 'fit';
  calibration = new Calibration(motion, settings);
  motion.limits = { ...settings };
  show('fit'); room('');
}
let ticked = null;
function drawFit() {
  const { step: part, left, hint } = calibration, whole = CALIBRATE[part];
  $('#dial').style.strokeDashoffset = left / whole;
  const count = Math.ceil(left);
  $('#fit-count').textContent = count;
  if (ticked !== part + count) { ticked = part + count; sound.play('tick'); }
  $('#fit-title').textContent = part === 'still' ? 'Hold it flat' : 'Now creep';
  $('#fit-text').textContent = part === 'still'
    ? (hint === 'flat' ? 'Lay it on your palm like a tray, screen up.' : 'Like a tray of very full glasses. Stay still.')
    : (hint === 'more' ? "I couldn't feel you move. Take slow, soft steps." : 'Take slow, soft steps. If you run out of floor, turn around.');
}
function getIn() {
  step = 'in';
  calibration = null;
  if (socket.connected) send({ type: 'ready' });
  react();
}

// ---------- 4. Every movement reading ----------
function onMotion(time, moving, all) {
  if (!all || all.x === null) return;
  const dt = lastEvent ? Math.min(0.1, time - lastEvent) : 0;
  lastEvent = time;
  const reading = motion.push(time, moving, all);
  if (step === 'fit') {
    const done = calibration.push(dt, reading);
    if (done?.ok) {
      motion.limits = done.limits;
      try { sessionStorage.setItem(KEEP, JSON.stringify({ ...done.limits, flat: motion.flat })); } catch { /* private mode */ }
      sound.play('ready');
      getIn();
    } else drawFit();
  }
  if (step === 'tap') return;
  if (state.scene === 'check') sendSample(time, reading);
  if (step !== 'in') return;

  const why = judge.check(time, reading);
  if (why) {
    send({ type: 'alarm', why });
    sound.play('alarm');
    navigator.vibrate?.(300); // safe now, because movement has stopped counting
    state = { ...state, phase: 'footage', mine: true }; // don't wait for the TV to say so
    react();
  }
  if (reading.level !== lastLevel || time - lastSent > 0.5) { lastLevel = reading.level; lastSent = time; send({ type: 'level', level: reading.level }); }
  nervous += (Math.min(1, reading.power / motion.limits.jolt) - nervous) * Math.min(1, dt * 4);
  draw(reading);
}
let sampled = 0;
function sendSample(time, { movement, power, tilt, level }) {
  if (time - sampled < 0.08) return;
  sampled = time;
  const { x, y, z } = motion.gravity;
  const face = z < 0 ? -1 : 1; // iPhones and Androids point their axes opposite ways
  socket.volatile.emit('move', { type: 'sample', movement, power, tilt, level, down: [x * face, y * face, z * face], limits: { still: motion.limits.still, jolt: motion.limits.jolt } });
}

// ---------- 5. What you see ----------
const CHAPTERS = { call: 'The call', check: 'Phone check', gallery: 'I  ·  The Gallery', hall: 'II  ·  The Laser Hall', vault: 'III  ·  The Vault', escape: 'IV  ·  The Escape', lighthouse: 'V  ·  The Lighthouse' };
const playing = () => state.phase === 'play' && !state.waiting;
function slide() { // the bubble, or the diamond, slides toward the low side and reaches the rim at the alarm angle
  const g = motion.gravity;
  if (!g) return;
  const flip = g.z || 1, turnBy = (-(screen.orientation?.angle ?? 0) * Math.PI) / 180;
  const px = -g.x / flip, py = g.y / flip, x = px * Math.cos(turnBy) - py * Math.sin(turnBy), y = px * Math.sin(turnBy) + py * Math.cos(turnBy);
  const lean = Math.hypot(x, y), rim = Math.tan((motion.limits.tilt * Math.PI) / 180), far = Math.min(1, lean / rim) * $('#tray').clientWidth * 0.4;
  for (const [name, v] of [['--x', x], ['--y', y]]) $('#tray').style.setProperty(name, `${lean ? (v / lean) * far : 0}px`);
}
function draw({ level, power, tilt }) {
  if (step !== 'in') return;
  slide();
  if (!playing()) return;
  const { jolt, tilt: steep } = motion.limits, red = state.light === 'red';
  if (state.safe) { room('gentle'); words('Safe!', 'You made it. Relax while the others catch up.'); return; }
  if (state.scene === 'lighthouse') { room(level === 'still' ? 'still' : 'close'); words(level === 'still' ? 'Hold still' : 'Too much', level === 'still' ? 'Let the light build.' : 'Settle, and the light comes back.'); return; }
  if (state.scene === 'check') { room(level); words(level === 'still' ? 'Still' : 'Gentle', `Tilt ${Math.round(tilt)}°`); return; }
  if (red) { room('freeze'); words('Freeze!', "Don't move a muscle."); return; }
  if (tilt > steep * 0.7) { room('close'); words('Level it!', 'Keep the phone flat.'); return; }
  if (power > jolt * 0.72) { room('close'); words('Easy!', 'Softer than that.'); return; }
  room(level);
  if (state.scene === 'vault') words(level === 'gentle' ? 'Lifting' : 'Lift', level === 'gentle' ? 'Keep it slow. Stay together.' : 'Raise your phone, slowly.');
  else words(level === 'gentle' ? 'Creeping' : 'Still', state.carrier ? 'You have the diamond. Keep it level.' : level === 'gentle' ? '' : 'Move gently to go forward.');
}

// Something changed: on the TV, or here.
function react() {
  if (step === 'tap') return;
  const { scene, phase } = state;
  $('#tray').classList.toggle('carrying', Boolean(state.carrier));
  $('#chapter').textContent = CHAPTERS[scene] ?? '';
  $('#diamond').toggleAttribute('hidden', !state.carrier);
  $('#quit').hidden = !state.host || playing();
  if (step === 'wait') {
    if (scene === null) { show('ring'); return; }
    if (scene === 'call') startRinging(); else fit(); // the phone check and late arrivals skip the call
    return;
  }
  if (step !== 'in') return;
  show('play');
  // Movement only counts while the TV says so. "turn" changes each time play starts again.
  const live = playing() && !state.safe && !['call', 'lighthouse', 'check'].includes(scene);
  if (!live) { judge.watch(false); turn = null; } else if (turn !== state.turn) { turn = state.turn; judge.grace = settings.grace; judge.watch(true); }
  if (live) judge.light(state.light, performance.now() / 1000);
  sound.heartbeat(live ? 58 + nervous * 70 + (state.light === 'red' ? 45 : 0) + (scene === 'escape' ? 30 : 0) : null);
  if (playing()) return;
  if (phase === 'footage') { room('alarm'); if (state.mine) words('That was you!', 'Smile for the camera.'); else words('Alarm!', 'Freeze. Someone set it off.'); return; }
  if (phase === 'mugshots') { room('alarm'); words('Caught!', 'Same room again in a moment.'); return; }
  if (phase === 'steady') { room('still'); words('Steady...', 'Hold it flat. We go again in a moment.'); return; }
  room('');
  if (state.waiting) words("You're in", 'You join at the next scene.');
  else if (phase === 'clear') words('Nice work', scene === 'call' ? 'The van is here.' : 'Everyone made it.');
  else if (phase === 'over') words('Goodnight, thieves', 'The village is home.');
  else words(state.carrier ? 'You have it!' : "You're in", state.carrier ? 'Keep the diamond level.' : 'Hold it flat and watch the TV.');
}
setInterval(() => { if (judge.on) react(); }, 700); // keeps the heartbeat in step with your nerves

// ---------- 6. The TV ----------
const socket = io({ auth: { ticket }, autoConnect: false, transports: ['websocket', 'polling'], reconnectionDelayMax: 2000 });
socket.on('cue', (cue) => {
  if (cue.settings) { settings = { ...settings, ...cue.settings }; if (cue.fresh && step === 'in') motion.limits = { ...settings }; }
  if (cue.roll) callIn();
  if (cue.state) {
    const before = state;
    state = cue.state;
    if (state.safe && !before.safe && state.phase === 'play') sound.play('safe');
    if (state.carrier && !before.carrier) sound.play('shine');
    react();
  }
  if (cue.say) sound.say(cue.say);
  if (cue.play) sound.play(cue.play);
  if (cue.home) goHome();
});
// The TV may have started a new game while we were connected, so tell it how far along we are.
function callIn() { if (step === 'in') send({ type: 'ready' }); else if (step !== 'tap') send({ type: 'gloves' }); }
socket.on('connect', () => { banner(''); callIn(); });
socket.on('are-you-there', (cb) => cb());
socket.on('replaced', () => { socket.disconnect(); end('Opened twice', 'Laser Heist is open in another tab. Close this one.', false); });
socket.on('disconnect', (why) => { sound.ringing(false); judge.watch(false); turn = null; sound.heartbeat(null); if (why === 'io server disconnect') goHome(); else banner('Reconnecting...'); });
socket.on('connect_error', (err) => {
  if (err.message === 'no ticket') { socket.disconnect(); end('This heist is over', 'Head back to the lobby for the next one.'); } else banner('Reconnecting...');
});

if (ticket) { show('tap'); socket.connect(); } else end('Not so fast', 'Scan the code on the TV to join.', false);
if (here) window.heist = { motion, judge, sound, get state() { return state; }, get step() { return step; } }; // for checking things from the console
