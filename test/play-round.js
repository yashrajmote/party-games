// Plays one round of Bumper Boats with real physics and no drawing, much faster than real time.
import RAPIER from '@dimforge/rapier3d-compat';
import { Pilot } from '../public/tv/games/bumper-boats/pilot.js';
import { Match } from '../public/tv/games/bumper-boats/rules.js';
import { Sim, poolSize } from '../public/tv/games/bumper-boats/sim.js';

export const STEP = 1 / 120;
// The same "random" numbers every time, so a test never fails by bad luck.
const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

export function playRound(ids, { seed = 1, pilots = true, match = new Match() } = {}) {
  const random = dice(seed), world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  world.timestep = STEP;
  let falls = 0, bumps = 0, credited = 0;
  const sim = new Sim({ RAPIER, world, radius: poolSize(ids.length), random, on: {
    out: (b, by) => { falls++; if (by) credited++; match.out(b.id, sim.time, by); }, bump: () => { bumps++; },
  } });
  ids.forEach((id, i) => sim.addBoat(id, i, ids.length));
  const drivers = pilots ? ids.map((id) => new Pilot(id, random)) : [];
  match.startRound(ids);
  sim.running = true;
  let result = null;
  while (!result && sim.time < 120) {
    for (const d of drivers) d.update(sim, STEP);
    sim.step(STEP);
    world.step();
    result = match.check(sim.time);
  }
  const { time } = sim;
  world.free();
  return { result, time, falls, bumps, credited };
}
