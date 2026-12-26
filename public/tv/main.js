// The TV page: connects to the server, builds the 3D world, and runs it.
import * as THREE from 'three';
import { buildFace } from './character/faceMesh.js';
import { findFace, warmUp } from './character/faceFinder.js';
import { quality } from './character/head.js';
import { takePortrait } from './character/portrait.js';
import { createEffects } from './engine/effects.js';
import { createHud } from './engine/hud.js';
import { createPhysics } from './engine/physics.js';
import { createSound } from './engine/sound.js';
import { HEIGHT, WIDTH, createStage } from './engine/stage.js';
import { loadFont } from './engine/titles.js';
import { createLobby } from './scenes/lobby.js';
import { createTags } from './scenes/test.js';

const $ = (sel) => document.querySelector(sel);
function fit() {
  const s = Math.min(innerWidth / WIDTH, innerHeight / HEIGHT);
  $('#frame').style.transform = `scale(${s}) translate(-50%, -50%)`;
}
addEventListener('resize', fit);
fit();
const say = (text) => { $('#message').hidden = !text; $('#message').textContent = text ?? ''; };

const sound = createSound();
const stage = createStage($('#game'));
const [physics] = await Promise.all([createPhysics(), loadFont()]);
const effects = createEffects(stage.scene);
const lobby = createLobby({ stage, physics, effects, sound });
const tags = createTags({ box: $('#tags'), stage, lobby });

const hud = createHud($('#hud'));
// Each game is loaded when you start it, so a mistake in one game can't break the lobby or the others.
const GAMES = {
  boats: { title: 'Fight', load: async () => (await import('./games/bumper-boats/game.js')).createBumperBoats },
  race: { title: 'Race', load: async () => (await import('./games/boat-race/game.js')).createBoatRace },
  heist: { title: 'Laser Heist', load: async () => (await import('./games/laser-heist/game.js')).createLaserHeist },
  check: { title: 'Phone check', load: async () => (await import('./games/laser-heist/phone-check.js')).createPhoneCheck },
};
let game = null, playing = null; // the game being played and its name, or null in the lobby

stage.onFrame((dt, time) => {
  const speed = game?.speed ?? 1; // below 1 is slow motion
  physics.update(dt, speed);
  if (game) game.update(dt, time); else lobby.update(dt, time);
  for (const p of lobby.players.values()) p.character.update(dt * speed);
  effects.update(dt * speed);
});
stage.start();
lobby.show();
warmUp();

// ---------- Faces ----------
// Photos are handled one at a time, so many people joining at once stays smooth.
let queue = Promise.resolve();
const inLine = (job) => { queue = queue.then(job).catch((e) => { console.error(e); report(String(e?.stack ?? e)); }); return queue; };

async function handleFace({ id, expression, bytes }) {
  const player = lobby.players.get(id);
  if (!player) return;
  const { head } = player.character;
  let photo;
  try { photo = await createImageBitmap(new Blob([bytes]), { imageOrientation: 'from-image' }); } catch {
    console.warn(`A photo for ${player.info.name} could not be opened`);
    return;
  }
  const points = await findFace(photo).catch((e) => { console.error(e); return null; });
  if (!lobby.players.has(id)) return photo.close();
  // A bonus face sits on the same skull as the normal one. Very full rooms use smaller skin pictures, to save memory.
  const base = expression === 'normal' ? null : head.faces.normal?.data;
  const face = buildFace(photo, points, { base, size: base || lobby.players.size > 6 ? 1024 : 2048 });
  photo.close();
  if (expression !== 'normal' && !face.found) { face.geometry.dispose(); face.freeSkin(); return sendPreview(id, expression, face); } // a bonus face must be a real face
  head.setFace(expression, face);
  sound.play('pop');
  const { x, y, z } = player.character.headTop;
  effects.burst('stars', new THREE.Vector3(x, y, z + 0.8), { color: player.info.color });
  if (expression !== 'normal') player.character.react(expression, 1.6);
  return sendPreview(id, expression, face);
}
// The small picture on the scoreboard.
function keepPicture(player, bytes) {
  if (player.picture) URL.revokeObjectURL(player.picture);
  player.picture = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
}
function takeMissingPictures() { // these appear on the scoreboard one by one, while the game opens
  for (const p of lobby.players.values()) if (!p.picture) inLine(async () => {
    if (p.picture || !p.character.head.group.parent) return;
    keepPicture(p, await takePortrait(p.character.head));
    game?.showScores();
  });
}
async function sendPreview(id, expression, face) {
  const player = lobby.players.get(id), head = player?.character.head;
  if (!head) return;
  const image = await takePortrait(head, expression);
  if (expression === 'normal' || expression === 'hair') keepPicture(player, image);
  socket.emit('preview', { id, expression, image, found: face?.found ?? true, hairGuess: face?.hairGuess ?? null, glasses: head.data.glasses });
}

// ---------- Switching between the lobby and a game ----------
let switching = Promise.resolve();
const send = (event, data) => socket.emit(event, data);
function setMode(next) {
  switching = switching.then(() => change(next)).catch((e) => { console.error(e); report(String(e?.stack ?? e)); });
}
async function change(next) {
  if (next in GAMES && next === playing) return game.over ? hud.wipe('Rematch!', () => game.rematch()) : undefined;
  if (next in GAMES) {
    let broken = false;
    $('#frame').classList.toggle('midnight', next === 'heist'); // the heist opens on a night-time curtain
    return hud.wipe(GAMES[next].title, async () => {
      if (game) { game.dispose(); game = playing = null; hud.clear(); } else lobby.hide();
      tags.setMode('game'); lobbyPanels(false);
      try {
        const make = await GAMES[next].load();
        game = make({ stage, physics, effects, sound, hud, send, players: lobby.players });
        playing = next;
        await game.ready;
      } catch (e) { // go back to the lobby instead of showing an empty screen
        console.error(e); report(String(e?.stack ?? e));
        try { game?.dispose(); } catch { /* it never got far enough */ }
        game = playing = null; hud.clear(); lobbyPanels(true); tags.setMode('lobby'); lobby.show();
        broken = true;
        ask('lobby');
      }
    }, () => {
      if (broken) return hud.toast(`${GAMES[next].title} could not open. Terminal shows why.`);
      game?.begin(); takeMissingPictures();
      return undefined;
    });
  }
  if (game) {
    await hud.wipe('Lobby', () => { game.dispose(); game = playing = null; hud.clear(); lobbyPanels(true); tags.setMode(next); lobby.show(); });
  }
  if (!game) { tags.setMode(next); $('#picker').hidden = next === 'test'; } // the test screen needs that space
  return undefined;
}

// ---------- The game selector in the lobby ----------
const PICKS = ['boats', 'race', 'heist'];
let picked = 'boats';
function lobbyPanels(show) { $('#card').hidden = $('#picker').hidden = !show; }
function drawPicker() {
  const ready = [...lobby.players.values()].filter((p) => p.info.connected && p.info.ready).length;
  for (const b of document.querySelectorAll('#picker [data-game]')) b.setAttribute('aria-pressed', b.dataset.game === picked);
  $('#go').disabled = ready < 2;
  $('#go').textContent = ready < 2 ? 'Waiting for 2 players' : `Start ${GAMES[picked].title}`;
}
function choose(next) { picked = next; drawPicker(); socket.emit('pick', next); }
for (const b of document.querySelectorAll('#picker [data-game]')) b.onclick = () => choose(b.dataset.game);

// ---------- Server ----------
const socket = io({ auth: { role: 'tv' } });
socket.on('room', ({ code, address, mode, picked: was }) => {
  say('');
  picked = was ?? picked;
  drawPicker();
  $('#code').textContent = code;
  $('#address').textContent = address.replace('http://', '').replace(/\?.*/, '');
  $('#qr').src = `/qr.svg?${Date.now()}`;
  setMode(mode);
});
socket.on('players', (list) => {
  const ids = new Set(list.map((p) => p.id));
  for (const id of [...lobby.players.keys()]) if (!ids.has(id)) { game?.leave(id); lobby.removePlayer(id); }
  quality.realShadows = false;
  quality.hair = list.length > 8 ? 0.3 : 0.5; // big parties get simpler hair, so the game stays smooth
  for (const info of list) {
    if (!lobby.players.has(info.id)) lobby.addPlayer(info);
    const p = lobby.players.get(info.id);
    p.info = info;
    p.character.head.keepFaces(info.faces);
    if (p.character.head.setHair(info.hair)) { if (info.faces.length) inLine(() => sendPreview(info.id, 'hair')); else p.picture = null; }
  }
  if (game) { game.sync(); takeMissingPictures(); }
  const here = list.filter((p) => p.connected).length;
  $('#count').textContent = here ? `${here} ${here === 1 ? 'player' : 'players'} in` : 'Waiting for players';
  tags.refresh();
  drawPicker();
});
socket.on('picked', (next) => { picked = next; drawPicker(); });
socket.on('face', (face) => inLine(() => handleFace(face)));
socket.on('button', ({ id, button, down }) => { if (game) game.button(id, button, down); else lobby.button(id, button, down); tags.lamp(id, button, down); });
socket.on('emote', ({ id, emote }) => lobby.emote(id, emote));
socket.on('ping-time', ({ id, ping }) => { tags.ping(id, ping); game?.ping?.(id, ping); });
socket.on('heist', (news) => game?.heard?.(news)); // movement, from phones on the secure page
socket.on('mode', setMode);
socket.on('refused', say);
socket.on('replaced', () => { socket.disconnect(); say('The TV page is open in another window. Close this one.'); });
socket.on('disconnect', (why) => { if (why !== 'io client disconnect' && why !== 'io server disconnect') say('The server stopped. In Terminal, run: npm start'); });

// ---------- Health: problems on this page are also shown in Terminal ----------
const problems = [];
function report(newProblem) {
  if (newProblem) { if (problems.includes(newProblem) || problems.length > 20) return; problems.push(newProblem); }
  socket.emit('health', {
    fps: Math.round(stage.stats.fps), slowestFrame: Math.round(stage.stats.worst), sharpness: stage.stats.sharpness, problems, newProblem,
    browser: /Chrome/.test(navigator.userAgent) ? 'Chrome' : 'Safari',
  });
}
addEventListener('error', (e) => report(`${e.message} (${e.filename?.split('/').pop()}:${e.lineno})`));
addEventListener('unhandledrejection', (e) => report(String(e.reason?.stack ?? e.reason)));
setInterval(() => report(), 3000);

// ---------- Mac keyboard and first click ----------
$('#start').onclick = async () => {
  $('#start').hidden = true;
  await sound.unlock();
  sound.play('join');
  document.documentElement.requestFullscreen?.().catch(() => {});
};
const ask = (next) => socket.emit('mode', next, (res) => { if (res && !res.ok) hud.toast(res.error); });
$('#go').onclick = () => (picked === 'heist' ? askSecure : ask)(picked);
const askSecure = (next) => { if (!game) hud.toast('Opening a secure line for the phones...'); ask(next); };
addEventListener('keydown', (e) => {
  if (e.key === 't' && !game) socket.emit('mode', tags.mode === 'test' ? 'lobby' : 'test');
  const free = $('#start').hidden && (!game || game.over);
  if (e.key === ' ' && free) { e.preventDefault(); ask(playing ?? picked); }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !game) choose(PICKS[(PICKS.indexOf(picked) + (e.key === 'ArrowRight' ? 1 : PICKS.length - 1)) % PICKS.length]);
  if (e.key === 'b' && free) ask('boats');
  if (e.key === 'r' && free && !e.metaKey && !e.ctrlKey) ask('race'); // Command + R still reloads the page
  if (e.key === 'h' && (free || playing === 'check')) askSecure('heist');
  if (e.key === 'm' && free) askSecure('check');
  if (e.key === 'l') ask('lobby');
  if (e.key === '[' || e.key === ']') { const s = game?.changeDelay(e.key === ']' ? 0.02 : -0.02); if (s !== undefined) hud.toast(`Aiming allows for ${Math.round(s * 1000)} ms of delay`); }
  if (e.key === 'x') socket.emit('clear-away');
  if (e.key === 'f') document.documentElement.requestFullscreen?.().catch(() => {});
});

window.party = { stage, lobby, physics, effects, hud, THREE, get game() { return game; } }; // for checking things from the console
