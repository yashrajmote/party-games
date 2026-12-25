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
  show('name');
  return undefined;
};

// ---------- 2. Name ----------
// Pictures of friends, from the friends folder. Their file names are never shown.
async function chooseFace() {
  show('face');
  const res = await ask('check-room', { code });
  if (res.ok) showFriends(res.friends);
}
function showFriends(names) {
  $('#friends-box').hidden = names.length === 0;
  $('#friends').replaceChildren(...names.map((name, i) => {
    const b = document.createElement('button');
    const img = new Image();
    img.src = `/friend-photo/${encodeURIComponent(name)}?room=${encodeURIComponent(code)}`;
    img.alt = `Picture ${i + 1}`;
    b.append(img);
    b.onclick = async () => {
      openLook();
      const res = await ask('use-friend', { name });
      if (!res.ok) { await chooseFace(); showError(res.error); }
      if (res.look) hairTouched = true; // this picture already has a saved look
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
  if (!me) {
    if (await join($('#name').value)) { document.activeElement?.blur(); chooseFace(); }
    return;
  }
  // Changing your name later.
  if (!$('#name').value.trim()) { showError('Please type a name.'); return; }
  const res = await ask('join', { token: save.read().token, code, name: $('#name').value });
  if (!res.ok) { showError(res.error); return; }
  setMe(res.player);
  document.activeElement?.blur();
  show('look');
};
$('#name').onkeydown = (e) => { if (e.key === 'Enter') $('#name-btn').click(); };

// ---------- 3. Selfie ----------
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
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
    if (expression === 'normal') await chooseFace();
    showError(res.error);
  } catch {
    if (expression === 'normal') await chooseFace();
    showError('That photo could not be opened. Try another.');
  }
}
$('#selfie').onchange = (e) => sendPhoto(e.target, 'normal');
$('#library').onchange = (e) => sendPhoto(e.target, 'normal');
$('#shock').onchange = (e) => sendPhoto(e.target, 'shocked');

// ---------- 4. Look ----------
const previewImg = $('#preview img');
let previewTimer;
let photoGlasses = false; // the TV spotted glasses in the photo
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
socket.on('preview', ({ expression, image, found, hairGuess, glasses }) => {
  photoGlasses = glasses;
  markHair();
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
  $('#glasses').setAttribute('aria-pressed', me?.hair.glasses ?? photoGlasses);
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
$('#glasses').onclick = () => sendHair({ glasses: !(me.hair.glasses ?? photoGlasses) });
$('#retake').onclick = () => chooseFace();
$('#rename').onclick = () => { $('#name').value = me.name; show('name'); };
$('#use').onclick = () => { socket.emit('ready', true); show('play'); };

// ---------- 5. Controller ----------
// Each game can name the two buttons in its own way.
const GAMES = {
  boats: { name: 'Fight', pads: [['Spin', 'hold'], ['Dash', 'hold, then let go']] },
  race: { name: 'Race', pads: [['Up', 'hold to steer up the TV'], ['Down', 'hold to steer down the TV']] },
  heist: { name: 'Laser Heist', pads: [['Spin', 'hold'], ['Dash', 'hold, then let go']] },
  check: { name: 'Phone check', pads: [['Spin', 'hold'], ['Dash', 'hold, then let go']] },
};
$('#edit').onclick = () => (me.faces.length ? show('look') : chooseFace());
let sureTimer;
$('#mode').onclick = async () => {
  if (!(me.mode in GAMES)) return socket.emit('mode', me.mode === 'test' ? 'lobby' : 'test');
  // Ending a game takes two taps, so nobody does it by accident.
  if ($('#mode').dataset.sure) { clearTimeout(sureTimer); delete $('#mode').dataset.sure; return socket.emit('mode', 'lobby'); }
  $('#mode').dataset.sure = 'yes';
  $('#mode').textContent = 'Tap again to end';
  sureTimer = setTimeout(() => { delete $('#mode').dataset.sure; if (me) setMe(me); }, 2500);
  return undefined;
};
const picks = [...document.querySelectorAll('.pick')];
for (const b of picks) b.onclick = () => socket.emit('pick', b.dataset.game);
$('#go').onclick = async () => {
  if (me.picked === 'heist') $('#news').textContent = 'Opening a secure line. This takes a few seconds.';
  const res = await ask('mode', me.picked);
  if (!res.ok) { $('#news').textContent = res.error; }
};
$('#to-lobby').onclick = () => socket.emit('mode', 'lobby');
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
function setMe(news) {
  // The reply to joining doesn't say which game is picked. The news that follows does.
  const player = me = { picked: me?.picked ?? 'boats', ...news };
  document.documentElement.style.setProperty('--me', player.color);
  $('#me').textContent = player.name;
  if (!$('#mode').dataset.sure) $('#mode').textContent = player.mode in GAMES ? 'End game' : player.mode === 'test' ? 'Back to lobby' : 'Test screen';
  const { game } = player, playing = player.mode in GAMES, finished = game?.phase === 'final';
  $('#edit').hidden = playing;
  $('#mode').hidden = !player.host || finished;
  $('#host-row').hidden = !player.host || !(player.mode === 'lobby' || finished);
  $('#to-lobby').hidden = !finished;
  for (const b of picks) b.setAttribute('aria-pressed', b.dataset.game === player.picked);
  $('#go').textContent = finished && player.picked === player.mode ? 'Play again' : `Start ${GAMES[player.picked].name}`;
  $('#go').disabled = !player.canStart;
  pads.forEach((pad, i) => { const [title, hint] = (GAMES[player.mode] ?? GAMES.boats).pads[i]; pad.querySelector('b').textContent = title; pad.querySelector('small').textContent = hint; });
  $('#s-play').classList.toggle('race', player.mode === 'race');
  $('#news').textContent = newsFor(player);
  $('#s-play').classList.toggle('sunk', playing && Boolean(game) && !game.afloat && !(player.mode === 'race' && game.phase === 'over'));
  markHair();
}
// One short line about what is going on, just for this player.
function newsFor({ mode, host, canStart, game, picked }) {
  if (mode === 'test') return 'Test screen: press the buttons and watch the TV';
  if (!(mode in GAMES)) return host ? (canStart ? 'Everyone in? Pick a game.' : 'You need one more player to start.') : `Next up: ${GAMES[picked].name}. Try the buttons while you wait.`;
  if (mode === 'heist' || mode === 'check') return 'Moving your phone to the secure page...';
  if (!game) return 'Get ready!';
  if (game.phase === 'final') return game.won ? 'You are the champion!' : 'Good game!';
  if (!game.playing) return `You join in the next ${mode === 'race' ? 'race' : 'round'}`;
  if (mode === 'race') return raceNews(game);
  if (game.phase === 'over') return game.won ? 'You won the round!' : `Rounds won: ${game.wins} of ${game.need}`;
  if (!game.afloat) return 'Splash! You are out. Tap a face to heckle.';
  if (game.phase === 'ready') return `Round ${game.round}. Get ready!`;
  return `Stay in the pool! Rounds won: ${game.wins} of ${game.need}`;
}
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
function raceNews({ phase, round, need, place, wins }) {
  if (phase === 'ready') return `${round === need ? 'Final race: double points!' : `Race ${round} of ${need}.`} Tap Up or Down to find your boat.`;
  if (place) return `You came ${nth(place)}! ${phase !== 'over' ? 'Tap a face to heckle.' : round === need ? 'Who won it all? Watch the TV!' : `${wins} points so far`}`;
  return 'Go! Dodge everything!';
}
// iPhones don't let web pages vibrate, so a hit also shakes and flashes the buttons.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
socket.on('buzz', (ms) => {
  navigator.vibrate?.(ms);
  const far = calm.matches ? 0 : 5 + ms / 18, at = (x, y, light) => ({ transform: `translate(${x * far}px, ${y * far}px)`, filter: `brightness(${light})` });
  $('#pads').animate?.([at(0, 0, 1), at(-1, 0.4, 1.7), at(0.9, -0.5, 1.5), at(-0.5, 0.3, 1.2), at(0, 0, 1)], { duration: 200 + ms, easing: 'ease-out' });
});
// Games that use movement happen on a secure page, which brings the phone back here afterward.
let leaving = false;
function goToSecurePage({ door, ready }) {
  if (!door || !ready || leaving) return;
  leaving = true;
  letGo();
  location.href = `${door}~${encodeURIComponent(`${location.origin}/controller`)}`; // so it can find its way back
}
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); }); // came back with the Back button
socket.on('you', (player) => {
  setMe(player);
  if (screen === 'play') banner(player.tv ? '' : 'Waiting for the TV page on the Mac');
  goToSecurePage(player);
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
      code = res.room;
      setMe(res.player);
      // Come back to where you were. After a full reload, skip finished steps.
      if (!screen || screen === 'join') { if (res.player.ready) show('play'); else chooseFace(); }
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
