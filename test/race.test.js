// Checks the Boat Race: its points, its courses, and whole races with pretend players.
import assert from 'node:assert/strict';
import test, { before } from 'node:test';
import RAPIER from '@dimforge/rapier3d-compat';
import { AWARDS, SPARE, Tally } from '../public/tv/games/boat-race/awards.js';
import { START, dice, makeCourse, whereIs } from '../public/tv/games/boat-race/course.js';
import { GrandPrix, RACES, ordinal, pointsFor } from '../public/tv/games/boat-race/rules.js';
import { playRace } from './play-race.js';

before(() => RAPIER.init());

const people = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

test('points go down with every place, and everyone gets at least 1', () => {
  for (let place = 1; place < 16; place++) assert.ok(pointsFor(place) >= pointsFor(place + 1));
  assert.equal(pointsFor(1), 10);
  assert.equal(pointsFor(16), 1);
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
});

test('three races are added up, and the last one counts double', () => {
  const prix = new GrandPrix({ races: 3 });
  for (const order of [['a', 'b', 'c'], ['b', 'a', 'c'], ['b', 'c', 'a']]) {
    assert.equal(prix.last, false);
    prix.startRace(['a', 'b', 'c']);
    order.forEach((id, i) => assert.equal(prix.finish(id), i + 1));
    prix.end(order);
  }
  assert.equal(prix.race, 3);
  assert.equal(RACES, 4);
  assert.equal(prix.last, true);
  assert.deepEqual(prix.standings().map((s) => [s.id, s.points]), [['b', 38], ['a', 30], ['c', 28]]);
});

test('a tie on points goes to whoever did better in the last race', () => {
  const prix = new GrandPrix();
  for (const order of [['a', 'b'], ['b', 'a']]) { prix.startRace(['a', 'b']); order.forEach((id) => prix.finish(id)); prix.end(order); }
  const [first, second] = prix.standings();
  assert.equal(first.points, second.points);
  assert.equal(first.id, 'b');
});

test('boats that are still on the way get a place, and someone who leaves does not', () => {
  const prix = new GrandPrix();
  prix.startRace(['a', 'b', 'c', 'd']);
  prix.finish('c');
  prix.leave('b');
  const result = prix.end(['c', 'd', 'b', 'a']);
  assert.deepEqual(result.map((r) => [r.id, r.place]), [['c', 1], ['d', 2], ['a', 3]]);
  assert.deepEqual(prix.standings().map((s) => s.id), ['c', 'd', 'a']);
});

test('the same number always makes the same course, and obstacles stay between the start and the finish', () => {
  for (const seed of [1, 22, 333]) {
    const a = makeCourse({ seed, players: 6, race: 1 }), b = makeCourse({ seed, players: 6, race: 1 });
    assert.deepEqual(a.items, b.items);
    assert.ok(new Set(a.items.map((i) => i.kind)).size >= 5, 'a course has at least 5 kinds of things in it');
    for (const item of a.items) {
      assert.ok(item.x > START && item.x < a.finish, `${item.kind} is on the course`);
      if (item.kind !== 'duck') continue;
      for (let t = 0; t < 12; t += 0.3) { const at = whereIs(item, t); assert.ok(Math.abs(at.z - a.center(at.x)) < a.half(at.x), 'ducks stay in the water'); }
    }
  }
});

for (const [n, seed] of [[2, 5], [6, 11], [16, 23]]) {
  test(`${n} pretend players all finish a race, and nobody leaves the river`, async () => {
    const r = await playRace(people(n), { seed });
    assert.equal(r.result.length, n);
    assert.deepEqual(r.result.map((x) => x.place), people(n).map((_, i) => i + 1));
    assert.ok(r.time > 35 && r.time < 100, `took ${r.time} seconds`);
    assert.equal(r.escaped, 0);
    assert.equal(r.bodies, 0, 'everything is tidied up afterwards');
  });
}

test('a player who never touches the phone still reaches the finish', async () => {
  const r = await playRace(people(3), { seed: 7, pilots: false });
  assert.equal(r.result.length, 3);
  assert.ok(r.time < 130, `took ${r.time} seconds`);
  assert.equal(r.escaped, 0);
});

test('nobody is out of it before the last race: second place in a two-player match can still win', () => {
  const prix = new GrandPrix({ races: 3 });
  for (const order of [['a', 'b'], ['a', 'b'], ['b', 'a']]) { prix.startRace(['a', 'b']); order.forEach((id) => prix.finish(id)); prix.end(order); }
  assert.equal(prix.standings()[0].id, 'b');
});

test('balloons bring a boat back to the group, but never past someone who was ahead', async () => {
  let rides = 0;
  const trips = new Map(), cheats = [];
  for (const seed of [3, 8, 14]) {
    await playRace(people(6), { seed, watch: {
      rescue(b) { if (b.trip.far) { rides++; trips.set(b, { ahead: b.trip.ahead, from: b.trip.from }); } },
      land(b, power, at) {
        const trip = trips.get(b);
        if (!trip || b.state !== 'race' || b.trip) return;
        trips.delete(b);
        for (const o of trip.ahead) { const { x } = o.body.translation(); if (o.state === 'race' && at.x > trip.from + 0.5 && at.x > x) cheats.push(`${b.id} passed ${o.id}`); }
      },
    } });
  }
  assert.ok(rides > 0, 'there was at least one ride to check');
  assert.deepEqual(cheats, []);
});

test('everyone gets one funny award, no two are the same, and each one is true', () => {
  for (let n = 2; n <= 16; n++) for (let seed = 1; seed <= 25; seed++) {
    const random = dice(seed * 100 + n), tally = new Tally(), ids = people(n);
    for (let i = 0; i < 20; i++) random();
    for (const id of ids) for (const { what } of AWARDS) if (what !== 'clean') for (let k = Math.floor(random() * 6); k; k--) tally.add(id, what);
    const list = tally.awards(ids);
    assert.deepEqual(list.map((a) => a.id), ids);
    assert.equal(new Set(list.map((a) => a.title)).size, n, 'all different');
    for (const { id, title } of list) {
      const award = AWARDS.find((a) => a.title === title);
      if (!award) { assert.ok(SPARE.some((a) => a.title === title)); continue; }
      const all = ids.map((p) => tally.of(p, award.what));
      assert.equal(tally.of(id, award.what), award.least ? Math.min(...all) : Math.max(...all), `${title} is true`);
    }
  }
});

test('awards still work when nothing happened, or when someone leaves', () => {
  const tally = new Tally();
  assert.equal(tally.awards(people(6)).length, 6);
  tally.add('p1', 'duck'); tally.add('p1', 'duck'); tally.add('p2', 'duck');
  assert.deepEqual(tally.awards(['p1', 'p2']).map((a) => [a.title, a.line]), [['Duck magnet', 'hit a duck twice'], ['Squeaky clean', 'only crashed once']]);
  tally.leave('p1');
  assert.equal(tally.of('p1', 'duck'), 0);
});
