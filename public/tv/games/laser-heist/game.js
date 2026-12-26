// Laser Heist on the TV: runs the story, moves the thieves, points the camera and tells each phone what to show.
// The rules are in /shared/heist/rules.js, and the numbers to tune are in /shared/heist/settings.js.
import * as THREE from 'three';
import gsap from 'gsap';
import { Heist } from '/shared/heist/rules.js';
import { SETTINGS, SLIDERS } from '/shared/heist/settings.js';
import { LINES } from '/shared/heist/script.js';
import { createAudio } from './audio.js';
import { createFootage } from './footage.js';
import { createMuseum } from './museum.js';
import { createLighthouse, createStreet } from './outside.js';
import { createMood, makeDiamond } from './props.js';
import { createScreen, loadStyle } from './screen.js';
import { createThieves, lane } from './thieves.js';
import { createVault } from './vault.js';

export const SAVED = 'laser-heist-settings';
export function savedSettings() { // changed on the phone check screen, remembered by this Mac
  const s = structuredClone(SETTINGS);
  try { const mine = JSON.parse(localStorage.getItem(SAVED)) ?? {}; for (const [name, , low, high] of SLIDERS) if (mine[name] >= low && mine[name] <= high) s[name] = mine[name]; } catch { /* nothing saved */ }
  return s;
}

const CHAPTERS = {
  call: { title: 'The call', goal: 'Answer your phone', icon: 'phone' },
  gallery: { number: 'Chapter one', title: 'The Gallery', note: 'Move gently and you creep forward', goal: 'Creep to the far side', icon: 'creep' },
  hall: { number: 'Chapter two', title: 'The Laser Hall', note: 'When the room turns red, freeze', goal: 'Creep. Freeze on red.', icon: 'creep' },
  vault: { number: 'Chapter three', title: 'The Vault', note: 'Raise your phones slowly, all together', goal: 'Lift your phones together', icon: 'lift' },
  escape: { number: 'Chapter four', title: 'The Escape', note: 'Get out, and keep the diamond level', goal: 'Get out. Keep it level.', icon: 'gem' },
  lighthouse: { number: 'The last chapter', title: 'The Lighthouse', note: 'Hold still, one last time', goal: 'Hold completely still', icon: 'still' },
};
// The story, told before the first ring. Seconds into the opening, and the words.
const STORY = [[0.4, 'There was a village with a lighthouse, and a diamond that lit it.'], [4.2, 'Then a collector took the diamond. The village went dark.'], [8, 'Tonight, you steal it back.']];
const PROLOGUE = 10.5, BRIEF = 8; // seconds for the story, and at least this long to read how to play
const LENGTHS = { gallery: 14, hall: 21, escape: 21 };
const MOODS = {
  call: { sun: '#a9bcff', sunPower: 1.5, rimPower: 0.9, hemi: '#5a6fd0', hemiPower: 0.75, env: 0.2, fog: '#0d1538', near: 26, far: 90, from: [-7, 12, 9] },
  gallery: { sun: '#b4c4ff', sunPower: 1.35, rimPower: 0.9, hemi: '#5a6fd0', hemiPower: 0.6, env: 0.2, fog: '#0a1030', near: 18, far: 50, from: [-6, 12, 9] },
  hall: { sun: '#a8a6ff', sunPower: 1.15, rimPower: 0.8, hemi: '#5a55c0', hemiPower: 0.5, env: 0.17, fog: '#0d0c2e', near: 17, far: 48, from: [-6, 12, 9] },
  red: { sun: '#ff6a62', sunPower: 1.5, rimPower: 0.5, hemi: '#d0263f', hemiPower: 0.95, env: 0.12, fog: '#3a0614', near: 13, far: 44 },
  vault: { sun: '#c3e4ff', sunPower: 1.25, rimPower: 1.3, hemi: '#4f74c8', hemiPower: 0.55, env: 0.28, fog: '#0a1230', near: 22, far: 60, from: [-5, 12, 10] },
  escape: { sun: '#8f9cff', sunPower: 0.95, rimPower: 0.5, hemi: '#7a3a68', hemiPower: 0.6, env: 0.1, fog: '#10081e', near: 13, far: 40, from: [-4, 12, 10] },
  lighthouse: { sun: '#b9c8ff', sunPower: 1.35, rimPower: 1.2, hemi: '#4a62b8', hemiPower: 0.7, env: 0.2, fog: '#111c4a', near: 40, far: 150, from: [-7, 12, 11] },
};
const MUSIC = { call: null, gallery: ['sneak', { tempo: 100, volume: 0.8 }], hall: ['sneak', { tempo: 112, volume: 0.8 }], vault: ['tense', { tempo: 90, volume: 1 }], escape: ['run', { tempo: 138, volume: 0.8 }], lighthouse: ['tense', { tempo: 70, volume: 0.6 }] };

export function createLaserHeist({ stage, physics, effects, sound, send, players }) {
  const { scene, camera } = stage;
  const settings = savedSettings(), audio = createAudio(sound), mood = createMood(stage), thieves = createThieves({ players, physics });
  const screen = createScreen(document.querySelector('#frame'), document.querySelector('#game'));
  const footage = createFootage({ camera, thieves, players });

  // One spotlight and one glow for the whole game, so nothing has to be prepared again between scenes.
  const spot = new THREE.SpotLight('#fff0c4', 0, 34, 0.17, 0.55, 2), glow = new THREE.PointLight('#7fe4ff', 0, 11, 2);
  scene.add(spot, spot.target, glow);
  const gem = makeDiamond(0.27); // the diamond, once it has been stolen
  gem.group.visible = false; scene.add(gem.group);

  const sets = {
    call: createStreet({ scene }), gallery: createMuseum({ scene, length: LENGTHS.gallery, style: 'gallery' }), hall: createMuseum({ scene, length: LENGTHS.hall, style: 'hall' }),
    vault: createVault({ scene }), escape: createMuseum({ scene, length: LENGTHS.escape, style: 'escape' }), lighthouse: createLighthouse({ scene }),
  };
  sets.hall.useSpot(spot);
  for (const s of Object.values(sets)) s.show(false);

  // ---------- What is going on ----------
  let heist = null, realTime = 0, jobs = [], turn = 0, intro = 0, tookAlarm = 0, closing = false, stalled = 0, once = new Set(), started = 0, finished = 0, home = null, prologue = 0, briefUntil = 0;
  const phones = new Map(); // id -> { here, answered, ready, told }
  const later = (seconds, run) => { const job = { time: realTime + seconds, run }; jobs.push(job); return job; };
  const info = (id) => players.get(id)?.info;
  const invited = () => [...players.values()].filter((p) => p.info.connected && p.info.ready).map((p) => p.info.id);
  const phone = (id) => { if (!phones.has(id)) phones.set(id, { here: false, answered: false, ready: false, told: '' }); return phones.get(id); };
  const firstTime = (what) => (once.has(what) ? false : Boolean(once.add(what)));

  // ---------- Phones ----------
  function tellPhones() {
    if (!heist) return;
    for (const [id, p] of phones) {
      if (!p.here) continue;
      const t = heist.crew.get(id), state = {
        scene: heist.scene, phase: heist.phase, light: heist.light, turn, host: Boolean(info(id)?.host), carrier: heist.carrier === id, safe: Boolean(t?.safe), waiting: Boolean(t?.waiting),
        mine: ['footage', 'mugshots'].includes(heist.phase) && heist.culprits.some((c) => c.id === id),
      }, text = JSON.stringify(state);
      if (text !== p.told) { p.told = text; send('cue', { to: id, state }); }
    }
  }
  const { still, jolt, tilt, grace } = settings;
  function heard({ id, type, level, why }) {
    if (!players.has(id) || !heist) return;
    const p = phone(id);
    if (type === 'arrive') { p.here = true; p.told = ''; send('cue', { to: id, settings: { still, jolt, tilt, grace }, roll: true }); heist.join(id); }
    if (type === 'gloves') p.gloves = true;
    if (type === 'gone') { p.here = p.ready = false; if (heist.crew.get(id)?.here) { heist.away(id); if (heist.scene !== 'call') vanish(id); } }
    if (type === 'answered') { p.answered = true; if (heist.scene === 'call' && firstTime('hello')) { say('call-hello', id); say('call-story'); say('call-flat'); } }
    if (type === 'ready') { p.answered = p.ready = true; heist.ready(id); thieves.sync([...heist.crew.keys()]); appear(id); }
    if (type === 'level') heist.level(id, level);
    if (type === 'alarm') heist.alarm(id, why);
    tellPhones();
  }

  // ---------- Vesper ----------
  let lines = [], quietAt = 0, speaker = 0;
  const talking = () => realTime < quietAt || lines.length > 0;
  function say(line, to = null) { lines.push({ line, to }); }
  function speak({ line, to }) {
    screen.say(line);
    quietAt = realTime + screen.length(line) + 0.2;
    const who = LINES[line].to;
    if (who === 'all') { send('cue', { say: line }); return; }
    // A different phone each time, so she seems to move around the room.
    const able = [...phones].filter(([id, p]) => p.here && p.answered && !info(id)?.bot).map(([id]) => id);
    const id = to ?? (who === 'carrier' ? heist.carrier : able[speaker++ % Math.max(1, able.length)]);
    if (id) send('cue', { to: id, say: line });
  }
  function interrupt(line) { lines = []; speak({ line }); }

  // ---------- Where thieves stand ----------
  const order = () => [...heist.crew].filter(([, t]) => t.here && !t.waiting).map(([id]) => id);
  function spotFor(id, list = order()) {
    const i = Math.max(0, list.indexOf(id)), n = Math.max(1, list.length), l = lane(i, n), t = heist.crew.get(id), s = heist.scene;
    if (s === 'call') return { x: l.x, z: -3.4 - l.back * 0.7 - Math.abs(l.x) * 0.08, yaw: -l.x * 0.03 };
    if (s === 'vault') return { x: l.x * 1.02, z: -2.5 - l.back * 0.9 + Math.abs(l.x) * 0.34, yaw: -l.x * 0.1 };
    if (s === 'lighthouse') return { x: l.x * 0.78 - 1.9, z: 1.6 - l.back, yaw: 0.12 - l.x * 0.02 };
    return { x: l.x, z: t.safe ? LENGTHS[s] + 1.3 : t.progress * LENGTHS[s] - l.back * (1 - t.progress), yaw: -l.x * 0.012 };
  }
  function appear(id) {
    if (prologue > 0 || !heist.crew.get(id)?.here || heist.crew.get(id).waiting || thieves.crew.get(id)?.shown || heist.phase === 'footage') return;
    thieves.place(id, spotFor(id), { drop: heist.scene === 'call' ? 7 : 0 });
    if (heist.scene === 'call') sound.play('whoosh');
    else puff(id);
  }
  function puff(id) { const p = players.get(id)?.character.headTop; if (p) effects.burst('puff', new THREE.Vector3(p.x, p.y - 0.5, p.z), { count: 16, size: 0.8, color: '#8d9be0' }); }
  function vanish(id) { puff(id); thieves.hide(id); screen.hush(); sound.play('pop', { pitch: 0.7 }); }

  // ---------- The opening: the lighthouse, and how it went dark ----------
  function openStory() {
    prologue = PROLOGUE;
    sets.call.show(false); sets.lighthouse.show(true);
    mood.set(MOODS.lighthouse, true);
    screen.bars(true);
    audio.music('tense', { tempo: 60, volume: 0.6 });
  }
  function tellStory(dt, time) {
    prologue = Math.max(0, prologue - dt);
    const t = PROLOGUE - prologue, gone = t >= 4.6;
    screen.story(STORY.findLast(([at]) => t >= at)?.[1] ?? null);
    if (gone && firstTime('stolen')) { audio.play('powercut'); stage.shake(0.25); }
    sets.lighthouse.update(dt, time, { hold: gone ? 0 : 1, stolen: gone });
    mood.update(dt, new THREE.Vector3(), 4);
    thieves.hideOthers();
    const k = t / PROLOGUE;
    camera.position.set(-5 + k * 6, 7 - k * 2.4, 28 - k * 9); camera.lookAt(1 + k * 3, 5.6, -14);
    if (!prologue) enterStreet();
  }
  function enterStreet() {
    screen.story(null); screen.bars(false); screen.dark(true, 0); screen.dark(false, 0.9);
    sets.lighthouse.show(false); sets.call.show(true);
    mood.set(MOODS.call, true); audio.music(null);
    for (const id of order()) appear(id);
    cutCamera();
    briefUntil = realTime + BRIEF;
  }

  // ---------- The story ----------
  const on = {
    scene({ scene: name }) {
      const again = home?.scene === name; // the crew was caught, so it's the same room again
      home = { scene: name };
      for (const [n, s] of Object.entries(sets)) s.show(n === name);
      lines = []; stalled = 0; intro = 0; once = new Set([...once].filter((x) => !x.startsWith('in:')));
      footage.forget(); screen.clear(); screen.dark(false, 0.8); thieves.remask(); prologue = 0;
      stage.view.x = stage.view.y = 0; camera.up.set(0, 1, 0);
      mood.set({ ground: '#2a1c4a', rim: '#5f7dff', ...MOODS[name] }, true);
      thieves.sync([...heist.crew.keys()]);
      for (const id of thieves.crew.keys()) thieves.hide(id);
      for (const id of order()) thieves.place(id, spotFor(id));
      spot.intensity = 0; glow.intensity = 0;
      gem.group.visible = name === 'escape' || name === 'lighthouse';
      sets.vault.diamond.group.visible = true;
      if (name === 'lighthouse') flight = 0;
      if (name !== 'call') {
        const c = CHAPTERS[name];
        screen.bars(true); screen.chapter(c.number, c.title, c.note, c.icon);
        later(4.8, () => { if (heist?.scene === name) { screen.dropChapter(); screen.bars(false); } });
      }
      const tune = MUSIC[name]; audio.music(tune?.[0] ?? null, tune?.[1]);
      if (heist.risky) screen.bells(heist.alarms, settings.alarms);
      cutCamera();
      if (name === 'call' && !again) openStory();
      if (again) later(0.4, () => say('again'));
      else later(0.9, () => {
        if (name === 'escape') { interrupt('escape-in'); later(screen.length('escape-in') + 0.2, () => speak({ line: 'escape-carrier' })); } else if (name !== 'call') say({ gallery: 'gallery-in', hall: 'hall-in', vault: 'vault-in', lighthouse: 'light-in' }[name]);
      });
      if (name === 'escape') { audio.play('powercut'); for (const s of [1.2, 2.4, 3.6]) later(s, () => { if (heist?.phase === 'intro') { audio.play('knock'); stage.shake(0.12); } }); }
      if (name === 'lighthouse') started ||= realTime;
    },
    play() { turn++; footage.forget(); screen.word(null); screen.dropChapter(); screen.bars(false); if (heist.scene === 'gallery') started = realTime; },
    warn() { audio.play('warn'); },
    light({ light }) {
      const red = light === 'red';
      screen.red(red); screen.word(red ? 'Freeze!' : null);
      mood.set(red ? MOODS.red : MOODS.hall);
      audio.play(red ? 'red' : 'green');
      audio.music(...(red ? ['tense', { tempo: 100, volume: 1.1 }] : MUSIC.hall));
      if (red) { interrupt('freeze'); screen.hush(); } else if (!talking() && Math.random() < 0.6) say('go');
    },
    carrier({ id }) { if (id && heist.phase === 'play') { audio.play('shine'); speak({ line: 'escape-carrier', to: id }); } },
    safe({ id }) { sound.play('join'); players.get(id)?.character.react('laughing', 2.2); },
    alarm({ id }) {
      tookAlarm = realTime; lines = []; screen.hush();
      thieves.startle(id);
      screen.word(null); screen.red(true); screen.bells(heist.alarms, settings.alarms);
      audio.music(null); audio.play('siren'); stage.shake(0.4);
      later(0.6, () => {
        if (heist.phase !== 'footage' || !footage.start(heist.culprits.map((c) => c.id), 0.6)) return;
        screen.red(false); screen.footage(true, `CAM 0${1 + ['gallery', 'hall', 'vault', 'escape'].indexOf(heist.scene)}  ${CHAPTERS[heist.scene].title.toUpperCase()}`);
        audio.play('tape');
      });
    },
    culprit({ id }) { thieves.startle(id); },
    steady() {
      endFootage(); thieves.remask();
      mood.set(MOODS[heist.scene]);
      speak({ line: heist.alarms === 1 ? 'alarm-two' : 'alarm-one' });
      const tune = MUSIC[heist.scene]; audio.music(tune?.[0] ?? null, tune?.[1]);
    },
    caught({ why }) {
      endFootage(); lines = [];
      audio.music(null); audio.play('slam');
      const list = order().map((id) => ({ name: info(id)?.name ?? '', color: info(id)?.color, picture: players.get(id)?.picture, alarms: heist.culprits.length || why === 'time' ? tally.get(id) ?? 0 : 0 }));
      screen.clear(); screen.mugshots(list, why === 'time' ? 'Out of time!' : 'Busted!');
      list.forEach((_, i) => later(0.6 + i * 0.16, () => audio.play('camera')));
      speak({ line: why === 'time' ? 'too-slow' : 'caught' });
      tally.clear();
      later(settings.mugshots - 0.5, () => screen.dark(true, 0.4));
    },
    clear({ scene: name }) {
      screen.red(false); screen.word(null); screen.clock(null); screen.goal(null); screen.bars(name !== 'lighthouse'); lines = []; // the ending keeps the whole sky
      if (name !== 'lighthouse') sound.play('cheer');
      const words = { gallery: 'gallery-out', hall: 'hall-out', vault: 'vault-out', escape: 'escape-out', lighthouse: 'light-out' }[name];
      if (words) later(0.3, () => say(words));
      if (name === 'lighthouse') { finished = realTime; audio.play('horn'); audio.music('home', { tempo: 84, volume: 1 }); for (const id of order()) players.get(id)?.character.react('laughing', 4); }
      if (name === 'vault') { const v = sets.vault.diamond.group; gem.group.position.copy(v.position); gem.group.visible = true; v.visible = false; flight = 0; }
      leaving = name !== 'lighthouse';
    },
    over() {
      const list = order().map((id) => ({ id, ...info(id), picture: players.get(id)?.picture, count: heist.blame.get(id) ?? 0 })).sort((a, b) => a.count - b.count);
      const total = [...heist.blame.values()].reduce((a, b) => a + b, 0), took = Math.max(1, Math.round((finished - started) / 60));
      const best = list[0]?.count, worst = list.at(-1)?.count;
      const rows = list.map((p) => ({ ...p, note: `${p.count || 'No'} ${p.count === 1 ? 'alarm' : 'alarms'}${worst > best && p.count === worst ? '. We need to talk.' : list.filter((q) => q.count === best).length === 1 && p.count === best ? '. Quietest hands.' : ''}` }));
      screen.clear();
      later(5.5, () => { // first the party, then the morning papers
        if (heist?.phase !== 'over') return;
        screen.newspaper(rows); sound.play('whoosh');
        screen.room(`${took} ${took === 1 ? 'minute' : 'minutes'}`, total ? `${total} ${total === 1 ? 'alarm' : 'alarms'} in all` : 'Not one alarm');
      });
      const party = () => { if (heist?.phase !== 'over') return; for (const x of [-6, 5]) effects.burst('confetti', new THREE.Vector3(x, 0.4, 0.8), { count: 60, power: 0.95 }); sound.play('pop', { pitch: 0.7 }); later(3.4, party); };
      later(0.6, party); later(0.4, () => sound.play('win'));
      later(28, () => { if (heist?.phase === 'over' && !closing) { closing = true; send('mode', 'lobby'); } });
    },
  };
  let leaving = false, flight = 0;
  const tally = new Map(); // alarms since the last mugshots
  function endFootage() { footage.stop(); screen.footage(false); screen.red(false); for (const t of thieves.crew.values()) t.c.limp = 0; cutCamera(0.4); }

  function begin() {
    heist = new Heist({ settings, on: (event, details) => {
      if (event === 'alarm' || event === 'culprit') tally.set(details.id, (tally.get(details.id) ?? 0) + 1);
      on[event]?.(details); tellPhones();
    } });
    once = new Set(); lines = []; tally.clear(); started = finished = 0; home = null; closing = false; leaving = false;
    for (const id of invited()) heist.join(id);
    for (const [id, p] of phones) if (p.here && players.has(id)) { heist.join(id); if (p.ready) heist.ready(id); p.told = ''; }
    sound.music(null);
    heist.start('call');
    send('who-is-here');
    tellPhones();
  }

  // ---------- Camera ----------
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), rate: 2.4 }, goal = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  function aimCamera() {
    const s = heist.scene, list = order(), n = Math.max(2, list.length), wide = Math.abs(lane(0, n).x) + 1.15, far = Math.max(8.2, wide / 0.5 + 0.8);
    if (s === 'call') { goal.pos.set(Math.sin(realTime * 0.18) * 1.2, 3.4, 18); goal.look.set(0, 3.4, 0); } else if (s === 'vault') { const up = heist.lift; goal.pos.set(Math.sin(realTime * 0.25) * 0.5, 3.4 + up * 0.5, Math.max(11.2, far + 0.8)); goal.look.set(0, 2.35 + up * 1.35, 0); } else if (s === 'lighthouse') {
      goal.pos.set(-0.9, 3.7, 18.8); goal.look.set(1.3, 4.2, 0);
    } else {
      let lead = -9, total = 0;
      for (const id of list) { const z = thieves.crew.get(id)?.z ?? 0; lead = Math.max(lead, z); total += z; }
      if (!list.length) lead = 0;
      const middle = list.length ? total / list.length : 0, close = heist.light === 'red' ? 0.9 : 1;
      goal.pos.set(-2.1 + Math.sin(realTime * 0.22) * 0.7, (2.8 + far * 0.12) * close, lead + far * close); goal.look.set(0.15, 1.45, middle * 0.55 + lead * 0.45 - 0.5);
    }
  }
  const OPENING = { call: [[-13, 9, 27], [2, 7, -14]], gallery: [[-5.6, 7.2, 17], [3.5, 3, -3]], hall: [[-5.8, 2.4, 24], [6.5, 4.6, 3]], vault: [[6.5, 8.6, 8], [0, 2, 0]], escape: [[-4.5, 6.8, 11], [-1.4, 1.2, -7]], lighthouse: [[1, 9, 21], [9.5, 11.4, -15]] };
  function cutCamera(soft = 0) {
    aimCamera();
    if (heist.phase === 'intro' && !soft) { const [p, l] = OPENING[heist.scene]; cam.pos.set(...p); cam.look.set(...l); } else { cam.pos.copy(goal.pos); cam.look.copy(goal.look); }
  }
  function moveCamera(dt) {
    aimCamera();
    // Every scene opens on something worth seeing, then drifts to the crew.
    const wait = heist.scene === 'escape' ? 2.6 : heist.scene === 'lighthouse' ? 3.6 : 1.5;
    const rate = heist.phase === 'intro' ? (intro < wait ? 0.12 : 1.25) : 2.6, k = 1 - Math.exp(-rate * dt);
    cam.pos.lerp(goal.pos, k); cam.look.lerp(goal.look, k);
    camera.up.set(heist.scene === 'escape' && heist.phase === 'play' ? Math.sin(realTime * 1.6) * 0.024 : 0, 1, 0); // the floor won't stay still on the way out
    camera.position.copy(cam.pos); camera.lookAt(cam.look);
  }

  // ---------- Every frame ----------
  function update(dt, time) {
    realTime += dt;
    const due = jobs.filter((j) => j.time <= realTime);
    if (due.length) { jobs = jobs.filter((j) => j.time > realTime); for (const j of due) j.run(); }
    if (!heist) return;
    if (prologue > 0) { tellStory(dt, time); tellPhones(); return; }
    if (lines.length && realTime >= quietAt) speak(lines.shift());
    intro = heist.phase === 'intro' ? intro + dt : 0;

    // Let Vesper finish her sentence before a scene starts or ends.
    const reading = heist.scene === 'call' && heist.phase === 'play' && realTime < briefUntil; // time to read the rules
    if (!reading && !(['intro', 'clear'].includes(heist.phase) && heist.left <= dt && talking())) heist.update(dt);
    if (heist.phase === 'clear' && leaving && heist.left < 0.6 && !talking()) { leaving = false; screen.dark(true, 0.5); }
    thieves.hideOthers();
    const { scene: name, phase } = heist, set = sets[name], list = order(), playing = phase === 'play';

    // Thieves
    if (footage.playing) {
      const part = footage.update(dt);
      footage.aim(part);
      if (part >= 0.8) screen.blame(heist.culprits.map((c) => info(c.id)?.name ?? 'Someone'), heist.culprits[0]?.why, footage.boxFor(heist.culprits[0]?.id));
    } else {
      for (const id of list) {
        const t = heist.crew.get(id), want = spotFor(id, list), red = heist.light === 'red';
        want.mood = phase === 'over' || (name === 'lighthouse' && phase === 'clear') ? 'party' : phase === 'clear' ? (name === 'call' ? 'stand' : 'safe') : name === 'vault' ? 'lift' : t.safe ? (red ? 'stand' : 'safe')
          : name === 'call' || name === 'lighthouse' ? 'stand' : red || phase === 'steady' ? 'freeze' : 'sneak';
        want.lift = heist.lift; want.beams = set.low?.map((l) => l.z); want.masked = name !== 'lighthouse';
        thieves.move(id, want, dt, time);
      }
      if (heist.risky && (playing || phase === 'footage')) footage.record(dt);
      moveCamera(dt);
    }

    // The room
    const focus = cam.look, looking = list.map((id) => thieves.crew.get(id)).filter((t) => t?.shown && !heist.crew.get(t.id)?.safe);
    if (name === 'vault') set.update(dt, time, { lift: heist.lift, moving: list.every((id) => heist.crew.get(id).level === 'gentle') });
    else if (name === 'lighthouse') set.update(dt, time, { hold: heist.hold, done: phase === 'over' || phase === 'clear' });
    else set.update(dt, time, { focus: focus.z, light: heist.light, warned: heist.warned, lasers: phase === 'footage' ? 0.2 : 1, players: looking });
    mood.update(dt, new THREE.Vector3(0, 0, name === 'lighthouse' || name === 'call' || name === 'vault' ? 0 : focus.z), heist.light === 'red' ? 14 : 4);

    // The stolen diamond: in someone's hands, then flying home
    if (gem.group.visible) {
      const c = players.get(heist.carrier ?? list[Math.floor(list.length / 2)])?.character, p = c?.torso.translation(), at = gem.group.position;
      if (name === 'vault') flight = Math.min(1, flight + dt / 1.6);
      if ((name === 'escape' || name === 'vault') && p) at.lerp(new THREE.Vector3(p.x, p.y + 0.12 + Math.sin(time * 3) * 0.02, p.z + 0.55), Math.min(1, dt * (name === 'vault' ? 1 + flight * 6 : 14)));
      if (name === 'lighthouse') {
        if (intro > 1.2) flight = Math.min(1, flight + dt / 3.4);
        const k = flight * flight * (3 - 2 * flight), h = p ?? { x: 0, y: 1, z: 1 }, l = sets.lighthouse.lamp;
        at.set(h.x + (l.x - h.x) * k, h.y + 0.6 + (l.y - h.y - 0.6) * k + Math.sin(k * Math.PI) * 4, h.z + 0.5 + (l.z - h.z - 0.5) * k);
        gem.group.scale.setScalar(1 + k * 0.7);
        if (flight >= 1) gem.group.visible = false;
      } else gem.group.scale.setScalar(name === 'vault' ? 2.3 - flight * 1.3 : 1);
      gem.group.rotation.y += dt * 1.6; gem.glow(1.5 + Math.sin(time * 4) * 0.2);
      glow.position.set(at.x, at.y - 0.1, at.z + 1.3); glow.intensity = name === 'escape' ? 11 : 16;
    } else if (name === 'vault') { glow.position.copy(sets.vault.diamond.group.position); glow.intensity = 22 + heist.lift * 50; } else glow.intensity = 0;
    if (name === 'lighthouse') { sets.lighthouse.update(0, time, { hold: heist.hold, done: phase === 'over' || phase === 'clear' }); }

    // Words and numbers
    const chapter = CHAPTERS[name], red = heist.light === 'red';
    screen.brief(name === 'call' && (phase === 'intro' || phase === 'play'));
    if (name === 'call') {
      if (phase === 'play') {
        screen.phones([...heist.crew].map(([id, t]) => { const p = phones.get(id), i = info(id); return { name: i?.name ?? '', color: i?.color, in: t.here, note: t.here ? 'Gloves on' : p?.answered ? 'Practicing' : p?.gloves ? 'Ringing' : p?.here ? 'Tap your phone' : 'On the way' }; }));
        ringIn -= dt; if (ringIn <= 0 && [...heist.crew.keys()].some((id) => !phones.get(id)?.answered)) { ringIn = 2.6; audio.play('ring'); }
      } else screen.phones(null);
    }
    if (playing) {
      if (name !== 'call') screen.goal(chapter.title, red ? 'Freeze! Not a muscle.' : chapter.goal, red ? 'freeze' : chapter.icon);
      if (name === 'vault') screen.way('Lift together', 'Free', heist.lift);
      else if (name === 'lighthouse') screen.way('The light', 'Home', heist.hold);
      else if (name !== 'call') screen.way('The way out', 'Exit', heist.progress, list.map((id) => { const t = heist.crew.get(id); return { color: info(id)?.color, at: t.safe ? 1 : t.progress, safe: t.safe }; }));
      if (heist.clock !== null) screen.clock(heist.clock);
      if (name === 'gallery' && heist.progress > 0.45 && firstTime('in:halfway')) say('gallery-on');
      if (name === 'hall' && heist.progress > 0.8 && heist.light === 'green' && firstTime('in:close')) say('hall-close');
      if (name === 'escape' && heist.clock <= 30 && firstTime('in:thirty')) say('escape-half');
      if (name === 'escape' && heist.clock <= 10 && firstTime('in:ten')) interrupt('escape-late');
      if (name === 'escape' && Math.ceil(heist.clock) !== tick) { tick = Math.ceil(heist.clock); if (tick <= 10) sound.play('count'); }
      if (name === 'vault') { stalled = heist.lift === lifted ? stalled + dt : 0; lifted = heist.lift; if (stalled > 4) { stalled = -6; say('vault-wait'); } }
    } else if (phase !== 'footage') { screen.way(null); screen.goal(null); }
    if (phase === 'steady') screen.word(String(Math.ceil(heist.left)));
    tellPhones();
  }
  let ringIn = 0, tick = 99, lifted = 0;

  // Friends' faces become paintings in the museum.
  const hung = new Map();
  async function hangPictures() {
    for (const p of players.values()) {
      if (!p.picture || hung.get(p.info.id)?.from === p.picture) continue;
      const img = new Image(); img.src = p.picture;
      try { await img.decode(); hung.set(p.info.id, { from: p.picture, img }); } catch { /* it was replaced just now */ }
    }
    for (const m of [sets.gallery, sets.hall, sets.escape]) m.hang([...hung.values()].map((h) => h.img));
  }

  async function prepare() {
    await loadStyle();
    for (const s of Object.values(sets)) s.show(true);
    await hangPictures();
    await stage.renderer.compileAsync(scene, camera);
    for (const s of Object.values(sets)) s.show(false);
    sets.call.show(true);
    const [p, l] = OPENING.call; camera.position.set(...p); camera.lookAt(...l); stage.view.x = 0;
    mood.set(MOODS.call, true);
    thieves.sync(invited());
  }

  return {
    ready: prepare(),
    speed: 1,
    get over() { return heist?.phase === 'over'; },
    get state() { return { heist, phones, thieves, sets, footage, settings, cam, mood }; },
    begin, async rematch() { begin(); },
    heard, update,
    button() {}, changeDelay() { return undefined; },
    showScores() { hangPictures().catch(() => {}); },
    sync() {
      if (!heist) return;
      for (const id of invited()) if (!heist.crew.has(id)) heist.join(id);
      // Someone whose phone never came back shouldn't hold up the call.
      for (const [id, t] of heist.crew) if (!t.here && !info(id)?.connected && heist.scene === 'call') heist.leave(id);
      thieves.sync([...heist.crew.keys()]);
    },
    leave(id) { heist?.leave(id); phones.delete(id); thieves.remove(id); },
    dispose() {
      jobs = []; heist = null;
      audio.dispose(); screen.dispose(); thieves.dispose(); mood.restore();
      camera.up.set(0, 1, 0);
      for (const o of [spot, spot.target, glow, gem.group, ...Object.values(sets).map((s) => s.group)]) {
        o.removeFromParent();
        o.traverse((m) => { if (!m.isMesh && !m.isPoints && !m.isSprite) return; if (!m.isSprite) m.geometry.dispose(); for (const mat of [m.material].flat()) { if (mat.map && !mat.map.userData?.keep) mat.map.dispose(); mat.dispose(); } });
      }
      gsap.killTweensOf(cam);
    },
  };
}
