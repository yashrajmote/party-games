import { EMOTES, HAIR_COLORS, HAIR_STYLES } from '/shared/options.js';

const $ = (sel) => document.querySelector(sel);
const params = new URLSearchParams(location.search);
// Add ?phone=2 to the address to test several pretend phones in one browser.
const SAVE = `party-player-${params.get('phone') ?? 'me'}`;

const save = {
  read() { try { return JSON.parse(localStorage.getItem(SAVE)) ?? {}; } catch { return {}; } },
  write(data) { try { localStorage.setItem(SAVE, JSON.stringify(data)); } catch { /* private mode */ } },
};

let code = (params.get('room') ?? '').toUpperCase();
let me = null;
let screen = '';
let hairTouched = false; // once you choose hair, we stop guessing it
const socket = io({ transports: ['websocket', 'polling'] });
const ask = (event, data) => new Promise((done) => {
  socket.timeout(12000).emit(event, data, (err, res) => {
    done(err ? { ok: false, error: 'No answer from the Mac. Check your Wi-Fi.' } : res);
  });
});

function show(name) {
  screen = name;
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === `s-${name}`);
  showError('');
}
function showError(text) {
  const box = $(`#s-${screen} .error`);
  if (box) box.textContent = text ?? '';
}
function banner(text) {
  $('#banner').hidden = !text;
  $('#banner').textContent = text ?? '';
}

// ---------- 1. Join ----------
$('#code').value = code;
$('#code-field').hidden = Boolean(code);

// iPhones only allow tilt and shake on secure pages, and only after a tap.
async function askForMotion() {
  if (!window.isSecureContext) return 'later';
  if (typeof DeviceMotionEvent === 'undefined') return 'none';
  if (typeof DeviceMotionEvent.requestPermission !== 'function') return 'granted';
  try { return await DeviceMotionEvent.requestPermission(); } catch { return 'denied'; }
}

$('#join-btn').onclick = async () => {
  await askForMotion();
  code = $('#code').value.trim().toUpperCase();
  const res = await ask('check-room', { code });
  if (!res.ok) { $('#code-field').hidden = false; return showError(res.error); }
  showFriends(res.friends);
  show('name');
  return undefined;
};

// ---------- 2. Name ----------
function showFriends(names) {
  $('#friends-box').hidden = names.length === 0;
  $('#friends').replaceChildren(...names.map((name) => {
    const b = document.createElement('button');
    const img = new Image();
    img.src = `/friend-photo/${encodeURIComponent(name)}?room=${encodeURIComponent(code)}`;
    img.alt = '';
    b.append(img, name);
    b.onclick = async () => {
      if (!(await join(name))) return;
      openLook();
      const res = await ask('use-friend', { name });
      if (!res.ok) { show('face'); showError(res.error); }
    };
    return b;
  }));
}

async function join(name) {
  const res = await ask('join', { code, name });
  if (!res.ok) { showError(res.error); return false; }
  save.write({ token: res.token });
  setMe(res.player);
  return true;
}
$('#name-btn').onclick = async () => {
  if (await join($('#name').value)) { document.activeElement?.blur(); show('face'); }
};
$('#name').onkeydown = (e) => { if (e.key === 'Enter') $('#name-btn').click(); };

// ---------- 3. Selfie ----------
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((done) => { c.toBlob(done, 'image/jpeg', 0.88); });
    return await blob.arrayBuffer();
  } finally { URL.revokeObjectURL(url); }
}

async function sendPhoto(input, expression) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (expression === 'normal') openLook();
  try {
    const res = await ask('selfie', { expression, bytes: await shrinkPhoto(file) });
    if (res.ok) return;
    if (expression === 'normal') show('face');
    showError(res.error);
  } catch {
    if (expression === 'normal') show('face');
    showError('That photo could not be opened. Try another.');
  }
}
$('#selfie').onchange = (e) => sendPhoto(e.target, 'normal');
$('#library').onchange = (e) => sendPhoto(e.target, 'normal');
$('#shock').onchange = (e) => sendPhoto(e.target, 'shocked');

// ---------- 4. Look ----------
const previewImg = $('#preview img');
let previewTimer;
function openLook() {
  hairTouched = false;
  previewImg.hidden = true;
  $('#preview .spinner').hidden = false;
  $('#no-face').hidden = true;
  $('#use').disabled = true;
  $('#shock-label span').textContent = 'Add shocked face';
  show('look');
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    if (previewImg.hidden) showError('The TV has not answered. Is the TV page open on the Mac?');
  }, 12000);
}
socket.on('preview', ({ expression, image, found, hairGuess }) => {
  if (expression === 'shocked') $('#shock-label span').textContent = 'Shocked face added';
  if (expression === 'normal') {
    $('#no-face').hidden = found;
    if (hairGuess && !hairTouched) sendHair({ color: hairGuess });
  }
  URL.revokeObjectURL(previewImg.src);
  previewImg.src = URL.createObjectURL(new Blob([image], { type: 'image/png' }));
  previewImg.hidden = false;
  $('#preview .spinner').hidden = true;
  $('#use').disabled = false;
  if (screen === 'look') showError('');
});

function sendHair(change) {
  me.hair = { ...me.hair, ...change };
  markHair();
  socket.emit('hair', me.hair);
}
function markHair() {
  for (const b of $('#hair-styles').children) b.setAttribute('aria-pressed', b.dataset.id === me?.hair.style);
  for (const b of $('#hair-colors').children) b.setAttribute('aria-pressed', b.dataset.id === me?.hair.color);
}
$('#hair-styles').append(...HAIR_STYLES.map((h) => {
  const b = document.createElement('button');
  b.dataset.id = h.id;
  b.textContent = h.label;
  b.onclick = () => sendHair({ style: h.id });
  return b;
}));
$('#hair-colors').append(...HAIR_COLORS.map((h) => {
  const b = document.createElement('button');
  b.dataset.id = h.id;
  b.style.background = h.hex;
  b.setAttribute('aria-label', h.id);
  b.onclick = () => { hairTouched = true; sendHair({ color: h.id }); };
  return b;
}));
$('#retake').onclick = () => show('face');
$('#use').onclick = () => { socket.emit('ready', true); show('play'); };

// ---------- 5. Controller ----------
$('#edit').onclick = () => show(me.faces.length ? 'look' : 'face');
$('#mode').onclick = () => socket.emit('mode', me.mode === 'test' ? 'lobby' : 'test');
$('#emotes').append(...EMOTES.map((e) => {
  const b = document.createElement('button');
  b.textContent = e.icon;
  b.setAttribute('aria-label', e.label);
  b.onclick = () => { socket.emit('emote', e.id); navigator.vibrate?.(15); };
  return b;
}));

const pads = [...document.querySelectorAll('.pad')];
function press(pad, down) {
  if (pad.classList.contains('down') === down) return;
  pad.classList.toggle('down', down);
  socket.emit('button', { button: pad.dataset.button, down });
  if (down) navigator.vibrate?.(20);
}
for (const pad of pads) {
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { pad.setPointerCapture(e.pointerId); } catch { /* the finger already left */ }
    press(pad, true);
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(end, () => press(pad, false));
}
const letGo = () => pads.forEach((p) => press(p, false));
window.addEventListener('blur', letGo);
document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault()); // no pinch zoom
document.addEventListener('dblclick', (e) => e.preventDefault());

// ---------- Connection ----------
function setMe(player) {
  me = player;
  document.documentElement.style.setProperty('--me', player.color);
  $('#me').textContent = player.name;
  $('#mode').hidden = !player.host;
  $('#mode').textContent = player.mode === 'test' ? 'Back to lobby' : 'Test screen';
  markHair();
}
socket.on('you', (player) => {
  setMe(player);
  if (screen === 'play') banner(player.tv ? '' : 'Waiting for the TV page on the Mac');
});
socket.on('are-you-there', (cb) => cb());
socket.on('replaced', () => {
  socket.disconnect();
  banner('You are playing from another tab. Close it, then reload this page.');
});

socket.on('connect', async () => {
  banner('');
  pads.forEach((p) => p.classList.remove('down'));
  const { token } = save.read();
  if (token) {
    const res = await ask('join', { token, code });
    if (res.ok && res.returning) {
      setMe(res.player);
      // Come back to where you were. After a full reload, skip finished steps.
      if (!screen || screen === 'join') show(res.player.ready ? 'play' : 'face');
      return;
    }
    save.write({});
    if (res.ok) { socket.emit('leave'); }
    me = null;
    show('join');
    return;
  }
  if (!screen) show('join');
});
socket.on('disconnect', () => { if (screen) banner('Reconnecting...'); });
socket.on('connect_error', () => { if (!screen) show('join'); banner('Cannot reach the Mac. Are you on the same Wi-Fi?'); });
