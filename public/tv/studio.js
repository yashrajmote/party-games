// The head studio: look at each friend's head up close, and choose their hair and glasses.
import * as THREE from 'three';
import { EMOTES, EXPRESSIONS, HAIR_COLORS, HAIR_STYLES } from '/shared/options.js';
import { findFace } from './character/faceFinder.js';
import { buildFace } from './character/faceMesh.js';
import { Head } from './character/head.js';
import { createStage } from './engine/stage.js';

const $ = (sel) => document.querySelector(sel);
const busy = (text) => { $('#busy').hidden = !text; $('#busy').textContent = text ?? ''; };
const stage = createStage($('#game'));
const { camera, scene, sun } = stage;
Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 }); // sharp shadows for one head
sun.shadow.camera.updateProjectionMatrix();

let head = null, friend = null, look = {}, turn = 0.35, tilt = 0.03, zoom = 4.4, spin = true;
stage.onFrame((dt) => {
  camera.position.set(0, 0.02, zoom); camera.lookAt(0, -0.02, 0);
  if (!head) return;
  if (spin) turn += dt * 0.35;
  head.group.rotation.set(tilt, turn, 0);
  head.update(dt);
});
stage.start();

// ---------- Drag to turn, scroll to zoom ----------
const canvas = $('#game');
canvas.addEventListener('pointerdown', (e) => { spin = false; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (e.buttons) { turn += e.movementX * 0.009; tilt = THREE.MathUtils.clamp(tilt + e.movementY * 0.006, -0.9, 0.9); } });
canvas.addEventListener('dblclick', () => { spin = true; tilt = 0.03; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom = THREE.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.0012), 1.7, 8); }, { passive: false });

// ---------- Buttons ----------
const chip = (label, id, onclick) => { const b = document.createElement('button'); b.textContent = label; b.dataset.id = id; b.onclick = onclick; return b; };
const change = (part) => { look = { ...look, ...part }; head.setHair(look); mark(); $('#note').textContent = ''; };
$('#styles').append(...HAIR_STYLES.map((h) => chip(h.label, h.id, () => change({ style: h.id }))));
$('#colors').append(...HAIR_COLORS.map((c) => { const b = chip('', c.id, () => change({ color: c.id })); b.style.background = c.hex; b.setAttribute('aria-label', c.id); return b; }));
$('#glasses').append(chip('On', 'true', () => change({ glasses: true })), chip('Off', 'false', () => change({ glasses: false })));
$('#emotes').append(...EMOTES.map((e) => chip(`${e.icon} ${e.label}`, e.id, () => head.react(e.id, 2.6))));
function mark() {
  const press = (box, id) => { for (const b of $(box).children) b.setAttribute('aria-pressed', b.dataset.id === id); };
  press('#styles', look.style); press('#colors', look.color); press('#glasses', String(look.glasses ?? head.data.glasses));
  for (const b of $('#friends').children) b.setAttribute('aria-pressed', b.dataset.id === friend?.name);
}
$('#save').onclick = async () => {
  const res = await fetch(`/studio/look/${encodeURIComponent(friend.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(look) }).catch(() => null);
  $('#note').textContent = res?.ok ? `Saved. ${friend.name} will join with this look.` : 'That did not save. Is the server still running?';
  if (res?.ok) friend.look = { ...look };
};

// ---------- Friends ----------
let latest = 0;
async function open(next) {
  const mine = ++latest;
  busy(`Sculpting ${next.name}`);
  const fresh = new Head('#2f9bff', null);
  let guess = null;
  for (const expression of EXPRESSIONS.filter((e) => next.expressions.includes(e))) {
    const res = await fetch(`/studio/photo/${encodeURIComponent(next.name)}/${expression}`);
    if (!res.ok) continue;
    const photo = await createImageBitmap(await res.blob(), { imageOrientation: 'from-image' });
    const points = await findFace(photo).catch(() => null);
    if (expression === 'normal' || points) {
      const data = buildFace(photo, points, { base: expression === 'normal' ? null : fresh.faces.normal?.data, size: expression === 'normal' ? 2048 : 1024 });
      fresh.setFace(expression, data);
      if (expression === 'normal') guess = data.hairGuess;
    }
    photo.close();
  }
  if (mine !== latest) return fresh.dispose(); // someone else was picked meanwhile
  head?.dispose();
  head = fresh; friend = next;
  look = { style: 'short', color: guess ?? 'brown', ...next.look };
  head.setHair(look);
  scene.add(head.group);
  spin = true; turn = -0.5; tilt = 0.03;
  $('#tools').hidden = false; $('#note').textContent = '';
  mark(); busy('');
  return undefined;
}

const res = await fetch('/studio/friends').catch(() => null);
const friends = res?.ok ? await res.json() : [];
$('#friends').append(...friends.map((f) => chip(f.name, f.name, () => open(f).catch((e) => { console.error(e); busy('That photo did not work. Try another one.'); }))));
$('#empty').hidden = friends.length > 0;
busy('');
if (friends.length) $('#friends').firstChild.click();
window.studio = { stage, open, friends, get head() { return head; }, view(t, z, x = 0.03) { spin = false; turn = t; zoom = z; tilt = x; } }; // for checking things from the console
