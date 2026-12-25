// Name tags under each player. On the test screen they also show the
// connection delay, and lights for each button.
import * as THREE from 'three';
import { BUTTONS } from '/shared/options.js';
import { HEIGHT, WIDTH } from '../engine/stage.js';

export function createTags({ box, stage, lobby }) {
  const tags = new Map();
  const at = new THREE.Vector3();
  let mode = 'lobby';

  function make(id) {
    const el = document.createElement('div');
    el.className = 'tag';
    const name = document.createElement('b');
    const test = document.createElement('div');
    test.className = 'test';
    const delay = document.createElement('span');
    delay.textContent = '...';
    const lamps = Object.fromEntries(BUTTONS.map((b) => {
      const lamp = document.createElement('span');
      lamp.className = 'lamp';
      lamp.textContent = b[0].toUpperCase() + b.slice(1);
      return [b, lamp];
    }));
    test.append(delay, ...Object.values(lamps));
    el.append(name, test);
    box.append(el);
    const tag = { el, name, delay, lamps };
    tags.set(id, tag);
    return tag;
  }

  stage.onFrame(() => {
    for (const [id, tag] of tags) {
      const p = lobby.players.get(id);
      if (!p) continue;
      const s = p.character.spot, game = mode === 'game';
      tag.el.style.visibility = p.hideTag ? 'hidden' : '';
      if (p.hideTag) continue;
      if (game) { // in front of the boat, as seen from the camera
        at.set(stage.camera.position.x - s.x, 0, stage.camera.position.z - s.z).setLength(1.25); at.x += s.x; at.y = s.y + 0.25; at.z += s.z;
      } else at.set(s.x, s.y - 0.12, s.z + 0.55);
      at.project(stage.camera);
      tag.el.style.transform = `translate(${((at.x + 1) / 2) * WIDTH}px, ${((1 - at.y) / 2) * HEIGHT}px) translateX(-50%)`;
    }
  });

  return {
    get mode() { return mode; },
    setMode(next) { mode = next; box.classList.toggle('testing', mode === 'test'); box.classList.toggle('gaming', mode === 'game'); },
    refresh() {
      for (const [id, tag] of tags) if (!lobby.players.has(id)) { tag.el.remove(); tags.delete(id); }
      for (const [id, { info }] of lobby.players) {
        const tag = tags.get(id) ?? make(id);
        tag.name.textContent = info.connected ? info.name : `${info.name} (away)`;
        tag.el.style.setProperty('--me', info.color);
        tag.el.classList.toggle('away', !info.connected);
        tag.el.classList.toggle('small', lobby.players.size > 6);
        if (!info.connected) tag.delay.textContent = 'offline';
      }
    },
    ping(id, ms) { const t = tags.get(id); if (t) t.delay.textContent = ms === null ? 'slow' : `${ms} ms`; },
    lamp(id, button, down) { tags.get(id)?.lamps[button]?.classList.toggle('on', down); },
  };
}
