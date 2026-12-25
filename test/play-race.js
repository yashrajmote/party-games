// Plays one whole race with real physics and no drawing, much faster than real time.
import RAPIER from '@dimforge/rapier3d-compat';
import { dice, makeCourse } from '../public/tv/games/boat-race/course.js';
import { RacePilot } from '../public/tv/games/boat-race/pilot.js';
import { GrandPrix } from '../public/tv/games/boat-race/rules.js';
import { RaceSim } from '../public/tv/games/boat-race/sim.js';

const STEP = 1 / 120;

export function playRace(ids, { seed = 1, pilots = true, race = 1, prix = new GrandPrix(), watch = {} } = {}) {
  const random = dice(seed), world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  world.timestep = STEP;
  const count = { crash: 0, rescue: 0, bump: 0, boost: 0, whirl: 0, fly: 0, land: 0 }, times = [], course = makeCourse({ seed, players: ids.length, race });
  const on = Object.fromEntries(Object.keys(count).map((k) => [k, (...args) => { count[k]++; watch[k]?.(...args); }]));
  on.finish = (b) => { prix.finish(b.id); times.push(sim.time); };
  const sim = new RaceSim({ RAPIER, world, course, random, on });
  ids.forEach((id, i) => sim.addBoat(id, i, ids.length));
  const drivers = ids.filter((id) => (Array.isArray(pilots) ? pilots.includes(id) : pilots)).map((id) => new RacePilot(id, random)); // the others never touch their phone
  prix.startRace(ids);
  sim.running = true;
  let escaped = 0, spread = 0, looks = 0;
  while (!sim.over) {
    for (const d of drivers) d.update(sim, STEP);
    sim.step(STEP);
    world.step();
    if (++looks % 30) continue;
    const xs = sim.racing.map((b) => b.body.translation());
    if (xs.length > 1) spread = Math.max(spread, Math.max(...xs.map((p) => p.x)) - Math.min(...xs.map((p) => p.x)));
    for (const b of sim.boats.values()) { const p = b.body.translation(); if (!Number.isFinite(p.x) || (b.state !== 'carried' && Math.abs(p.z - course.center(p.x)) > course.half(p.x) + 0.6) || Math.abs(p.y - course.level(p.x)) > 6) escaped++; }
  }
  const result = prix.end(sim.order()), { time } = sim;
  sim.dispose();
  const bodies = world.bodies.len();
  world.free();
  return { result, time, times, count, escaped, spread, bodies, course };
}
