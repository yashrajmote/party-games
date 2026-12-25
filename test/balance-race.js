// Plays lots of pretend boat races and prints how they went. Handy after changing FEEL in boat-race/sim.js:
//   node test/balance-race.js
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import { FEEL } from '../public/tv/games/boat-race/sim.js';
import { playRace } from './play-race.js';

const count = Number(process.argv[2]);
if (!count) {
  for (const n of [2, 4, 6, 16]) spawn(process.execPath, [fileURLToPath(import.meta.url), n], { stdio: 'inherit' });
} else {
  Object.assign(FEEL, JSON.parse(process.env.FEEL ?? '{}')); // try other numbers without editing the game
  await RAPIER.init();
  const total = count > 8 ? 9 : 18, ids = Array.from({ length: count }, (_, i) => `p${i}`), races = [];
  for (let seed = 1; seed <= total; seed++) races.push(playRace(ids, { seed: seed * 31, race: 1 + (seed % 3) }));
  const middle = (list) => list.sort((a, b) => a - b)[list.length >> 1].toFixed(0), wins = races.map((r) => r.times[0]);
  const each = (k) => (races.reduce((n, r) => n + r.count[k], 0) / total / count).toFixed(1);
  console.log(`${count} players: won after ${middle(wins)}s (${Math.min(...wins).toFixed(0)} to ${Math.max(...wins).toFixed(0)}), all over after ${middle(races.map((r) => r.time))}s, ${(races.reduce((n, r) => n + count - r.times.length, 0) / total).toFixed(1)} did not finish, longest gap ${middle(races.map((r) => r.spread))}\n`
    + `   per boat: ${each('crash')} crashes, ${each('bump')} bumps, ${each('boost')} boosts, ${each('whirl')} whirlpools, ${each('fly')} waterfalls, ${each('rescue')} balloon rides. Off the course: ${races.reduce((n, r) => n + r.escaped, 0)}`);
}
