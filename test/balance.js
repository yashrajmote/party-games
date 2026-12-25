// Plays lots of pretend rounds and prints how they went. Handy after changing FEEL in sim.js:
//   node test/balance.js
// Each party size runs in its own process, so they all finish at about the same time.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import { FEEL } from '../public/tv/games/bumper-boats/sim.js';
import { playRound } from './play-round.js';

const count = Number(process.argv[2]);
if (!count) {
  for (const n of [2, 3, 6, 16]) spawn(process.execPath, [fileURLToPath(import.meta.url), n], { stdio: 'inherit' });
} else {
  Object.assign(FEEL, JSON.parse(process.env.FEEL ?? '{}')); // try other numbers without editing the game
  await RAPIER.init();
  const ids = Array.from({ length: count }, (_, i) => `p${i}`), rounds = [];
  const total = count > 8 ? 24 : 60;
  for (let seed = 1; seed <= total; seed++) rounds.push(playRound(ids, { seed: seed * 77 }));
  const times = rounds.map((r) => r.time).sort((a, b) => a - b), sum = (k) => rounds.reduce((n, r) => n + r[k], 0);
  const at = (part) => times[Math.floor(part * total)].toFixed(0);
  console.log(`${count} players: rounds last ${at(0.1)} to ${at(0.9)}s (middle ${at(0.5)}s), draws ${rounds.filter((r) => !r.result?.winner).length}/${total}, bumps ${(sum('bumps') / total).toFixed(0)}, knocked out by someone ${Math.round((100 * sum('credited')) / sum('falls'))}%`);
}
