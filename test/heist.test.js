// The rules of Laser Heist, played out without any drawing.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Heist } from '../public/shared/heist/rules.js';
import { SCENES, SETTINGS } from '../public/shared/heist/settings.js';
import { dice } from '../public/shared/heist/pretend.js';

const STEP = 1 / 60;
function setUp(ids = ['a', 'b', 'c'], seed = 3) {
  const news = [], h = new Heist({ random: dice(seed), on: (event, d) => news.push([event, d]) });
  for (const id of ids) h.ready(id);
  const run = (seconds, each) => { for (let i = 0; i < seconds / STEP; i++) { each?.(); h.update(STEP); } };
  const until = (test, limit = 200, each) => { for (let i = 0; i < limit / STEP; i++) { if (test()) return true; each?.(); h.update(STEP); } return false; };
  const all = (level) => { for (const id of h.crew.keys()) h.level(id, level); };
  const to = (scene) => { h.start(scene); until(() => h.phase === 'play'); };
  const count = (event) => news.filter(([e]) => e === event).length;
  return { h, news, run, until, all, to, count };
}
// A careful crew: creeps on green, stops on red, holds still at the lighthouse.
const careful = (s) => () => s.all(s.h.scene === 'lighthouse' || s.h.light === 'red' ? 'still' : 'gentle');

describe('laser heist rules', () => {
  test('a careful crew plays all six scenes in order', () => {
    const s = setUp();
    s.h.start();
    assert.ok(s.until(() => s.h.phase === 'over', 400, careful(s)));
    assert.deepEqual(s.news.filter(([e]) => e === 'scene').map(([, d]) => d.scene), SCENES);
    assert.equal(s.count('alarm'), 0);
  });

  test('only gentle movement on green gets you anywhere', () => {
    const s = setUp();
    s.to('hall');
    s.run(1);
    assert.equal(s.h.progress, 0);
    s.until(() => s.h.light === 'red', 20, () => s.all('gentle'));
    const before = s.h.progress;
    assert.ok(before > 0);
    s.run(1.5, () => s.all('gentle'));
    assert.equal(s.h.progress, before, 'red stops everyone on the TV');
  });

  test('the third alarm restarts this scene, not the whole game', () => {
    const s = setUp();
    s.to('hall');
    for (let n = 1; n <= 3; n++) {
      s.run(1, () => s.all('gentle'));
      assert.equal(s.h.alarm('b', 'jolt'), true);
      assert.equal(s.h.alarms, 3 - n);
      if (n < 3) assert.ok(s.until(() => s.h.phase === 'play', 20));
    }
    assert.ok(s.until(() => s.h.phase === 'mugshots', 20));
    assert.ok(s.until(() => s.h.phase === 'play', 30));
    assert.equal(s.h.scene, 'hall'); assert.equal(s.h.alarms, 3); assert.equal(s.h.progress, 0);
    assert.equal(s.h.blame.get('b'), 3);
  });

  test('two people jolting together cost one alarm and are both named', () => {
    const s = setUp();
    s.to('gallery');
    s.h.alarm('a'); s.run(0.5);
    assert.equal(s.h.alarm('b', 'tilt'), true);
    assert.equal(s.h.alarm('a'), false, 'nobody is named twice');
    s.run(1);
    assert.equal(s.h.alarm('c'), false, 'too late to count');
    assert.equal(s.h.alarms, 2);
    assert.deepEqual(s.h.culprits.map((c) => c.id), ['a', 'b']);
  });

  test('nothing moves and nothing counts during the footage', () => {
    const s = setUp();
    s.to('escape');
    s.run(2, () => s.all('gentle'));
    s.h.alarm('a');
    const { clock } = s.h, { progress } = s.h;
    s.run(3, () => s.all('gentle'));
    assert.equal(s.h.clock, clock); assert.equal(s.h.progress, progress);
  });

  test('safe thieves can relax', () => {
    const s = setUp();
    s.to('gallery');
    s.run(SETTINGS.gallery.creep + 0.2, () => s.h.level('a', 'gentle'));
    assert.equal(s.count('safe'), 1);
    assert.equal(s.h.alarm('a'), false);
    assert.equal(s.h.phase, 'play', 'still waiting for the others');
  });

  test('the diamond needs everyone moving together', () => {
    const s = setUp();
    s.to('vault');
    s.run(3, () => { s.h.level('a', 'gentle'); s.h.level('b', 'gentle'); });
    assert.equal(s.h.lift, 0);
    s.run(SETTINGS.vault.lift + 0.2, () => s.all('gentle'));
    assert.equal(s.h.phase, 'clear');
  });

  test('the escape runs out of time, and someone always has the diamond', () => {
    const s = setUp();
    s.to('escape');
    const first = s.h.carrier;
    assert.ok(first);
    s.h.away(first);
    assert.ok(s.h.carrier && s.h.carrier !== first, 'it moves to someone else');
    assert.ok(s.until(() => s.h.phase === 'mugshots', 70));
    assert.ok(s.until(() => s.h.phase === 'play', 30));
    assert.equal(s.h.scene, 'escape'); assert.equal(s.h.clock, SETTINGS.escape.clock);
  });

  test('moving at the lighthouse only dims the beam', () => {
    const s = setUp();
    s.to('lighthouse');
    s.run(3, () => s.all('still'));
    const bright = s.h.hold;
    assert.ok(bright > 0.3);
    s.run(1, () => s.all('gentle'));
    assert.ok(s.h.hold < bright);
    assert.equal(s.h.alarm('a'), false);
    assert.ok(s.until(() => s.h.phase === 'over', 20, () => s.all('still')));
  });

  test('a dropped phone does not hold up the crew, and comes back where it was', () => {
    const s = setUp();
    s.to('gallery');
    s.run(5, () => s.all('gentle'));
    const kept = s.h.crew.get('c').progress;
    s.h.away('c');
    assert.ok(s.until(() => s.h.phase === 'clear', 30, () => { s.h.level('a', 'gentle'); s.h.level('b', 'gentle'); }));
    const again = setUp();
    again.to('gallery');
    again.run(5, () => again.all('gentle'));
    again.h.away('c'); again.run(2); again.h.ready('c');
    assert.ok(Math.abs(again.h.crew.get('c').progress - kept) < 0.01);
  });

  test('late arrivals wait for the next scene', () => {
    const s = setUp();
    s.to('gallery');
    s.h.ready('late');
    assert.equal(s.h.crew.get('late').waiting, true);
    assert.equal(s.h.alarm('late'), false);
    assert.ok(s.until(() => s.h.scene === 'hall', 60, () => s.all('gentle')));
    assert.equal(s.h.crew.get('late').waiting, false);
  });

  test('if everyone drops out, the game waits', () => {
    const s = setUp();
    s.to('escape');
    for (const id of ['a', 'b', 'c']) s.h.away(id);
    s.run(90);
    assert.equal(s.h.phase, 'play'); assert.equal(s.h.clock, SETTINGS.escape.clock);
    s.h.ready('a');
    assert.equal(s.h.carrier, 'a');
  });

  test('the call starts without a phone that never answers', () => {
    const s = setUp(['a', 'b']);
    s.h.join('ghost');
    s.h.start();
    s.run(20);
    assert.equal(s.h.scene, 'call');
    assert.ok(s.until(() => s.h.scene === 'gallery', SETTINGS.call.wait + 10));
  });
});
