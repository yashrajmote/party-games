// Bumper Boats: the rules on their own, then whole matches with real physics and no drawing.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { Match, winsNeeded } from '../public/tv/games/bumper-boats/rules.js';
import { Sim } from '../public/tv/games/bumper-boats/sim.js';
import { STEP, playRound } from './play-round.js';

describe('rules', () => {
  test('the last boat afloat wins, and enough wins take the match', () => {
    const m = new Match({ need: 2 });
    for (const round of [1, 2]) {
      m.startRound(['a', 'b', 'c']);
      m.out('b', 1); assert.equal(m.check(5), null);
      m.out('c', 6, 'a'); assert.equal(m.check(6.05), null, 'waits, in case the last boat is going over too');
      assert.deepEqual(m.check(6.3), { winner: 'a', match: round === 2 ? 'a' : null });
      assert.equal(m.check(7), null, 'only says it once');
    }
    assert.deepEqual(m.topSplasher(), { id: 'a', count: 2 });
  });

  test('two boats going over together is a draw, but a clear gap is not', () => {
    const m = new Match();
    m.startRound(['a', 'b']);
    m.out('a', 3); m.out('b', 3.05);
    assert.deepEqual(m.check(4), { winner: null, match: null });
    m.startRound(['a', 'b']);
    m.out('a', 3); m.out('b', 3.4);
    assert.equal(m.check(4).winner, 'b');
    assert.equal(m.wins.get('a'), 0);
  });

  test('someone leaving counts as out and can never win', () => {
    const m = new Match();
    m.startRound(['a', 'b']);
    m.leave('a', 2);
    assert.equal(m.check(3).winner, 'b');
    m.startRound(['a', 'b']);
    m.out('b', 1); m.leave('a', 1.05);
    assert.notEqual(m.check(2).winner, 'a');
  });

  test('big parties need fewer wins', () => { assert.equal(winsNeeded(6), 3); assert.equal(winsNeeded(16), 2); });
});

describe('boats with real physics', () => {
  before(() => RAPIER.init());

  test('spin turns, a longer charge goes further, and a dash goes where you SAW the boat point', () => {
    const go = (hold, spin = 0) => {
      const world = new RAPIER.World({ x: 0, y: -20, z: 0 }); world.timestep = STEP;
      const sim = new Sim({ RAPIER, world, radius: 500 });
      const b = sim.addBoat('a', 0, 1);
      const run = (s) => { for (let i = 0; i < s / STEP; i++) { sim.step(STEP); world.step(); } };
      sim.running = true;
      sim.button('a', 'spin', spin > 0); run(spin);
      const yaw = b.yaw, from = { ...b.body.translation() };
      sim.button('a', 'dash', true); run(hold);
      const before = b.yaw;
      sim.button('a', 'dash', false);
      const after = b.yaw;
      sim.button('a', 'spin', false); run(4);
      const to = b.body.translation();
      const out = { yaw, before, after, far: Math.hypot(to.x - from.x, to.z - from.z) };
      world.free();
      return out;
    };
    const tap = go(0.05), full = go(1.1);
    assert.ok(tap.far > 2 && tap.far < 5, `a tap goes ${tap.far}`);
    assert.ok(full.far > 8 && full.far < 13, `a full dash goes ${full.far}`);
    const turned = go(0.5, 0.5);
    const lag = turned.before - turned.after;
    assert.ok(lag > 0.15 && lag < 0.5, `turned back by ${lag}`);
  });

  test('nobody touching their phone still ends in a winner', () => {
    const { result, time } = playRound(['a', 'b', 'c'], { pilots: false, seed: 5 });
    assert.ok(result, 'the round ended');
    assert.ok(time < 75, `took ${time}s`);
  });

  for (const count of [2, 6, 16]) {
    test(`${count} pretend players finish every round`, () => {
      const ids = Array.from({ length: count }, (_, i) => `p${i}`);
      for (let seed = 1; seed <= 12; seed++) {
        const { result, time } = playRound(ids, { seed });
        assert.ok(result, `round ${seed} never ended`);
        assert.ok(time < 80, `round ${seed} took ${time}s`);
      }
    });
  }
});
