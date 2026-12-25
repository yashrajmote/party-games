// The phone check: every phone tilts its own block on the TV, with live movement bars and sliders for the limits.
import * as THREE from 'three';
import { SETTINGS, SLIDERS } from '/shared/heist/settings.js';
import { mesh } from '../../engine/scenery.js';
import { vinyl } from '../../engine/stage.js';
import { SAVED, savedSettings } from './game.js';
import { createMood, makeMist } from './props.js';
import { loadStyle } from './screen.js';

const el = (tag, className, parent, text) => { const e = document.createElement(tag); if (className) e.className = className; if (text !== undefined) e.textContent = text; parent?.append(e); return e; };
const UP = new THREE.Vector3(0, 1, 0), up = new THREE.Vector3();

export function createPhoneCheck({ stage, sound, send, players }) {
  const { scene, camera } = stage, mood = createMood(stage), group = new THREE.Group(), blocks = new Map();
  scene.add(group);
  const settings = savedSettings();
  const floor = mesh(new THREE.PlaneGeometry(60, 40).rotateX(-Math.PI / 2), vinyl('#1c2556', { roughness: 0.25, clearcoat: 1 }), group, [0, -1.7, 0]); floor.castShadow = false;
  const mist = makeMist(group, { count: 2, z: -2 });
  mist.mat.needsUpdate = true;
  const root = el('div', ''); root.id = 'check';
  document.querySelector('#frame').insertBefore(root, document.querySelector('#hud'));
  el('h2', '', root, 'Phone check');
  const panel = el('div', 'panel', root);
  const basics = () => Object.fromEntries(SLIDERS.map(([name]) => [name, settings[name]]));
  const tell = () => send('cue', { settings: basics(), fresh: true });
  const inputs = SLIDERS.map(([name, label, low, high, step, unit]) => {
    const l = el('label', '', panel); el('span', '', l, label);
    const value = el('span', '', l), input = el('input', '', l);
    Object.assign(input, { type: 'range', min: low, max: high, step, value: settings[name] });
    const show = () => { value.textContent = `${Number(input.value)} ${unit}`; };
    input.oninput = () => { settings[name] = Number(input.value); show(); tell(); try { localStorage.setItem(SAVED, JSON.stringify(basics())); } catch { /* not remembered */ } };
    show();
    return { name, input };
  });
  const foot = el('div', 'foot', panel);
  el('span', '', foot, 'This Mac remembers these. Press L for the lobby.');
  const reset = el('button', '', foot, 'Back to normal');
  reset.onclick = () => { for (const { name, input } of inputs) { input.value = SETTINGS[name]; input.oninput(); } };

  function add(id) {
    const { info } = players.get(id), block = new THREE.Group();
    mesh(new THREE.BoxGeometry(1.0, 0.13, 1.9), vinyl('#1b1f3d', { roughness: 0.25 }), block);
    const glass = mesh(new THREE.BoxGeometry(0.9, 0.02, 1.76), new THREE.MeshStandardMaterial({ color: info.color, emissive: info.color, emissiveIntensity: 0.7 }), block, [0, 0.07, 0]);
    mesh(new THREE.BoxGeometry(0.3, 0.03, 0.06), vinyl('#0b0d1c'), block, [0, 0.075, -0.78]);
    group.add(block);
    const box = el('div', 'who', root); box.style.setProperty('--me', info.color);
    el('b', '', box, info.name); const word = el('em', '', box, 'Connecting'), meter = el('div', 'meter', box), bar = Object.assign(el('i', '', meter), { style: 'transform: scaleX(0)' }), a = el('u', '', meter), b = el('u', '', meter), note = el('small', '', box, ' ');
    const k = { block, glass, box, word, bar, a, b, note, turn: new THREE.Quaternion(), flash: 0, news: null };
    blocks.set(id, k);
    return k;
  }
  function arrange() {
    for (const [id, k] of blocks) if (!players.has(id)) { k.block.removeFromParent(); k.box.remove(); blocks.delete(id); }
    for (const [id, p] of players) if (p.info.connected && p.info.ready && !blocks.has(id)) add(id);
    const n = blocks.size, gap = Math.min(2.1, 11 / Math.max(1, n)), wide = gap * 146;
    [...blocks.values()].forEach((k, i) => { const x = (i - (n - 1) / 2) * gap; k.block.position.set(x, 1.15, 0); k.block.scale.setScalar(Math.min(1, gap / 1.7)); Object.assign(k.box.style, { left: `${960 + x * 157}px`, width: `${wide}px`, marginLeft: `${-wide / 2}px` }); });
  }
  const meterFor = (v) => Math.min(1, Math.sqrt(v / 10)); // stretched, so small movements are easy to see

  return {
    ready: (async () => { await loadStyle(); mood.set({ sunPower: 1.6, hemiPower: 0.8, near: 18, far: 48 }, true); stage.view.x = stage.view.y = 0; for (const p of players.values()) { p.character.root.visible = false; p.hideTag = true; } arrange(); await stage.renderer.compileAsync(scene, camera); })(),
    speed: 1, over: false, blocks, settings,
    begin() { sound.music(null); send('who-is-here'); send('cue', { state: { scene: 'check', phase: 'play', light: 'green' } }); },
    async rematch() {},
    heard(news) {
      const k = blocks.get(news.id) ?? (players.has(news.id) ? (arrange(), blocks.get(news.id)) : null);
      if (!k) return;
      if (news.type === 'arrive') { k.word.textContent = 'Tap your phone'; send('cue', { to: news.id, settings: basics(), roll: true }); send('cue', { to: news.id, state: { scene: 'check', phase: 'play', light: 'green' } }); }
      if (news.type === 'gone') { k.word.textContent = 'Away'; k.news = null; }
      if (news.type !== 'sample') return;
      k.news = news;
      up.set(news.down[0], news.down[2], -news.down[1]);
      if (up.lengthSq() > 0.01) k.turn.setFromUnitVectors(up.normalize(), UP);
      const jolt = news.power > news.limits.jolt, steep = news.tilt > settings.tilt;
      if (jolt || steep) { k.flash = 0.8; k.word.textContent = jolt ? 'Jolt!' : 'Too tilted!'; }
      if (k.flash <= 0) k.word.textContent = news.level === 'still' ? 'Still' : 'Gentle';
      k.bar.style.transform = `scaleX(${meterFor(news.movement)})`;
      k.a.style.left = `${meterFor(news.limits.still) * 100}%`; k.b.style.left = `${meterFor(news.limits.jolt) * 100}%`;
      k.note.textContent = `${news.movement.toFixed(2)} m/s², ${Math.round(news.tilt)}°${k.ping ? `\n${k.ping} ms delay` : ''}`;
    },
    ping(id, ms) { const k = blocks.get(id); if (k) k.ping = ms; },
    update(dt, time) {
      mist.update(time);
      for (const k of blocks.values()) {
        k.block.quaternion.slerp(k.turn, 1 - Math.exp(-14 * dt));
        k.flash -= dt;
        k.bar.style.background = k.flash > 0 ? '#ff2438' : k.news?.level === 'gentle' ? '#35c46f' : '#5b8cff';
        k.glass.material.emissiveIntensity = k.flash > 0 ? 3 : 0.7;
      }
      camera.position.set(0, 4.7, 11.6); camera.lookAt(0, -0.55, 0);
      mood.update(dt, new THREE.Vector3());
    },
    button() {}, changeDelay() { return undefined; }, showScores() {}, sync: arrange,
    leave(id) { const k = blocks.get(id); if (k) { k.block.removeFromParent(); k.box.remove(); blocks.delete(id); arrange(); } },
    dispose() {
      root.remove(); mood.restore(); group.removeFromParent();
      group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      for (const p of players.values()) { p.character.root.visible = true; p.hideTag = false; }
    },
  };
}
