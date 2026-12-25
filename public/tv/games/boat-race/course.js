// Makes up a new race course: a long inflatable water slide with bends, waterfalls and obstacles.
// The race always runs along x. z is across the river. There is no drawing in here.
export const START = 15; // the start line
export const SEA = -3.6; // the sea around the slide
const TOP = 2.4, DROP = 1.7; // how high the river starts, and how far each waterfall falls
const SECTION = 25, BOAT = 0.95, GAP = 2.7; // GAP is the smallest space left for a boat

// The same seed always makes the same course.
export const dice = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function makeCourse({ seed = 1, players = 6, race = 1 } = {}) {
  const random = dice(seed * 7919 + 13), between = (a, b) => a + (b - a) * random(), side = () => (random() < 0.5 ? -1 : 1);
  for (let i = 0; i < 5; i++) random();
  const wide = 4.9 + 0.11 * players;

  // ---------- The order of the obstacles ----------
  const rest = ['rocks', 'booms', 'spinner', 'ducks', 'whirl', 'gate', 'spinner', 'ducks', race > 1 ? 'booms' : 'balls', 'rocks', 'booms', 'whirl', 'gate'];
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  for (let i = 1; i < rest.length; i++) if (rest[i] === rest[i - 1]) { const j = (i + 3) % rest.length; [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const kinds = ['balls', ...rest]; // something soft first, while everyone is close together
  const falls = [], sections = [];
  let x = START + 12;
  kinds.forEach((kind, i) => {
    sections.push({ kind, x });
    x += SECTION;
    // Three waterfalls, so the river never goes below the sea.
    if (i % 4 === 3) { falls.push({ x: x + 1, drop: DROP }); x += 9; }
  });
  const finish = x + 7, end = finish + 24;

  // ---------- The shape of the river ----------
  const a = random() * 6.28, b = random() * 6.28, flip = side();
  const pinches = sections.filter((s) => s.kind === 'gate').map((s) => ({ x: s.x + SECTION / 2, to: 2.9 }));
  const bend = (at) => flip * (3.9 * Math.sin(at * 0.052 + a) + 1.7 * Math.sin(at * 0.104 + b));
  const center = (at) => bend(at) * smooth(START, START + 34, at) * (1 - smooth(finish - 30, finish - 4, at));
  const slope = (at) => (center(at + 0.1) - center(at - 0.1)) / 0.2;
  const half = (at) => {
    let w = wide + (8.6 - wide) * smooth(finish + 1, finish + 9, at);
    for (const p of pinches) w += (p.to - w) * (1 - smooth(3.5, 9.5, Math.abs(at - p.x)));
    return w;
  };
  // Still water, without waves. It steps down at each waterfall.
  const level = (at) => { let y = TOP; for (const f of falls) if (at > f.x + 0.35) y -= f.drop; return y; };

  // ---------- Obstacles ----------
  const items = [];
  const add = (kind, at, off, more) => { const item = { kind, x: at, z: center(at) + off, ...more }; items.push(item); return item; };
  const clear = (at, z, r) => items.every((o) => {
    if (o.kind === 'boom') return Math.abs(o.x - at) > r + 2;
    if (o.kind === 'spinner') return Math.abs(o.x - at) > r + o.arm + 1;
    if (o.kind === 'duck') return Math.abs(o.x - at) > r + 2.4;
    return Math.hypot(o.x - at, o.z - z) > (o.r ?? 1) + r + GAP;
  });
  const build = {
    rocks(from) {
      let left = 3 + race;
      for (let tries = 0; left && tries < 90; tries++) {
        const at = from + between(2, SECTION - 3), r = between(0.65, 1.05), w = half(at), off = between(-1, 1) * (w - 0.4);
        const space = w - Math.abs(off) - r; // either a boat fits past it, or it sits in the wall
        if ((space > GAP || space < 0.3) && clear(at, center(at) + off, r)) { add('rock', at, off, { r }); left--; }
      }
    },
    booms(from) { // floating barriers with a way round on alternate sides
      let s = side();
      for (let i = 0; i < 2; i++, s = -s) {
        const at = from + 5 + i * 13, w = half(at), open = 5.3 - race * 0.3 + (players > 8 ? 0.7 : 0);
        add('boom', at, s * w, { r: 0.42, x2: at + 0.6, z2: center(at) - s * (w - open) });
      }
    },
    spinner(from) { const at = from + SECTION / 2; add('spinner', at, 0, { r: 0.4, arm: half(at) - 1.7, speed: side() * (0.95 + race * 0.16), phase: random() * 6.28 }); },
    ducks(from) { for (let i = 0; i < 2 + (race > 1); i++) { const at = from + 4 + i * 7.5; add('duck', at, 0, { r: 1.15, span: half(at) - 1.8, speed: 0.75 + race * 0.12, phase: i * 2.1 + random() }); } },
    whirl(from) { const s = side(); [0, 1].forEach((i) => { const at = from + 6 + i * 12; add('whirl', at, (i ? -s : s) * (half(at) - 3), { r: 2.7, speed: i ? -1 : 1 }); }); },
    gate(from) { add('boost', from + SECTION / 2, 0, { r: 1.25 }); },
    balls(from) { for (let i = 0; i < 9 + Math.floor(players / 3); i++) { const at = from + between(3, SECTION - 4); add('ball', at, between(-1, 1) * (half(at) - 1), { r: between(0.55, 0.85) }); } },
  };
  for (const s of sections) build[s.kind](s.x);
  for (const s of sections) { // boost pads, wherever there is room
    if (s.kind === 'gate' || random() < 0.3) continue;
    for (let tries = 0; tries < 30; tries++) {
      const at = s.x + between(1, SECTION - 1), off = between(-1, 1) * (half(at) - 1.6);
      if (items.every((o) => o.kind === 'ball' || (o.kind === 'duck' ? true : clearOf(o, at, center(at) + off)))) { add('boost', at, off, { r: 1.25 }); break; }
    }
  }
  function clearOf(o, at, z) {
    if (o.kind === 'boom') return Math.abs(o.x - at) > 2.6;
    return Math.hypot(o.x - at, o.z - z) > (o.kind === 'spinner' ? 2.6 : (o.r ?? 1) + 2.2);
  }
  items.sort((p, q) => p.x - q.x);

  return { seed, players, race, finish, end, falls, sections, items, center, slope, half, level, wide };
}

// Where a moving obstacle is right now. The physics and the drawing both ask this.
export function whereIs(item, time) {
  if (item.kind === 'duck') { const t = time * item.speed + item.phase; return { x: item.x, z: item.z + Math.sin(t) * item.span, vz: Math.cos(t) * item.span * item.speed }; }
  if (item.kind === 'spinner') return { x: item.x, z: item.z, angle: item.phase + time * item.speed };
  return item;
}
