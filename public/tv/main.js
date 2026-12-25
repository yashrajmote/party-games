// The TV page: connects to the server, builds the 3D world, and runs it.
import * as THREE from 'three';
import { buildFace } from './character/faceMesh.js';
import { findFace, warmUp } from './character/faceFinder.js';
import { takePortrait } from './character/portrait.js';
import { createEffects } from './engine/effects.js';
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

stage.onFrame((dt, time) => {
  physics.update(dt);
  lobby.update(dt, time);
  effects.update(dt);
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
  const width = expression === 'normal' ? undefined : head.faces.normal?.data.width;
  const face = buildFace(photo, points, width);
  photo.close();
  if (expression !== 'normal' && !face.found) return sendPreview(id, expression, face); // a bonus face must be a real face
  head.setFace(expression, face);
  sound.play('pop');
  const { x, y, z } = player.character.headTop;
  effects.burst('stars', new THREE.Vector3(x, y, z + 0.8), { color: player.info.color });
  if (expression !== 'normal') player.character.react(expression, 1.6);
  return sendPreview(id, expression, face);
}
async function sendPreview(id, expression, face) {
  const head = lobby.players.get(id)?.character.head;
  if (!head) return;
  socket.emit('preview', { id, expression, image: await takePortrait(head), found: face?.found ?? true, hairGuess: face?.hairGuess ?? null });
}

// ---------- Server ----------
const socket = io({ auth: { role: 'tv' } });
socket.on('room', ({ code, address, mode }) => {
  say('');
  $('#code').textContent = code;
  $('#address').textContent = address.replace('http://', '').replace(/\?.*/, '');
  $('#qr').src = `/qr.svg?${Date.now()}`;
  tags.setMode(mode);
});
socket.on('players', (list) => {
  const ids = new Set(list.map((p) => p.id));
  for (const id of [...lobby.players.keys()]) if (!ids.has(id)) lobby.removePlayer(id);
  for (const info of list) {
    if (!lobby.players.has(info.id)) lobby.addPlayer(info);
    const p = lobby.players.get(info.id);
    p.info = info;
    p.character.head.keepFaces(info.faces);
    if (p.character.head.setHair(info.hair) && info.faces.length) inLine(() => sendPreview(info.id, 'hair'));
  }
  const here = list.filter((p) => p.connected).length;
  $('#count').textContent = here ? `${here} ${here === 1 ? 'player' : 'players'} in` : 'Waiting for players';
  tags.refresh();
});
socket.on('face', (face) => inLine(() => handleFace(face)));
socket.on('button', ({ id, button, down }) => { lobby.button(id, button, down); tags.lamp(id, button, down); });
socket.on('emote', ({ id, emote }) => lobby.emote(id, emote));
socket.on('ping-time', ({ id, ping }) => tags.ping(id, ping));
socket.on('mode', (mode) => tags.setMode(mode));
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
addEventListener('keydown', (e) => {
  if (e.key === 't') socket.emit('mode', tags.mode === 'test' ? 'lobby' : 'test');
  if (e.key === 'x') socket.emit('clear-away');
  if (e.key === 'f') document.documentElement.requestFullscreen?.().catch(() => {});
});

window.party = { stage, lobby, physics, effects, THREE }; // for checking things from the console
