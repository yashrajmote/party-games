// "Security footage": remembers the last few seconds, then plays them back from a ceiling camera.
import * as THREE from 'three';
import { HEIGHT, WIDTH } from '../../engine/stage.js';

const KEEP = 2.6, EVERY = 1 / 40; // seconds to remember, and how often to take note
const at = new THREE.Vector3();

export function createFootage({ camera, thieves, players }) {
  let tape = [], clock = 0, last = 0, replay = null;
  return {
    get playing() { return Boolean(replay); },
    record(dt) {
      clock += dt;
      if (clock - last < EVERY) return;
      last = clock;
      tape.push({ time: clock, frame: thieves.snapshot() });
      while (tape.length && tape[0].time < clock - KEEP) tape.shift();
    },
    forget() { tape = []; replay = null; },
    // who: everyone to blame, the main culprit first. after: how long ago it happened.
    start(who, after) {
      if (tape.length < 4) return false;
      replay = { id: who[0], who, tape, from: tape[0].time, time: 0, end: tape.at(-1).time - tape[0].time, back: tape.at(-1).frame };
      replay.gasp = Math.max(0, replay.end - after);
      for (const id of who) thieves.crew.get(id)?.c.react('normal', 0); // back to a straight face, until it happens
      return true;
    },
    stop() { if (replay) { thieves.restore(replay.back); replay = null; } tape = []; },
    // Moves everyone back to where they were. Holds the last picture when the tape runs out.
    update(dt) {
      if (!replay) return 0;
      replay.time += dt;
      if (replay.gasp !== null && replay.time >= replay.gasp) { replay.gasp = null; for (const id of replay.who) thieves.crew.get(id)?.c.react('shocked', 4); }
      const now = replay.from + Math.min(replay.end, replay.time);
      let i = replay.tape.findIndex((n) => n.time >= now);
      if (i < 0) i = replay.tape.length - 1;
      thieves.restore(replay.tape[i].frame);
      return replay.end ? Math.min(1, replay.time / replay.end) : 1;
    },
    // High in the corner, looking down at whoever did it. Creeps in at the end, like a detective would.
    aim(part) {
      const t = thieves.crew.get(replay?.id);
      const p = t?.c.torso.translation() ?? { x: 0, y: 1, z: 0 };
      const side = p.x > 0 ? -1 : 1, zoom = 1 - Math.max(0, part - 0.75) * 1.5;
      camera.position.set(p.x + side * 5.4 * zoom, p.y + 5.6 * zoom, p.z + 8.2 * zoom);
      camera.lookAt(p.x, p.y + 0.5, p.z);
    },
    // Where someone's head is on the screen, in TV pixels.
    boxFor(id) {
      const p = players.get(id);
      if (!p) return null;
      const { x, y, z } = p.character.headTop, far = camera.position.distanceTo(at.set(x, y, z)), size = (1.55 / (far * 0.287)) * HEIGHT * 0.5;
      at.project(camera);
      return { x: ((at.x + 1) / 2) * WIDTH, y: ((1 - at.y) / 2) * HEIGHT, size };
    },
  };
}
