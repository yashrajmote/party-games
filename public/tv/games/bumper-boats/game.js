// Bumper Boats on the TV: rounds, camera, riders, splashes and the winner screen.
// The rules are in rules.js and the way boats move is in sim.js.
import * as THREE from 'three';
import gsap from 'gsap';
import { beachBall, makeBalloon, makeClouds, makeDuck, makeIsland, makeRays, mesh } from '../../engine/scenery.js';
import { vinyl } from '../../engine/stage.js';
import { createSigns } from '../../engine/signs.js';
import { makeText, popIn, wave } from '../../engine/titles.js';
import { createWater } from '../../engine/water.js';
import { KINDS, buildBoat, buildCrown, buildRing } from '../../boats/boat.js';
import { Pilot } from './pilot.js';
import { createPool } from './pool.js';
import { freshRide, lookAtCamera, resetPose, rockBoat } from '../../boats/ride.js';
import { Match, winsNeeded } from './rules.js';
import { FEEL, SEA, Sim, poolSize } from './sim.js';
import { createWake } from '../../boats/wake.js';

const SEAT = -0.42; // how low riders sit in their boat
const FLOAT = -0.8; // how low players sit in their rubber ring
const DELAY_KEY = 'bumper-boats-delay';
const at = new THREE.Vector3();
const near = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

export function createBumperBoats({ stage, physics, effects, sound, hud, send, players }) {
  const { scene, camera } = stage;
  const world = new THREE.Group();
  scene.add(world);
  const wake = createWake(), pool = createPool(wake), sea = createWater({ level: SEA });
  world.add(pool.group, sea.mesh);
  const clouds = makeClouds(world);
  let clock = 0; // seconds since the game opened, slowed down in slow motion

  // ---------- Things around the pool ----------
  const drifting = [];
  const place = (object, x, z, scale, y = SEA) => { object.position.set(x, y, z); object.scale.setScalar(scale); world.add(object); return object; };
  place(makeIsland(3, 1), -24, -19, 1.7); place(makeIsland(2, 2), 25, -25, 1.9); place(makeIsland(1, 3), 3, -44, 2.2); place(makeIsland(2, 4), -46, -40, 2.4); place(makeIsland(1, 5), 48, -50, 2.4);
  const duck = place(makeDuck(), 15.5, -11, 1.7); duck.rotation.y = -0.7;
  drifting.push({ m: duck, sink: 0.25 });
  [['#ff4d5e', -15.5, -9, 1.3], ['#a45cff', 9.5, -16.5, 1.1], ['#2fc56d', -8, -19, 1.2]].forEach(([c, x, z, r]) => {
    const m = mesh(new THREE.SphereGeometry(r, 36, 24), vinyl('#ffffff', { map: beachBall(c) }), world, [x, SEA, z]);
    drifting.push({ m, sink: -r * 0.55, roll: true });
  });
  const balloons = [makeBalloon('#ff4d5e', '#fff6e3'), makeBalloon('#2f9bff', '#ffc21f'), makeBalloon('#a45cff', '#ff8fb8')];
  place(balloons[0], -17, -34, 1.5, 9); place(balloons[1], 19, -42, 1.7, 12); place(balloons[2], 38, -58, 1.9, 8);
  const balloonHome = balloons.map((b) => b.position.y);

  // ---------- Big 3D words ----------
  const words = {
    title: [makeText('BUMPER', { size: 1.5, color: '#ffd12e', edge: '#e8702a' }), makeText('BOATS', { size: 1.5, color: '#ff4d5e', edge: '#9c1f4d' })],
    win: makeText('CHAMPION!', { size: 1.25, color: '#ffd12e', edge: '#e8702a' }),
  };
  const [bumperWord, boatsWord] = words.title, titleGroup = new THREE.Group();
  bumperWord.position.y = 1.05; boatsWord.position.y = -0.85;
  titleGroup.add(bumperWord, boatsWord);
  const signs = createSigns(world);
  signs.add(titleGroup);
  words.win.visible = false;
  world.add(words.win);

  // ---------- Winner's podium ----------
  const podium = new THREE.Group();
  const goldy = vinyl('#ffc21f', { metalness: 0.25, roughness: 0.25 });
  mesh(new THREE.CylinderGeometry(2.3, 2.5, 0.7, 64), vinyl('#ff4d5e'), podium, [0, 0.1, 0]);
  mesh(new THREE.CylinderGeometry(1.6, 1.75, 0.7, 64), vinyl('#ffffff'), podium, [0, 0.75, 0]);
  mesh(new THREE.CylinderGeometry(1.0, 1.1, 0.7, 64), goldy, podium, [0, 1.4, 0]);
  for (const [r, y] of [[2.32, 0.45], [1.62, 1.1], [1.02, 1.75]]) mesh(new THREE.TorusGeometry(r, 0.07, 12, 72).rotateX(Math.PI / 2), goldy, podium, [0, y, 0]);
  const PODIUM_TOP = 1.75;
  const rays = makeRays();
  rays.position.set(0, 3.4, -14);
  const crown = buildCrown();
  podium.visible = rays.visible = false;
  world.add(podium, rays);

  // ---------- What is going on ----------
  const seats = new Map(); // id -> { view, sim boat, rider } for everyone in a boat this round
  const swimmers = new Map(); // id -> { ring, slot } for everyone in the sea
  const kinds = new Map(); // id -> which animal, kept for the whole match
  let sim = null, match = null, phase = 'intro', speed = 1, champion = null, warned = false;
  let delay = Number(localStorage.getItem(DELAY_KEY) ?? FEEL.seenDelay);
  if (!(delay >= 0 && delay <= 0.4)) delay = FEEL.seenDelay;
  let jobs = [], realTime = 0; // things to do later, in real seconds
  const later = (seconds, run) => { jobs.push({ time: realTime + seconds, run }); };
  const info = (id) => players.get(id)?.info;
  const rider = (id) => players.get(id)?.character;
  const ready = () => [...players.values()].filter((p) => p.info.connected && p.info.ready).map((p) => p.info.id);

  function tell() {
    const alive = match ? [...match.alive] : [];
    send('game', {
      phase, round: match?.round ?? 0, need: match?.need ?? 3, playing: [...seats.keys()], alive,
      wins: Object.fromEntries(match?.wins ?? []), winner: champion ?? (phase === 'over' ? roundWinner : null),
    });
    showScores();
  }
  function showScores() {
    if (!match) return;
    hud.scores([...players.values()].filter((p) => match?.wins.has(p.info.id)).map((p) => ({
      id: p.info.id, name: p.info.name, color: p.info.color, picture: p.picture, wins: match.wins.get(p.info.id) ?? 0,
      afloat: phase === 'final' || phase === 'over' || match.alive.has(p.info.id),
    })), match?.need ?? 3);
  }
  let roundWinner = null;

  // ---------- Camera ----------
  const cam = { pos: new THREE.Vector3(0, 6, 30), look: new THREE.Vector3(0, 1, 0), swoop: null };
  function overview() { // sees the whole pool, and moves closer as it shrinks
    const r = Math.max(4.4, pool.radius), far = (r * 0.7 + 3.1) / 0.287;
    at.set(0, 0, 0);
    const list = sim ? sim.floating() : [];
    for (const b of list) at.add(b.body.translation());
    if (list.length) at.multiplyScalar(0.16 / list.length);
    return { look: new THREE.Vector3(at.x, -0.4, at.z + 0.55), pos: new THREE.Vector3(at.x * 1.2, far * 0.68, at.z + far * 0.74) };
  }
  function moveCamera(dt) {
    let goal = cam.swoop?.();
    let rate = cam.rate ?? 3;
    if (!goal) { goal = overview(); rate = 2.4; }
    cam.pos.lerp(goal.pos, 1 - Math.exp(-rate * dt));
    cam.look.lerp(goal.look, 1 - Math.exp(-rate * dt));
    camera.position.copy(cam.pos);
    camera.lookAt(cam.look);
  }
  function jumpCamera() { const g = cam.swoop?.() ?? overview(); cam.pos.copy(g.pos); cam.look.copy(g.look); }

  // ---------- Rounds ----------
  function startMatch() {
    champion = null; roundWinner = null;
    podium.visible = rays.visible = words.win.visible = false;
    crown.removeFromParent();
    hud.clear();
    match = new Match({ need: winsNeeded(ready().length) });
    let n = 0;
    for (const id of players.keys()) if (!kinds.has(id)) { while ([...kinds.values()].includes(KINDS[n % KINDS.length]) && n < KINDS.length) n++; kinds.set(id, KINDS[n++ % KINDS.length]); }
    newRound(true);
  }

  function clearRound() {
    for (const s of seats.values()) s.view.dispose();
    seats.clear();
    sim?.dispose();
    sim = null;
    wake.clear();
  }

  function newRound(first = false) {
    const ids = ready();
    if (ids.length < 2) { phase = 'closing'; send('mode', 'lobby'); return; }
    clearRound();
    jobs = [];
    speed = 1; warned = false; roundWinner = null; cam.swoop = null;
    hud.big(null); hud.warn(null);
    const radius = poolSize(ids.length);
    pool.radius = radius; pool.u.uDanger.value = 0; pool.u.uNext.value = 99; pool.u.uFlow.value = 0;
    sim = new Sim({ RAPIER: physics.RAPIER, world: physics.world, radius, height: (x, z) => pool.heightAt(x, z, clock), seaHeight: (x, z) => sea.heightAt(x, z, clock), on: happenings });
    sim.seenDelay = delay;
    match.startRound(ids);
    ids.forEach((id, i) => {
      leaveSea(id);
      const p = players.get(id), c = p.character, boat = sim.addBoat(id, i, ids.length), view = buildBoat(p.info.color, kinds.get(id) ?? KINDS[i % KINDS.length]);
      world.add(view.group, view.pad);
      const seat = { id, boat, view, c, lift: 11 + i * (ids.length > 8 ? 0.9 : 1.6), fall: 0, ...freshRide(boat.yaw), pilot: p.info.bot ? new Pilot(id) : null, thrown: false };
      seats.set(id, seat);
      p.hideTag = false;
      c.root.visible = true;
      resetPose(c);
      seatRider(seat);
      c.moveTo(0, 0);
    });
    phase = 'ready';
    for (const id of players.keys()) if (!seats.has(id)) { goToSea(id); players.get(id).hideTag = false; }
    stage.view.x = 0; stage.view.y = 0;
    sound.music({ tempo: 118, volume: 0.75 });
    tell();
    hud.corner(null);
    const wait = first ? 6.2 : 2.6;
    if (first) {
      cam.rate = 1.15;
      cam.swoop = () => ({ pos: new THREE.Vector3(6, 4.6, 21), look: new THREE.Vector3(0, 2.6, 0) });
      cam.pos.set(-30, 3, 27); cam.look.set(0, 2.5, 0);
      later(0.6, () => { signs.show(titleGroup, 0.75); titleGroup.scale.setScalar(1); titleGroup.userData.turn = 0; popIn(bumperWord); popIn(boatsWord, { delay: 0.35 }); sound.play('whoosh'); });
      later(1.1, () => hud.help([['Hold Spin', 'to turn your boat', '#2f9bff'], ['Hold Dash', 'then let go to launch', '#ff4d5e'], ['Stay in the pool', `First to ${match.need} wins takes it`, '#ffc21f']]));
      later(3.9, () => { cam.swoop = null; signs.shrink(titleGroup); });
      later(wait + 1.8, () => hud.help(null));
    } else jumpCamera();
    later(0.4, () => hud.corner(`Round ${match.round}`));
    [3, 2, 1].forEach((n, i) => later(wait + i * 0.85, () => { signs.count(n); sound.play('count'); }));
    later(wait + 2.55, () => {
      signs.count('go'); sound.play('go');
      phase = 'play'; sim.running = true;
      sound.music({ tempo: 132, volume: 1 });
      tell();
    });
  }

  function endRound({ winner, match: matchWinner }) {
    phase = 'over'; roundWinner = winner;
    sim.finish();
    pool.u.uDanger.value = 0;
    hud.warn(null);
    later(0.35, () => {
      for (const p of players.values()) p.hideTag = true; // the big name takes over
      speed = 1;
      if (winner && info(winner)) {
        const { name, color } = info(winner), seat = seats.get(winner);
        hud.big(name, { line: matchWinner ? 'wins the match!' : 'wins the round!', color });
        rider(winner)?.react('laughing', 3.4);
        sound.play('cheer');
        if (seat && !seat.thrown) {
          cam.rate = 3.2;
          cam.swoop = () => { const p = seat.view.group.position; return { pos: new THREE.Vector3(p.x * 0.8, p.y + 5.2, p.z + 9.5), look: new THREE.Vector3(p.x, p.y + 0.1, p.z) }; };
          seat.party = true;
          later(0.2, () => effects.burst('confetti', at.copy(seat.view.group.position).setY(1.5).clone(), { count: 110 }));
        }
      } else { hud.big('Draw!', { line: 'nobody gets the point', color: '#fff6e3' }); sound.play('dizzy'); }
      tell();
    });
    sound.music({ volume: 0.4 });
    later(4.4, () => (matchWinner ? hud.wipe('And the winner is...', () => finale(matchWinner)) : newRound()));
  }

  function finale(id) {
    if (!info(id)) { phase = 'closing'; send('mode', 'lobby'); return; }
    phase = 'final'; champion = id;
    clearRound();
    jobs = []; speed = 1;
    hud.big(null); hud.corner(null);
    pool.radius = 5.4 + Math.max(0, players.size - 9) * 0.22;
    podium.visible = rays.visible = words.win.visible = true;
    podium.position.y = 0;
    leaveSea(id);
    const c = rider(id);
    resetPose(c);
    Object.assign(c.spot, { x: 0, y: PODIUM_TOP, z: 0, yaw: 0 });
    c.moveTo(0, 0);
    players.get(id).hideTag = true;
    c.head.group.add(crown);
    crown.position.set(0, 0.86, -0.04); crown.rotation.set(-0.12, 0, 0);
    gsap.from(crown.position, { y: 5, duration: 1.1, delay: 1.1, ease: 'bounce.out' });
    for (const other of players.keys()) if (other !== id) { swimmers.has(other) || goToSea(other); }
    [...swimmers.values()].forEach((s, i) => { s.slot = finaleSlot(i); });
    for (const other of swimmers.keys()) { arriveInSea(other); }
    words.win.position.set(0, 5.95, -1.2);
    popIn(words.win, { delay: 1.0 });
    cam.rate = 0.9;
    cam.pos.set(0, 9, 26); cam.look.set(0, 4, 0);
    cam.swoop = () => ({ pos: new THREE.Vector3(Math.sin(clock * 0.25) * 1.6, 4.6, 17.6), look: new THREE.Vector3(0, 3.25, 0) });
    sound.music({ tempo: 126, volume: 0.8 });
    later(0.7, () => {
      const { name, color } = info(id), top = match.topSplasher(), who = top && info(top.id);
      hud.big(name, { line: who ? `Most splashes: ${who.name}, with ${top.count}` : 'wins the match!', color, low: true });
      sound.play('win'); sound.play('cheer');
      c.react('laughing', 4);
    });
    const party = () => {
      if (phase !== 'final') return;
      for (const x of [-4.6, 4.6]) effects.burst('confetti', new THREE.Vector3(x, 0.3, 0.6), { count: 70, power: 1.05 });
      sound.play('pop', { pitch: 0.7 });
      c.jump(0.35);
      const sad = [...swimmers.keys()][Math.floor(Math.random() * swimmers.size)];
      rider(sad)?.react(Math.random() < 0.6 ? 'crying' : 'angry', 2.4);
      later(3.2, party);
    };
    later(1.2, party);
    tell();
  }

  // ---------- Riders and swimmers ----------
  function seatRider(seat) {
    const p = seat.boat.body.translation(), v = seat.boat.body.linvel();
    Object.assign(seat.c.spot, { x: p.x - Math.sin(seat.boat.yaw) * 0.06, y: p.y + seat.lift + SEAT, z: p.z - Math.cos(seat.boat.yaw) * 0.06, yaw: seat.boat.yaw });
    Object.assign(seat.c.carry, { x: v.x, y: v.y - seat.fall, z: v.z });
  }

  // Players who are out float beside the pool, left and right in turn.
  function slotFor(i) {
    const side = i % 2 ? 1 : -1, row = Math.floor(i / 2), a = [0.12, 0.62, -0.36, 1.05, -0.8, 1.42, -1.2, 0.36][row % 8];
    return { side, a, gap: 2.6 };
  }
  // On the winner screen they sulk around the podium instead.
  const finaleSlot = (i) => ({ side: i % 2 ? 1 : -1, a: [0.3, 0.78, -0.16, -0.6, 1.12, -1.02, -1.4, 1.4][Math.floor(i / 2) % 8], gap: -1.35 });
  function slotSpot({ side, a, gap }) { const r = pool.radius + gap; return { x: side * Math.cos(a) * r, z: Math.sin(a) * r }; }

  const levelAt = (x, z) => (phase === 'final' ? pool : sea).heightAt(x, z, clock);

  function goToSea(id) {
    const p = players.get(id);
    if (!p || swimmers.has(id)) return;
    const used = new Set([...swimmers.values()].map((s) => s.n));
    let n = 0; while (used.has(n)) n++;
    const ring = buildRing(p.info.color);
    world.add(ring);
    swimmers.set(id, { ring, n, slot: slotFor(n), rise: 0 });
    arriveInSea(id);
  }
  function arriveInSea(id) {
    const s = swimmers.get(id), p = players.get(id);
    if (!s || !p) return;
    const c = p.character, spot = slotSpot(s.slot);
    resetPose(c);
    s.rise = 1; // pops up from under the water
    Object.assign(c.spot, { x: spot.x, z: spot.z, y: levelAt(spot.x, spot.z) + FLOAT - 2, yaw: -spot.x * 0.05 });
    c.moveTo(0, 0);
    c.root.visible = true;
    p.hideTag = phase === 'over' || phase === 'final';
    gsap.to(s, { rise: 0, duration: 0.9, delay: 0.1 + Math.random() * 0.2, ease: 'back.out(2.2)' });
    c.pose.arms = 0.45;
  }
  function leaveSea(id) {
    const s = swimmers.get(id);
    if (!s) return;
    gsap.killTweensOf(s);
    s.ring.removeFromParent(); s.ring.geometry.dispose(); s.ring.material.map.dispose(); s.ring.material.dispose();
    swimmers.delete(id);
  }

  // ---------- Things the boats do ----------
  const happenings = {
    launch(boat, power) {
      const seat = seats.get(boat.id);
      sound.play('launch', { power });
      gsap.killTweensOf(seat.c.pose, 'arms');
      gsap.fromTo(seat.c.pose, { arms: 0.5 + power * 0.8 }, { arms: 0, duration: 0.5 + power * 0.7, ease: 'power2.in' });
      seat.c.knock(-Math.sin(boat.yaw), -Math.cos(boat.yaw), 3 + power * 6);
      seat.pitchV -= 2 + power * 4;
      if (power > 0.45) { const p = boat.body.translation(); effects.burst('splash', at.set(p.x - Math.sin(boat.yaw) * 1.1, 0.1, p.z - Math.cos(boat.yaw) * 1.1).clone(), { count: 12 + power * 14, size: 0.24 }); }
    },
    bump(hitter, target, power, where) {
      const strong = Math.min(1, power / 13), a = seats.get(hitter.id), b = seats.get(target.id);
      sound.play('bump', { power: 0.3 + strong * 0.7 });
      wake.ripple(where.x, where.z, 0.5 + strong, 1.5 + strong * 2);
      const p = hitter.body.translation(), q = target.body.translation(), far = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      const x = (q.x - p.x) / far, z = (q.z - p.z) / far;
      b.c.knock(x, z, 4 + strong * 11); a.c.knock(x, z, 2 + strong * 5);
      b.pitchV += (x * Math.sin(b.yaw) + z * Math.cos(b.yaw)) * power * 0.35; b.rollV -= (x * Math.cos(b.yaw) - z * Math.sin(b.yaw)) * power * 0.35;
      if (power > 5) {
        effects.burst('stars', at.set(where.x, 0.9, where.z).clone(), { count: 5 + strong * 8, color: info(hitter.id)?.color });
        effects.burst('splash', at.set(where.x, 0.1, where.z).clone(), { count: 10 + strong * 16, size: 0.26 });
        stage.shake(0.12 + strong * 0.28);
        b.c.react(power > 9.5 ? (Math.random() < 0.5 ? 'dizzy' : 'hurt') : 'shocked', 1.3);
        send('buzz', { id: target.id, ms: 60 + strong * 140 }); send('buzz', { id: hitter.id, ms: 40 });
      }
    },
    warn() { warned = true; },
    shrink() {
      warned = false;
      hud.warn(null);
      sound.play('deflate');
      stage.shake(0.4);
      for (let i = 0; i < 7; i++) { const t = (i / 7) * Math.PI * 2 + Math.random(); effects.burst('splash', new THREE.Vector3(Math.cos(t) * pool.radius, 0.1, Math.sin(t) * pool.radius), { count: 14, size: 0.36 }); }
      if (sim.shrinks === FEEL.shrinkAt.length) sound.music({ tempo: 150 });
    },
    out(boat, by, dir) {
      const { id } = boat, seat = seats.get(id), v = boat.body.linvel();
      seat.thrown = true;
      seat.c.fling({ x: v.x * 1.15 + dir.x, y: 6.5, z: v.z * 1.15 + dir.z });
      seat.c.react('shocked', 3);
      sound.play('shocked'); sound.play('splash', { power: 0.5 });
      const p = boat.body.translation();
      effects.burst('splash', new THREE.Vector3(p.x, 0.1, p.z), { count: 30, size: 0.36 });
      send('buzz', { id, ms: 350 });
      if (!match.out(id, sim.time, by)) return;
      const name = info(id)?.name, bumper = by && info(by);
      hud.toast(bumper ? `${bumper.name} splashed ${name}!` : `${name} went over the edge!`, bumper ? bumper.color : info(id)?.color);
      if (match.alive.size === 1) { // the final knockout, in slow motion
        speed = 0.22;
        cam.rate = 2.6;
        cam.swoop = () => { const t = seat.c.torso.translation(); return { pos: new THREE.Vector3(t.x * 0.75, Math.max(3.4, t.y + 4.6), t.z + 11.5), look: new THREE.Vector3(t.x * 0.95, Math.max(-1.6, t.y), t.z) }; };
        later(1.5, () => { speed = 1; });
      }
      tell();
    },
    splash(boat, p, power) {
      effects.burst('splash', new THREE.Vector3(p.x, SEA + 0.1, p.z), { count: 44, size: 0.5 });
      sound.play('splash', { power: Math.min(1, 0.5 + power / 20) });
      stage.shake(0.22);
    },
  };

  // The boats and riders move together, 120 times a second.
  const stopStep = physics.onStep((dt) => {
    if (sim) {
      for (const s of seats.values()) {
        s.pilot?.update(sim, dt);
        if (s.lift > 0) {
          s.fall += 20 * dt; s.lift -= s.fall * dt;
          if (s.lift <= 0) {
            const p = s.boat.body.translation();
            effects.burst('splash', new THREE.Vector3(p.x, 0.1, p.z), { count: 26, size: 0.36 });
            wake.ripple(p.x, p.z, 1.3, 3.2);
            sound.play('splash', { power: 0.55 });
            stage.shake(0.14);
            s.boat.body.setLinvel({ x: 0, y: -2.6, z: 0 }, true);
            s.lift = s.fall = 0;
            s.c.knock(0, 0, 7);
          }
        }
      }
      sim.step(dt);
      for (const s of seats.values()) if (!s.thrown) seatRider(s);
    }
    for (const [id, s] of swimmers) {
      const c = rider(id);
      if (!c) continue;
      const want = slotSpot(s.slot), k = 1 - Math.exp(-dt * 2.5);
      c.spot.x += (want.x - c.spot.x) * k; c.spot.z += (want.z - c.spot.z) * k;
      c.spot.y = levelAt(c.spot.x, c.spot.z) + FLOAT - s.rise * 2.2;
    }
  });

  // ---------- Every frame ----------
  function drawSeat(s, dt, time) {
    const { boat, view, c } = s, p = boat.body.translation(), v = boat.body.linvel(), fast = Math.hypot(v.x, v.z), floating = boat.state === 'float';
    view.group.position.set(p.x, p.y + s.lift, p.z);
    view.pad.visible = floating && s.lift <= 0 && phase !== 'over';
    if (floating) {
      rockBoat(s, dt, { boat, group: view.group, heightAt: (x, z) => pool.heightAt(x, z, clock), nose: boat.charge * 0.07 });
      const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
      view.pad.position.set(p.x, 0, p.z); view.pad.rotation.y = s.yaw;
      // Foam behind the motor and around the hull.
      if (s.lift <= 0) {
        const f = Math.min(1, fast / 8), stern = 0.95;
        wake.foam(p.x - sin * stern, p.z - cos * stern, 0.36 + f * 0.22, (0.5 + f * 9) * dt);
        wake.foam(p.x, p.z, 1.3, 1.5 * dt);
        if (fast > 7 && Math.random() < dt * 9) effects.burst('splash', new THREE.Vector3(p.x - sin * 1.1, 0.05, p.z - cos * 1.1), { count: 5, size: 0.2 });
      }
      if (!s.thrown) {
        const { pose } = c;
        lookAtCamera(c, boat, camera, dt);
        pose.crouch = near(pose.crouch, boat.charge * 0.55, 12, dt);
        pose.lean = near(pose.lean, boat.charge * 0.3 - (boat.dashing > 0 ? 0.3 : 0), 10, dt);
        pose.roll = near(pose.roll, -boat.turn * 0.07, 8, dt);
        if (s.party) { pose.dance = 1.6; pose.arms = 1.1 + Math.sin(time * 9) * 0.2; }
      }
    } else view.group.quaternion.copy(boat.body.rotation());
    view.update(dt, { charge: boat.charge, speed: fast, time });
    // The rider has hit the sea: a splash, then they pop up in a rubber ring.
    if (s.thrown && !s.wet && c.torso.translation().y < SEA + 0.1) {
      s.wet = true;
      const t = c.torso.translation();
      effects.burst('splash', new THREE.Vector3(t.x, SEA + 0.1, t.z), { count: 50, size: 0.55 });
      sound.play('splash');
      c.root.visible = false;
      const p2 = players.get(s.id);
      if (p2) p2.hideTag = true;
      later(0.75, () => { if (players.has(s.id) && seats.get(s.id) === s) { goToSea(s.id); rider(s.id)?.react(Math.random() < 0.5 ? 'crying' : 'angry', 2.2); } });
    }
  }

  function update(dt, time) {
    const slow = dt * speed;
    realTime += dt; clock += slow;
    const due = jobs.filter((j) => j.time <= realTime);
    if (due.length) { jobs = jobs.filter((j) => j.time > realTime); for (const j of due) j.run(); }

    pool.update(clock); sea.update(clock);
    clouds.update(slow);
    if (sim) {
      pool.radius = sim.radius;
      const next = sim.nextShrink, danger = phase === 'play' && next && next.in <= FEEL.warning;
      pool.u.uNext.value = danger ? next.radius : 99;
      pool.u.uDanger.value = danger ? 0.8 + 0.2 * Math.sin(time * 9) : 0;
      if (danger && warned) {
        const n = Math.max(1, Math.ceil(next.in));
        if (n !== sim.lastBeep) { sim.lastBeep = n; hud.warn(`Pool deflating in ${n}`); sound.play('alarm'); }
      }
      if (phase === 'play' && sim.time > FEEL.currentAt && !sim.plug) { sim.plug = true; hud.warn('Hold on! The current is pulling!'); sound.play('alarm'); later(3, () => hud.warn(null)); }
      if (phase === 'play' && sim.time > FEEL.currentAt) pool.u.uFlow.value += slow * 0.9;
      const result = phase === 'play' ? match.check(sim.time) : null;
      for (const s of seats.values()) drawSeat(s, slow, time);
      if (result) endRound(result);
    }
    for (const [id, s] of swimmers) {
      const c = rider(id);
      if (!c) continue;
      const { x, z } = c.spot, y = levelAt(x, z) - s.rise * 2.2;
      s.ring.position.set(x, y + 0.08, z);
      s.ring.rotation.set(Math.sin(clock * 1.7 + s.n) * 0.12, clock * 0.3 + s.n, Math.cos(clock * 1.4 + s.n) * 0.12);
      c.pose.look = near(c.pose.look, 0, 4, dt);
      c.pose.nod = near(c.pose.nod, phase === 'final' ? -0.12 : -0.42, 4, dt);
    }
    drifting.forEach(({ m, sink, roll }, i) => {
      m.position.y = sea.heightAt(m.position.x, m.position.z, clock) - sink;
      m.rotation.x = Math.sin(clock * 0.8 + i) * 0.1; m.rotation.z = Math.cos(clock * 0.7 + i) * 0.1;
      if (roll) m.rotation.y = clock * 0.1 + i;
    });
    balloons.forEach((b, i) => { b.position.y = balloonHome[i] + Math.sin(clock * 0.4 + i * 2) * 0.8; });
    if (phase === 'final') {
      wave(words.win, time);
      rays.rotation.z = time * 0.12;
      const c = rider(champion);
      if (c) { c.pose.dance = 1.8; c.pose.arms = 0.95 + Math.sin(time * 7) * 0.25; }
    }
    moveCamera(dt);
    if (phase === 'final') { rays.lookAt(camera.position); rays.rotateZ(time * 0.12); }
    signs.update(camera);
    if (titleGroup.visible) { wave(bumperWord, time); wave(boatsWord, time + 1); }
    wake.draw(slow);
  }

  return {
    ready: prepare(),
    get speed() { return speed; },
    get over() { return phase === 'final'; },
    get state() { return { phase, sim, match, seats, swimmers, cam }; },
    begin() { startMatch(); },
    async rematch() { startMatch(); },
    button(id, button, down) { if (!info(id)?.bot) sim?.button(id, button, down); },
    changeDelay(by) {
      delay = Math.min(0.4, Math.max(0, Math.round((delay + by) * 100) / 100));
      localStorage.setItem(DELAY_KEY, delay);
      if (sim) sim.seenDelay = delay;
      return delay;
    },
    // The list of players changed: put newcomers in the sea until the next round.
    sync() {
      if (!match) return;
      for (const id of players.keys()) if (!seats.has(id) && !swimmers.has(id) && id !== champion) goToSea(id);
      tell();
    },
    leave(id) {
      if (champion === id) crown.removeFromParent();
      match?.leave(id, sim?.time ?? 0);
      const seat = seats.get(id);
      if (seat) {
        const p = seat.view.group.position;
        effects.burst('puff', p.clone(), { count: 20, size: 0.9 });
        seat.view.dispose(); seats.delete(id); sim.removeBoat(id);
      }
      leaveSea(id); kinds.delete(id);
    },
    update, showScores,
    dispose() {
      stopStep();
      clearRound();
      for (const id of [...swimmers.keys()]) leaveSea(id);
      crown.removeFromParent();
      jobs = [];
      sound.music(null);
      for (const p of players.values()) { p.hideTag = false; resetPose(p.character); }
      world.removeFromParent();
      world.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } } });
      wake.dispose();
    },
  };

  // Get every material ready while the screen is covered, so nothing stutters later.
  async function prepare() {
    const kindsToTry = KINDS.map((k) => buildBoat('#ff4d5e', k)), ring = buildRing('#ff4d5e'), shown = [...signs.all, words.win, podium, rays];
    for (const b of kindsToTry) world.add(b.group, b.pad);
    world.add(ring, crown);
    for (const s of shown) s.visible = true;
    pool.radius = 8;
    camera.position.set(0, 20, 24); camera.lookAt(0, 0, 0);
    await stage.renderer.compileAsync(scene, camera);
    stage.composer.render(0);
    for (const s of shown) s.visible = false;
    for (const b of kindsToTry) b.dispose();
    ring.removeFromParent(); crown.removeFromParent();
  }
}
