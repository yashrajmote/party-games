// The rules of Bumper Boats: who is still afloat, who wins the round, who wins the match.
// There is no drawing or physics in here, so it can be tested on its own.
export const TOO_CLOSE = 0.15; // two boats lost within this many seconds is a draw

// Big parties need fewer wins, or the match would go on all night.
export const winsNeeded = (players) => (players > 8 ? 3 : 4);

export class Match {
  constructor({ need = 3 } = {}) {
    this.need = need;
    this.round = 0;
    this.wins = new Map(); // id -> rounds won
    this.splashes = new Map(); // id -> how many boats they knocked out
    this.alive = new Set();
    this.over = true;
  }

  startRound(ids) {
    this.round++;
    this.alive = new Set(ids);
    this.lost = []; // { id, time }, in the order they fell
    this.over = false;
    for (const id of ids) if (!this.wins.has(id)) this.wins.set(id, 0);
  }

  // A boat went over the edge. "by" is whoever bumped it, if anyone.
  out(id, time, by = null) {
    if (this.over || !this.alive.delete(id)) return false;
    this.lost.push({ id, time });
    if (by && by !== id) this.splashes.set(by, (this.splashes.get(by) ?? 0) + 1);
    return true;
  }

  // Someone left the party for good.
  leave(id, time) {
    this.out(id, time);
    this.lost = (this.lost ?? []).filter((l) => l.id !== id); // someone who left can't win
    this.wins.delete(id);
    this.splashes.delete(id);
  }

  // Ask often. Returns nothing until the round is decided, then { winner, match } once.
  // winner is null for a draw. match is the match winner, if there is one.
  check(time) {
    if (this.over || this.alive.size > 1) return null;
    const last = this.lost.at(-1);
    if (last && time - last.time < TOO_CLOSE) return null; // the last boat might be going over too
    this.over = true;
    let [winner = null] = this.alive;
    if (!winner && last) {
      const before = this.lost.at(-2);
      if (!before || last.time - before.time >= TOO_CLOSE) winner = last.id; // it stayed afloat a little longer
    }
    if (winner) this.wins.set(winner, (this.wins.get(winner) ?? 0) + 1);
    return { winner, match: winner && this.wins.get(winner) >= this.need ? winner : null };
  }

  // Whoever knocked out the most boats, for the winner screen.
  topSplasher() {
    const [best] = [...this.splashes].sort((a, b) => b[1] - a[1]);
    return best && best[1] > 1 ? { id: best[0], count: best[1] } : null;
  }
}
