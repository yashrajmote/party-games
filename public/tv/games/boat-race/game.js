// The Boat Race on the TV: three races, the camera, obstacles hitting people, and the podium.
// The course is made in course.js, boats move in sim.js, and points are counted in rules.js.
import * as THREE from 'three';
import gsap from 'gsap';
import { createSigns } from '../../engine/signs.js';
import { beachBall, makeBalloon, makeClouds, makeDuck, makeIsland, makeRays, mesh } from '../../engine/scenery.js';
import { mergeByMaterial, vinyl } from '../../engine/stage.js';
import { makeText, popIn, wave } from '../../engine/titles.js';
import { createWater } from '../../engine/water.js';
import { KINDS, buildBoat, buildCrown, buildRing } from '../../boats/boat.js';
import { freshRide, lookAtCamera, resetPose, rockBoat } from '../../boats/ride.js';
import { createWake } from '../../boats/wake.js';
import { Tally } from './awards.js';
import { SEA, START, makeCourse, smooth } from './course.js';
import { RacePilot } from './pilot.js';
import { GrandPrix, ordinal } from './rules.js';
import { RaceSim } from './sim.js';
import { createTrack, riverHeight } from './track.js';

const SEAT = -0.42, FLOAT = -0.8; // how low people sit in a boat, and in a rubber ring
const VIEW = new THREE.Vector3(7, 18, 24.5); // where the camera is, compared with what it looks at
const at = new THREE.Vector3();
const COUNT = 4.3; // the countdown sits to the right, so it doesn't cover the boats
const near = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

export function createBoatRace({ stage, physics, effects, sound, hud, send, players }) {
  const { scene, camera, sun, sky } = stage;
  const world = new THREE.Group();
  scene.add(world);
  const wake = createWake(28, 640, 2), sea = createWater({ level: SEA });
  world.add(sea.mesh);
  const far = new THREE.Group(); // clouds and balloons drift along with the camera
  world.add(far);
  const clouds = makeClouds(far);
  let clock = 0;

  // The sun has to light a bigger area here, and travel with the race.
  const shade = sun.shadow.camera, before = { position: sun.position.clone(), target: sun.target.position.clone(), box: [shade.left, shade.right, shade.top, shade.bottom, shade.far] };
  const SHADOW = 23, toSun = new THREE.Vector3(-7, 14, 11).normalize(), sunRight = new THREE.Vector3(0, 1, 0).cross(toSun).normalize(), sunUp = toSun.clone().cross(sunRight);
  const setShade = (l, r, t, b, f) => { Object.assign(shade, { left: l, right: r, top: t, bottom: b, far: f }); shade.updateProjectionMatrix(); };
  setShade(-SHADOW, SHADOW, SHADOW, -SHADOW, 70);
  function aimSun(spot) { // moves in whole shadow pixels, so shadow edges don't crawl
    const px = (SHADOW * 2) / sun.shadow.mapSize.x, snap = (v) => Math.round(v / px) * px;
    sun.target.position.copy(sunRight).multiplyScalar(snap(spot.dot(sunRight))).addScaledVector(sunUp, snap(spot.dot(sunUp))).addScaledVector(toSun, spot.dot(toSun));
    sun.position.copy(sun.target.position).addScaledVector(toSun, 34);
  }

  // ---------- Things along the way ----------
  const drifting = [];
  const place = (object, x, z, scale, y = SEA) => { object.position.set(x, y, z); object.scale.setScalar(scale); world.add(object); return object; };
  for (let i = 0; i < 12; i++) place(makeIsland(1 + (i % 3), i + 1), -18 + i * 31, -20 - ((i * 17) % 22), 1.5 + (i % 4) * 0.3);
  for (let i = 0; i < 9; i++) {
    const x = 6 + i * 40, z = 14.5 + (i % 3) * 1.6;
    if (i % 3 === 1) { const d = place(makeDuck(), x, z, 1.2); d.rotation.y = 1.2 + i; drifting.push({ m: d, sink: 0.25 }); } else drifting.push({ m: mesh(new THREE.SphereGeometry(1, 32, 22), vinyl('#ffffff', { map: beachBall(['#ff4d5e', '#a45cff', '#2fc56d'][i % 3]) }), world, [x, SEA, z], 1.15), sink: -0.6, roll: true });
  }
  const balloons = [['#ff4d5e', '#fff6e3', -22, 9, -44], ['#2f9bff', '#ffc21f', 14, 13, -52], ['#a45cff', '#ff8fb8', 38, 8, -48]].map(([a, b, x, y, z]) => { const m = makeBalloon(a, b); m.position.set(x, y, z); m.scale.setScalar(1.7); far.add(m); return { m, y }; });

  // ---------- Words, podium and party balloons ----------
  const boatWord = makeText('BOAT', { size: 1.5, color: '#2fc56d', edge: '#156b46' }), raceWord = makeText('RACE', { size: 1.5, color: '#ff4d5e', edge: '#9c1f4d' }), titleGroup = new THREE.Group();
  boatWord.position.y = 1.05; raceWord.position.y = -0.85; titleGroup.add(boatWord, raceWord);
  const signs = createSigns(world);
  signs.add(titleGroup);
  const winWord = makeText('CHAMPION!', { size: 1.2, color: '#ffd12e', edge: '#e8702a' });
  const banners = [makeText('START', { size: 1.15, color: '#ffffff', edge: '#ff4d5e' }), makeText('FINISH', { size: 1.15, color: '#ffd12e', edge: '#1b1d4d' })];
  for (const b of banners) { b.rotation.y = 0.28; world.add(b); }
  const podium = new THREE.Group(), gold = vinyl('#ffc21f', { metalness: 0.25, roughness: 0.25 });
  const STEPS = [{ x: 0, y: 2.0, color: '#ffc21f' }, { x: -2.5, y: 1.35, color: '#c9d3ea' }, { x: 2.5, y: 0.85, color: '#e3935a' }];
  STEPS.forEach((s, i) => {
    mesh(new THREE.CylinderGeometry(1.12, 1.22, s.y + 0.6, 48), vinyl(s.color, { metalness: 0.2, roughness: 0.28 }), podium, [s.x, (s.y - 0.6) / 2, 0]);
    mesh(new THREE.TorusGeometry(1.12, 0.07, 12, 60).rotateX(Math.PI / 2), gold, podium, [s.x, s.y, 0]);
    const n = makeText(String(i + 1), { size: 0.72, color: '#ffffff', edge: '#1b1d4d' }); n.position.set(s.x, i ? s.y * 0.5 + 0.1 : 1.5, 1.24); podium.add(n);
  });
  const rays = makeRays(), crown = buildCrown();
  podium.visible = rays.visible = winWord.visible = false;
  world.add(podium, rays, winWord);
  const string = vinyl('#ffffff');
  function partyBalloons(color) { // carry a boat that fell too far behind
    const g = new THREE.Group();
    [[color, 0, 3.5, 0], ['#ffc21f', -0.62, 3.05, 0.2], ['#2f9bff', 0.6, 3.1, -0.1], ['#ff8fb8', 0.05, 2.9, 0.6]].forEach(([c, x, y, z]) => {
      mesh(new THREE.SphereGeometry(0.5, 24, 18), vinyl(c, { roughness: 0.2 }), g, [x, y, z], [1, 1.18, 1]);
      const top = new THREE.Vector3(x, y - 0.55, z), long = top.distanceTo(at.set(0, 0.6, -0.5)), m = mesh(new THREE.CylinderGeometry(0.018, 0.018, long, 6), string, g);
      m.position.copy(top).add(at).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.sub(at).normalize());
    });
    return mergeByMaterial(g, { shadows: false });
  }

  // ---------- What is going on ----------
  const seats = new Map(), swimmers = new Map(), kinds = new Map();
  let sim = null, prix = null, course = null, track = null, phase = 'intro', speed = 1, champion = null, winner = null, order = [], lookAgain = 0, photo = 0, lastStretch = false, tally = new Tally(), awarding = false;
  let jobs = [], realTime = 0;
  const later = (seconds, run) => { jobs.push({ time: realTime + seconds, run }); };
  const info = (id) => players.get(id)?.info, rider = (id) => players.get(id)?.character;
  const ready = () => [...players.values()].filter((p) => p.info.connected && p.info.ready).map((p) => p.info.id);
  const heightAt = (x, z) => riverHeight(course, x, z, clock);
  const pack = () => [...seats.keys()].map((id) => ({ id, color: info(id)?.color, picture: players.get(id)?.picture })).filter((p) => p.color);

  function tell() {
    const places = Object.fromEntries(prix?.places ?? []);
    prix?.finished.forEach((id, i) => { places[id] ??= i + 1; });
    send('game', { phase, round: prix?.race ?? 0, need: prix?.races ?? 3, playing: [...seats.keys()], alive: [...(prix?.racing ?? [])], wins: Object.fromEntries(prix?.points ?? []), places, winner: champion ?? winner });
    showScores();
  }
  function showScores() {
    if (!prix) return;
    hud.scores([...players.values()].filter((p) => prix.points.has(p.info.id)).map((p) => {
      const { id, name, color } = p.info, points = prix.points.get(id), n = order.indexOf(id) + 1, secret = prix.last && phase === 'over'; // the podium should be a surprise
      return { id, name, color, picture: p.picture, afloat: true, note: secret ? (n ? ordinal(n) : '') : phase === 'play' && n ? `${ordinal(n)}${prix.race > 1 ? `  ·  ${points} pts` : ''}` : `${points} pts` };
    }));
    hud.strip(phase === 'play' && sim?.wonAt === undefined ? pack() : null);
  }

  // ---------- Camera ----------
  const cam = { pos: new THREE.Vector3(0, 20, 30), look: new THREE.Vector3(), swoop: null };
  const zoom = () => (seats.size > 8 ? 1.1 : 1);
  const over = (x, close = 1) => { // looking at one part of the river
    const y = (course.level(x - 5) + course.level(x) + course.level(x + 5)) / 3, look = new THREE.Vector3(x, y, course.center(x) * 0.65);
    const pos = VIEW.clone().multiplyScalar(close).add(look);
    pos.x -= VIEW.x * close * smooth(course.finish - 16, course.finish - 1, x); // straight across the finish line, so the arch doesn't hide who is first
    return { look, pos };
  };
  function chase() { // room to see what is coming, and zoomed out far enough to keep the last boat on the screen
    let last = sim.leadX;
    for (const { boat } of seats.values()) if (boat.state === 'race') last = Math.min(last, boat.body.translation().x);
    const extra = THREE.MathUtils.clamp(sim.leadX - last - 10, 0, 22);
    return over(Math.min(sim.leadX + 3, course.finish) - extra * 0.34, zoom() * (1 + extra * 0.026));
  }
  function moveCamera(dt) {
    const goal = cam.swoop?.() ?? (sim ? chase() : null);
    if (!goal) return;
    const k = 1 - Math.exp(-(cam.swoop ? cam.rate ?? 3 : 5) * dt);
    cam.pos.lerp(goal.pos, k); cam.look.lerp(goal.look, k);
    camera.position.copy(cam.pos); camera.lookAt(cam.look);
    sea.follow(cam.look.x); sky.position.x = far.position.x = cam.look.x;
    aimSun(cam.look);
  }
  const jumpCamera = () => { const g = cam.swoop?.() ?? chase(); cam.pos.copy(g.pos); cam.look.copy(g.look); };

  // ---------- Races ----------
  function startPrix() {
    champion = winner = null;
    hidePodium();
    hud.clear();
    prix = new GrandPrix(); tally = new Tally(); awarding = false;
    let n = 0;
    for (const id of players.keys()) if (!kinds.has(id)) { while ([...kinds.values()].includes(KINDS[n % KINDS.length]) && n < KINDS.length) n++; kinds.set(id, KINDS[n++ % KINDS.length]); }
    newRace();
  }
  function hidePodium() {
    podium.visible = rays.visible = winWord.visible = false;
    crown.removeFromParent();
    for (const id of [...swimmers.keys()]) leaveWater(id);
  }
  function clearRace() {
    for (const s of seats.values()) { s.view.dispose(); s.lift?.removeFromParent(); }
    seats.clear();
    sim?.dispose(); sim = null;
    wake.clear();
  }
  function layCourse(race, count) { // the new course is ready before the old one goes, so materials can be reused
    const old = track;
    course = makeCourse({ seed: 1 + Math.floor(Math.random() * 1e6), players: count, race });
    track = createTrack(course, wake);
    world.add(track.group);
    old?.dispose();
    banners.forEach((b, i) => { const a = track.arches[i]; b.position.set(a.x, a.y, a.z); });
  }

  function newRace() {
    const ids = ready();
    if (ids.length < 2) { phase = 'closing'; send('mode', 'lobby'); return; }
    clearRace();
    jobs = []; speed = 1; winner = null; order = []; cam.swoop = null; photo = 0; lastStretch = false;
    hud.big(null); hud.warn(null); hud.results(null);
    const first = prix.race === 0;
    layCourse(prix.race + 1, ids.length);
    sim = new RaceSim({ RAPIER: physics.RAPIER, world: physics.world, course, height: heightAt, on: happenings });
    prix.startRace(ids);
    // Starting in front helps. The first race draws lots, and after that whoever is behind on points goes first.
    const lots = new Map(ids.map((id) => [id, Math.random()])), grid = [...ids].sort((a, b) => prix.points.get(a) - prix.points.get(b) || lots.get(a) - lots.get(b));
    grid.forEach((id, i) => {
      const p = players.get(id), c = p.character, boat = sim.addBoat(id, i, grid.length), view = buildBoat(p.info.color, kinds.get(id) ?? KINDS[i % KINDS.length]);
      view.pad.visible = false; // boats drive themselves here, so no aiming arrow
      world.add(view.group, view.pad);
      const seat = { id, boat, view, c, ...freshRide(boat.yaw), hop: 0, hopV: 0, pilot: p.info.bot ? new RacePilot(id) : null };
      seats.set(id, seat);
      p.hideTag = false; c.root.visible = true;
      resetPose(c); seatRider(seat); c.moveTo(0, 0);
    });
    order = sim.order();
    for (const id of players.keys()) if (!seats.has(id)) hideWaiting(id);
    phase = 'ready';
    stage.view.x = 0; stage.view.y = 0;
    sound.music({ tempo: 126, volume: 0.75 });
    tell();
    hud.corner(null);
    // Fly along the course from the finish to the start.
    const wait = first ? 0.1 : 0.9, fly = wait + (first ? 5.5 : 3.4), began = realTime + wait; // later races open from behind a screen wipe
    cam.rate = 9;
    cam.swoop = () => { const t = smooth(0, 1, (realTime - began) / (fly - wait)); return over(course.finish + (START - 2.2 - course.finish) * t, 0.86 + (grid.length > 8 ? 0 : -0.24) * smooth(0.7, 1, t)); };
    jumpCamera();
    if (first) {
      later(0.5, () => { signs.show(titleGroup, 0.75); titleGroup.scale.setScalar(1); titleGroup.userData.turn = 0; popIn(boatWord); popIn(raceWord, { delay: 0.3 }); sound.play('whoosh'); });
      later(1.1, () => hud.help([['Hold Up', 'to steer up the screen', '#2f9bff'], ['Hold Down', 'to steer down the screen', '#ff4d5e'], ['Hit the arrows', 'to go fast. Dodge the rest!', '#ffc21f']]));
      later(4.4, () => signs.shrink(titleGroup));
      later(fly + 2.2, () => hud.help(null));
    }
    later(0.4, () => hud.corner(prix.last ? 'Final race: double points!' : `Race ${prix.race} of ${prix.races}`));
    [3, 2, 1].forEach((n, i) => later(fly + 0.8 + i * 0.85, () => { signs.count(n, COUNT); sound.play('count'); }));
    later(fly + 3.35, () => {
      signs.count('go', COUNT); sound.play('go');
      cam.swoop = null;
      phase = 'play'; sim.running = true;
      sound.music({ tempo: 146, volume: 1 });
      for (const s of seats.values()) s.c.knock(-1, 0, 6);
      tell();
    });
  }

  function endRace() {
    phase = 'over'; speed = 1; cam.swoop = null;
    const result = prix.end(sim.order());
    winner = result[0]?.id ?? null;
    order = result.map((r) => r.id);
    hud.strip(null);
    sound.music({ volume: 0.4 });
    for (const s of seats.values()) if (s.boat.state !== 'done') sim.button(s.id, 'spin', false);
    later(0.5, () => {
      for (const p of players.values()) p.hideTag = true;
      hud.results(prix.last ? 'Final race' : `Race ${prix.race} of ${prix.races}`, result.filter((r) => info(r.id)).map((r) => ({ ...info(r.id), ...r, picture: players.get(r.id)?.picture, points: prix.last ? undefined : prix.points.get(r.id) })));
      hud.big(null); hud.warn(null);
      sound.play('cheer');
      tell();
    });
    // After race 2 the order on points can be different from the order in this race.
    const overall = prix.standings().map((s) => s.id), changed = !prix.last && overall.join() !== order.join();
    if (changed) later(3.4, () => { hud.reorder('Points so far', overall); sound.play('whoosh'); });
    later(changed ? 7.2 : 6, () => {
      hud.results(null);
      const [best] = prix.standings();
      if (prix.last) hud.wipe('And the winner is...', () => finale()); else if (best) hud.wipe(prix.race + 1 === prix.races ? 'Final race!' : `Race ${prix.race + 1}`, () => newRace());
    });
  }

  function finale() {
    const top = prix.standings().filter((s) => info(s.id)).slice(0, 3), [best] = top;
    if (!best) { phase = 'closing'; send('mode', 'lobby'); return; }
    phase = 'final'; champion = best.id;
    clearRace();
    jobs = []; speed = 1;
    hud.big(null); hud.corner(null); hud.results(null);
    const X = course.finish + 13, Y = course.level(X);
    podium.position.set(X, Y, 0); rays.position.set(X, Y + 3.4, -14); winWord.position.set(X, Y + 6.35, -1.2);
    podium.visible = rays.visible = winWord.visible = true;
    top.forEach(({ id }, i) => {
      const c = rider(id), step = STEPS[i];
      resetPose(c);
      Object.assign(c.spot, { x: X + step.x, y: Y + step.y, z: 0, yaw: 0 });
      c.moveTo(0, 0); c.root.visible = true;
      players.get(id).hideTag = true;
    });
    const c = rider(best.id);
    c.head.group.add(crown);
    crown.position.set(0, 0.86, -0.04); crown.rotation.set(-0.12, 0, 0);
    gsap.from(crown.position, { y: 5, duration: 1.1, delay: 1.1, ease: 'bounce.out' });
    for (const id of players.keys()) if (!top.some((t) => t.id === id)) goInWater(id);
    popIn(winWord, { delay: 1 });
    cam.rate = 0.9;
    cam.pos.set(X, Y + 9, 26); cam.look.set(X, Y + 4, 0);
    cam.swoop = () => ({ pos: new THREE.Vector3(X + Math.sin(clock * 0.25) * 1.6, Y + 4.9, 18.4), look: new THREE.Vector3(X, Y + 3.3, 0) });
    sound.music({ tempo: 126, volume: 0.8 });
    const cheerChampion = () => { const { name, color } = info(best.id) ?? {}; if (name) hud.big(name, { line: `${best.points} points`, color, low: true }); };
    later(0.7, () => {
      if (!info(best.id)) return;
      cheerChampion();
      sound.play('win'); sound.play('cheer');
      c.react('laughing', 4);
    });
    const party = () => {
      if (phase !== 'final') return;
      for (const x of [-5, 5]) effects.burst('confetti', new THREE.Vector3(X + x, Y + 0.3, 0.6), { count: 70, power: 1.05 });
      sound.play('pop', { pitch: 0.7 });
      top.forEach(({ id }, i) => later(i * 0.15, () => rider(id)?.jump(0.32 - i * 0.07)));
      const sad = [...swimmers.keys()][Math.floor(Math.random() * swimmers.size)];
      if (!awarding) rider(sad)?.react(Math.random() < 0.6 ? 'crying' : 'angry', 2.4);
      later(3.2, party);
    };
    later(1.2, party);
    later(5.2, () => giveAwards(cheerChampion));
    tell();
  }

  // One funny award for everybody, from last place up to the champion. The joke comes first, then who it is.
  function giveAwards(then) {
    const ids = prix.standings().map((s) => s.id).filter(info).reverse(), list = tally.awards(ids);
    const each = list.length > 8 ? 2.6 : 3.4, reveal = list.length > 8 ? 0.7 : 1.1;
    awarding = true;
    hud.big(null);
    list.forEach((award, i) => {
      later(i * each, () => { if (info(award.id)) { hud.award(award.title); sound.play('whoosh'); } });
      later(i * each + reveal, () => {
        const who = info(award.id), c = rider(award.id);
        if (!who || !c) return;
        hud.award(award.title, { ...who, line: award.line, picture: players.get(award.id).picture });
        c.react(award.face, each - reveal);
        if (podium.visible && !swimmers.has(award.id)) c.jump(0.4);
        const { x, y, z } = c.headTop;
        effects.burst('stars', new THREE.Vector3(x, y, z + 0.6), { count: 16, color: who.color });
        sound.play(award.face); sound.play('pop');
        send('buzz', { id: award.id, ms: 200 });
      });
    });
    later(list.length * each, () => { awarding = false; hud.award(null); then(); });
  }

  // ---------- Riders, and people waiting for the next race ----------
  function seatRider(s) {
    const p = s.boat.body.translation(), v = s.boat.body.linvel();
    Object.assign(s.c.spot, { x: p.x - Math.sin(s.boat.yaw) * 0.06, y: p.y + SEAT + s.hop, z: p.z - Math.cos(s.boat.yaw) * 0.06, yaw: s.boat.yaw });
    Object.assign(s.c.carry, { x: v.x, y: v.y, z: v.z });
  }
  // Before the start, pressing a button makes your boat hop, so you can find it.
  function hop(s, up) {
    if (s.hop > 0) return;
    s.hopV = 5.2; s.hop = 0.01;
    s.c.knock(0, up ? -1 : 1, 7);
    sound.play('boing', { pitch: 0.9 + [...seats.keys()].indexOf(s.id) * 0.09 });
  }
  function hideWaiting(id) { const p = players.get(id); if (p) { p.hideTag = true; p.character.root.visible = false; } }
  function goInWater(id) { // around the podium
    const p = players.get(id);
    if (!p || swimmers.has(id)) return;
    const used = new Set([...swimmers.values()].map((s) => s.n));
    let n = 0; while (used.has(n)) n++;
    const row = Math.floor(n / 2), side = n % 2 ? 1 : -1, ring = buildRing(p.info.color), c = p.character;
    const spot = { x: podium.position.x + side * (5 + (row % 3) * 1.9), z: 1.6 + Math.floor(row / 3) * 2 - (row % 3) * 0.9 };
    world.add(ring);
    swimmers.set(id, { ring, n, spot });
    resetPose(c);
    Object.assign(c.spot, { x: spot.x, z: spot.z, y: heightAt(spot.x, spot.z) + FLOAT, yaw: -side * 0.35 });
    c.moveTo(0, 0); c.pose.arms = 0.45; c.root.visible = true; p.hideTag = true;
  }
  function leaveWater(id) {
    const s = swimmers.get(id);
    if (!s) return;
    s.ring.removeFromParent(); s.ring.geometry.dispose(); s.ring.material.map.dispose(); s.ring.material.dispose();
    swimmers.delete(id);
  }

  // ---------- Things that happen in a race ----------
  const seen = (b) => Math.abs(b.body.translation().x - cam.look.x) < 24; // don't play sounds for things off the screen
  const count = (b, what) => { if (phase === 'play' && b.state !== 'done') tally.add(b.id, what); }; // for the funny awards
  const happenings = {
    crash(b, power, where, kind) {
      count(b, kind);
      if (!seen(b)) return;
      const s = seats.get(b.id), strong = Math.min(1, power / 12), y = b.body.translation().y;
      sound.play('bump', { power: (kind === 'wall' ? 0.15 : 0.35) + strong * 0.5 });
      wake.ripple(where.x, where.z, 0.4 + strong, 1.4 + strong * 2);
      const v = b.body.linvel(), fast = Math.hypot(v.x, v.z) || 1;
      s.c.knock(-v.x / fast, -v.z / fast, 3 + strong * (kind === 'wall' ? 4 : 10));
      if (kind === 'wall') return;
      effects.burst('stars', new THREE.Vector3(where.x, y + 0.9, where.z), { count: 5 + strong * 8, color: info(b.id)?.color });
      effects.burst('splash', new THREE.Vector3(where.x, y + 0.1, where.z), { count: 10 + strong * 14, size: 0.26 });
      if (power > 6) { s.c.react(['hurt', 'dizzy', 'shocked', 'angry'][Math.floor(Math.random() * 4)], 1.5); stage.shake(0.1 + strong * 0.16); send('buzz', { id: b.id, ms: 60 + strong * 140 }); }
    },
    bump(hitter, target, power, where) {
      if (power >= 4.5) { count(hitter, 'bump'); count(target, 'target'); }
      if (!seen(target)) return;
      const strong = Math.min(1, power / 11), a = seats.get(hitter.id), b = seats.get(target.id), p = hitter.body.translation(), q = target.body.translation(), gap = Math.hypot(q.x - p.x, q.z - p.z) || 1, x = (q.x - p.x) / gap, z = (q.z - p.z) / gap;
      sound.play('bump', { power: 0.15 + strong * 0.6 });
      b.c.knock(x, z, 2 + strong * 9); a.c.knock(x, z, 1 + strong * 4);
      if (power < 4.5) return;
      effects.burst('stars', new THREE.Vector3(where.x, where.y + 0.4, where.z), { count: 5 + strong * 7, color: info(hitter.id)?.color });
      effects.burst('splash', new THREE.Vector3(where.x, where.y - 0.3, where.z), { count: 8 + strong * 12, size: 0.24 });
      b.c.react(Math.random() < 0.5 ? 'shocked' : 'angry', 1.2);
      send('buzz', { id: target.id, ms: 50 + strong * 110 });
    },
    boost(b) {
      count(b, 'boost');
      const s = seats.get(b.id), p = b.body.translation();
      if (seen(b)) { sound.play('boost'); effects.burst('splash', new THREE.Vector3(p.x - 1, p.y + 0.1, p.z), { count: 22, size: 0.3 }); }
      s.pitchV -= 5; s.c.knock(-1, 0, 7); s.c.react('laughing', 1.1);
      send('buzz', { id: b.id, ms: 40 });
    },
    whirl(b) { count(b, 'whirl'); if (seen(b)) sound.play('whirl'); seats.get(b.id).c.react('dizzy', 1.8); send('buzz', { id: b.id, ms: 200 }); },
    fly(o) { // off a waterfall
      const s = seats.get(o.id);
      if (!s) return;
      s.c.react(Math.random() < 0.55 ? 'shocked' : 'laughing', 1);
      gsap.killTweensOf(s.c.pose, 'arms'); gsap.to(s.c.pose, { arms: 1.25, duration: 0.18 }); gsap.to(s.c.pose, { arms: 0, duration: 0.4, delay: 0.7 });
    },
    land(o, hard, m) {
      if (!seen(o)) return;
      const big = o.id ? 1 : 0.4;
      effects.burst('splash', new THREE.Vector3(m.x, course.level(m.x) + 0.1, m.z), { count: 30 * big, size: 0.2 + 0.2 * big });
      wake.ripple(m.x, m.z, 1.2 * big, 3 * big);
      sound.play('splash', { power: 0.45 * big });
      seats.get(o.id)?.c.knock(0, 0, 6);
    },
    rescue(b) {
      count(b, 'rescue');
      const s = seats.get(b.id);
      s.lift ??= partyBalloons(info(b.id)?.color ?? '#ff4d5e');
      world.add(s.lift);
      gsap.fromTo(s.lift.scale, { x: 0.01, y: 0.01, z: 0.01 }, { x: 1, y: 1, z: 1, duration: 0.5, ease: 'back.out(2)' });
      sound.play('balloon'); s.c.react('laughing', 1.6);
    },
    finish(b, place) {
      const s = seats.get(b.id), { name, color } = info(b.id) ?? {}, p = b.body.translation();
      prix.finish(b.id);
      s.party = true;
      if (place === 1 && name) hud.big(name, { line: prix.last ? 'wins the final race!' : `wins race ${prix.race}!`, color, low: true });
      else if (place <= 3 && name) hud.toast(`${ordinal(place)}: ${name}!`, color);
      sound.play(place === 1 ? 'win' : 'pop');
      s.c.react(place < 4 ? 'laughing' : 'crying', 3);
      if (place === 1) { sound.play('cheer'); for (const z of [-5, 5]) effects.burst('confetti', new THREE.Vector3(course.finish, p.y + 0.4, z), { count: 90 }); later(4, () => { if (phase === 'play') { hud.big(null); hud.warn('Hurry up!'); } }); }
      send('buzz', { id: b.id, ms: 300 });
      tell();
    },
  };

  const stopStep = physics.onStep((dt) => {
    if (!sim) return;
    for (const s of seats.values()) s.pilot?.update(sim, dt);
    sim.step(dt);
    for (const s of seats.values()) seatRider(s);
  });

  // Slow motion when the first two reach the line together, so everyone can see who won.
  function photoFinish() {
    if (!photo) {
      const [a, b] = sim.racing.map((o) => o.body.translation().x).sort((p, q) => q - p);
      if (sim.done.length || b === undefined || a < course.finish - 2.8 || a - b > 1.6) return;
      photo = realTime; speed = 0.28;
      cam.rate = 5; cam.swoop = () => over(course.finish, 0.72 * zoom());
      hud.warn('Photo finish!'); sound.play('whoosh');
    } else if (speed < 1 && (sim.done.length > 1 || realTime - photo > 2.4)) { speed = 1; cam.swoop = null; hud.warn(null); }
  }

  // ---------- Every frame ----------
  function drawSeat(s, dt, time) {
    const { boat, view, c } = s, p = boat.body.translation(), v = boat.body.linvel(), fast = Math.hypot(v.x, v.z), wet = boat.air < 0.05 && boat.state !== 'carried' && !s.hop, { pose } = c;
    if (s.hop > 0) {
      s.hopV -= 20 * dt; s.hop = Math.max(0, s.hop + s.hopV * dt);
      if (!s.hop) { wake.ripple(p.x, p.z, 1, 2.4); effects.burst('splash', new THREE.Vector3(p.x, p.y + 0.1, p.z), { count: 14, size: 0.24 }); }
    }
    view.group.position.set(p.x, p.y + s.hop, p.z);
    rockBoat(s, dt, { boat, group: view.group, heightAt: wet ? heightAt : () => 0, nose: boat.boost > 0 ? 0.16 : wet ? 0 : THREE.MathUtils.clamp(v.y * 0.05, -0.35, 0.3) });
    if (wet && Math.abs(p.x - cam.look.x) < wake.wide / 2 - 2) {
      const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), f = Math.min(1, fast / 9);
      wake.foam(p.x - sin * 0.95, p.z - cos * 0.95, 0.36 + f * 0.2, (0.5 + f * (boat.boost > 0 ? 11 : 5)) * dt);
      wake.foam(p.x, p.z, 1.25, 1.2 * dt);
      if ((boat.boost > 0 || boat.stun > 0) && Math.random() < dt * 14) effects.burst('splash', new THREE.Vector3(p.x - sin * 1.1, p.y + 0.05, p.z - cos * 1.1), { count: 5, size: 0.22 });
    }
    lookAtCamera(c, boat, camera, dt);
    pose.lean = near(pose.lean, boat.boost > 0 ? -0.3 : 0.08, 10, dt);
    pose.roll = near(pose.roll, (Number(boat.up) - Number(boat.down)) * -0.22, 8, dt); // lean into the turn
    if (s.party && boat.state === 'done') { pose.dance = 1.6; pose.arms = 1.1 + Math.sin(time * 9) * 0.2; }
    view.update(dt, { charge: boat.boost > 0 ? 0.6 : 0, speed: fast, time });
    if (s.lift) {
      s.lift.position.set(p.x, p.y, p.z); s.lift.rotation.set(Math.sin(time * 5) * 0.08, s.yaw, Math.cos(time * 4) * 0.08);
      if (boat.state !== 'carried') { // the balloons fly off on their own
        const l = s.lift, { y } = l.position;
        s.lift = null;
        gsap.to(l.position, { y: y + 16, x: l.position.x + 4, duration: 2.2, ease: 'power1.in', onComplete: () => { l.removeFromParent(); l.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material !== string) o.material.dispose(); } }); } });
      }
    }
  }

  function update(dt, time) {
    const slow = dt * speed;
    realTime += dt; clock += slow;
    const due = jobs.filter((j) => j.time <= realTime);
    if (due.length) { jobs = jobs.filter((j) => j.time > realTime); for (const j of due) j.run(); }
    sea.update(clock); clouds.update(slow);
    track?.update(clock, sim?.clock ?? clock, slow, sim, cam.look.x);
    if (sim) {
      for (const s of seats.values()) drawSeat(s, slow, time);
      if (phase === 'play') photoFinish();
      lookAgain -= dt;
      if (lookAgain <= 0 && phase === 'play') {
        lookAgain = 0.2;
        const now = sim.order(), changed = now.join() !== order.join();
        order = now;
        order.forEach((id, i) => { const x = sim.boats.get(id)?.body.translation().x ?? 0; hud.along(id, (x - START) / (course.finish - START), i); });
        if (changed) showScores();
        if (!lastStretch && sim.leadX > course.finish - 60) { lastStretch = true; sound.music({ tempo: 164 }); } // the music hurries up too
      }
      if (phase === 'play' && !seats.size) { phase = 'closing'; send('mode', 'lobby'); } else if (phase === 'play' && sim.over) endRace();
    }
    for (const [id, s] of swimmers) {
      const c = rider(id);
      if (!c) continue;
      const y = heightAt(s.spot.x, s.spot.z);
      c.spot.y = y + FLOAT;
      s.ring.position.set(s.spot.x, y + 0.08, s.spot.z);
      s.ring.rotation.set(Math.sin(clock * 1.7 + s.n) * 0.12, clock * 0.3 + s.n, Math.cos(clock * 1.4 + s.n) * 0.12);
    }
    drifting.forEach(({ m, sink, roll }, i) => {
      m.position.y = sea.heightAt(m.position.x, m.position.z, clock) - sink;
      m.rotation.x = Math.sin(clock * 0.8 + i) * 0.1; m.rotation.z = Math.cos(clock * 0.7 + i) * 0.1;
      if (roll) m.rotation.y = clock * 0.1 + i;
    });
    balloons.forEach(({ m, y }, i) => { m.position.y = y + Math.sin(clock * 0.4 + i * 2) * 0.8; });
    if (phase === 'final') {
      wave(winWord, time);
      prix.standings().slice(0, 3).forEach(({ id }, i) => { const c = rider(id); if (c) { c.pose.dance = 1.8 - i * 0.5; c.pose.arms = 0.95 - i * 0.2 + Math.sin(time * 7 + i) * 0.25; } });
    }
    moveCamera(dt);
    if (phase === 'final') { rays.lookAt(camera.position); rays.rotateZ(time * 0.12); }
    signs.update(camera);
    if (titleGroup.visible) { wave(boatWord, time); wave(raceWord, time + 1); }
    wake.draw(slow);
  }

  return {
    ready: prepare(),
    get speed() { return speed; },
    get over() { return phase === 'final'; },
    get state() { return { phase, sim, prix, course, seats, swimmers, cam }; },
    begin() { startPrix(); },
    async rematch() { startPrix(); },
    button(id, button, down) {
      if (info(id)?.bot) return;
      sim?.button(id, button, down);
      if (down && phase === 'ready' && seats.has(id)) hop(seats.get(id), button === 'spin');
    },
    changeDelay() { return undefined; }, // steering doesn't need it
    sync() { // the list of players changed: newcomers join the next race
      if (!prix) return;
      for (const id of players.keys()) if (!seats.has(id) && !swimmers.has(id)) { if (phase !== 'final') hideWaiting(id); else if (!prix.standings().slice(0, 3).some((s) => s.id === id)) goInWater(id); }
      tell();
    },
    leave(id) {
      if (champion === id) crown.removeFromParent();
      prix?.leave(id); tally.leave(id);
      const seat = seats.get(id);
      if (seat) {
        effects.burst('puff', seat.view.group.position.clone(), { count: 20, size: 0.9 });
        seat.view.dispose(); seat.lift?.removeFromParent(); seats.delete(id); sim.removeBoat(id);
      }
      order = order.filter((o) => o !== id);
      leaveWater(id); kinds.delete(id);
    },
    update, showScores,
    dispose() {
      stopStep();
      clearRace();
      for (const id of [...swimmers.keys()]) leaveWater(id);
      world.add(crown); // so it is cleared away below with everything else
      jobs = [];
      sound.music(null);
      for (const p of players.values()) { p.hideTag = false; p.character.root.visible = true; resetPose(p.character); }
      setShade(...before.box); sun.position.copy(before.position); sun.target.position.copy(before.target); sky.position.x = 0;
      track?.dispose();
      world.removeFromParent();
      world.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } } });
      wake.dispose();
    },
  };

  // Get every material ready while the screen is covered, so nothing stutters later.
  async function prepare() {
    layCourse(1, players.size);
    const trial = KINDS.map((k) => buildBoat('#ff4d5e', k)), ring = buildRing('#ff4d5e'), lift = partyBalloons('#ff4d5e'), shown = [...signs.all, winWord, podium, rays];
    for (const b of trial) world.add(b.group, b.pad);
    world.add(ring, crown, lift);
    for (const s of shown) s.visible = true;
    cam.swoop = () => over(START);
    jumpCamera(); moveCamera(0.01);
    await stage.renderer.compileAsync(scene, camera);
    stage.composer.render(0);
    for (const s of shown) s.visible = false;
    for (const b of trial) b.dispose();
    crown.removeFromParent();
    for (const o of [ring, lift]) { o.removeFromParent(); o.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); m.material.map?.dispose(); if (m.material !== string) m.material.dispose(); } }); }
  }
}
