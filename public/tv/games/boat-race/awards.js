// Funny awards for the podium. The race counts what happens to everyone, and this picks one award each.
// To change the jokes, edit the words in AWARDS and SPARE.
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

// Each of these goes to someone who really did it the most. "what" is the thing that is counted.
// "face" is how the winner reacts.
export const AWARDS = [
  { what: 'spinner', title: 'Most octopus hugs', line: (n) => `${n} ${n === 1 ? 'hug' : 'hugs'}`, face: 'dizzy' },
  { what: 'duck', title: 'Duck magnet', line: (n) => `hit a duck ${times(n)}`, face: 'shocked' },
  { what: 'whirl', title: 'Dizziest captain', line: (n) => `went round a whirlpool ${times(n)}`, face: 'dizzy' },
  { what: 'rescue', title: 'Balloon VIP', line: (n) => `got carried ${times(n)}`, face: 'laughing' },
  { what: 'boom', title: 'Pole position', line: (n) => `hit a pole ${times(n)}`, face: 'hurt' },
  { what: 'rock', title: 'Rock star', line: (n) => `hit a rock ${times(n)}`, face: 'hurt' },
  { what: 'wall', title: 'Wallflower', line: (n) => `hit the wall ${times(n)}`, face: 'hurt' },
  { what: 'bump', title: 'Boat rage', line: (n) => `rammed people ${times(n)}`, face: 'angry' },
  { what: 'target', title: "Everyone's target", line: (n) => `got rammed ${times(n)}`, face: 'crying' },
  { what: 'boost', title: 'Speed demon', line: (n) => `hit the arrows ${times(n)}`, face: 'laughing' },
  { what: 'clean', title: 'Squeaky clean', line: (n) => (n ? `only crashed ${times(n)}` : 'never crashed'), face: 'laughing', least: true },
];
// For anyone who wasn't the most at anything.
export const SPARE = [
  { title: 'Just here for the swim', line: 'no further questions', face: 'laughing' },
  { title: 'Calm under pressure', line: 'or possibly asleep', face: 'dizzy' },
  { title: 'Best dressed captain', line: 'the octopus agrees', face: 'laughing' },
  { title: 'Future champion', line: 'any day now', face: 'crying' },
  { title: 'Moral support', line: 'it really helped', face: 'laughing' },
  { title: 'Nicest wave', line: 'the wet kind', face: 'laughing' },
  { title: 'Wants a rematch', line: 'right now', face: 'angry' },
  { title: 'Knows a shortcut', line: "it didn't work", face: 'shocked' },
];
const CRASHES = ['spinner', 'duck', 'boom', 'rock'];

export class Tally {
  constructor() { this.counts = new Map(); } // id -> { duck: 3, rock: 1, ... }
  add(id, what) {
    if (!this.counts.has(id)) this.counts.set(id, {});
    const mine = this.counts.get(id);
    mine[what] = (mine[what] ?? 0) + 1;
  }
  leave(id) { this.counts.delete(id); }
  of(id, what) {
    const mine = this.counts.get(id) ?? {};
    return what === 'clean' ? CRASHES.reduce((n, k) => n + (mine[k] ?? 0), 0) : mine[what] ?? 0;
  }

  // One award for every id, all different. Returns [{ id, title, line, face }] in the same order as ids.
  awards(ids) {
    // What each player really was the most (or least) at, with whatever stands out most first.
    const could = new Map(ids.map((id) => [id, []]));
    for (const award of AWARDS) {
      const all = ids.map((id) => this.of(id, award.what)), best = award.least ? Math.min(...all) : Math.max(...all);
      if ((!award.least && best < 1) || all.every((n) => n === best)) continue; // nobody stands out
      const middle = all.reduce((a, b) => a + b, 0) / all.length, stands = award.least ? (middle + 1) / (best + 1) : (best + 1) / (middle + 1);
      ids.forEach((id, i) => { if (all[i] === best) could.get(id).push({ award, n: best, stands }); });
    }
    for (const list of could.values()) list.sort((a, b) => b.stands - a.stands);

    // Hand them out. If someone's only award is taken, its owner swaps to another one when they can.
    const given = new Map(); // award -> { id, n }
    const give = (id, seen) => could.get(id).some(({ award, n }) => {
      if (seen.has(award)) return false;
      seen.add(award);
      if (given.has(award) && !give(given.get(award).id, seen)) return false;
      given.set(award, { id, n });
      return true;
    });
    for (const id of ids) give(id, new Set());

    const mine = new Map([...given].map(([{ title, line, face }, { id, n }]) => [id, { id, title, line: line(n), face }]));
    let spare = 0;
    return ids.map((id) => mine.get(id) ?? { id, ...SPARE[spare++ % SPARE.length] });
  }
}
