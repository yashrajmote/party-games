// The rules of the Boat Race: who finished where, and who has the most points after the last race.
// The last race counts double, so almost everyone can still win.
const POINTS = [10, 8, 6, 5, 4, 3, 2]; // 1st, 2nd, 3rd... everyone after that gets 1
export const RACES = 3;
export const pointsFor = (place) => POINTS[place - 1] ?? 1;
export const ordinal = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

export class GrandPrix {
  constructor({ races = RACES } = {}) {
    this.races = races;
    this.race = 0;
    this.points = new Map(); // id -> points so far
    this.places = new Map(); // id -> place in the latest race
    this.racing = new Set(); // still on the course
    this.finished = []; // ids, in the order they crossed the line
    this.over = true;
  }

  startRace(ids) {
    this.race++;
    this.racing = new Set(ids);
    this.finished = [];
    this.places = new Map();
    this.over = false;
    for (const id of ids) if (!this.points.has(id)) this.points.set(id, 0);
  }

  // Someone crossed the line. Returns their place.
  finish(id) {
    if (this.over || !this.racing.delete(id)) return null;
    this.finished.push(id);
    return this.finished.length;
  }

  // Someone left the party for good.
  leave(id) {
    this.racing.delete(id);
    this.finished = this.finished.filter((f) => f !== id);
    this.points.delete(id); this.places.delete(id);
  }

  // The race is over. "order" lists whoever is still on the course, furthest along first.
  end(order = []) {
    if (this.over) return null;
    this.over = true;
    const late = [...order.filter((id) => this.racing.has(id)), ...[...this.racing].filter((id) => !order.includes(id))];
    const result = [...this.finished, ...late].map((id, i) => {
      const place = i + 1, gain = pointsFor(place) * (this.last ? 2 : 1);
      this.places.set(id, place);
      this.points.set(id, (this.points.get(id) ?? 0) + gain);
      return { id, place, gain };
    });
    this.racing.clear();
    return result;
  }

  get last() { return this.race >= this.races; }

  // Best first. When points are equal, whoever did better in the latest race is ahead.
  standings() {
    return [...this.points].map(([id, points]) => ({ id, points, latest: this.places.get(id) ?? 99 }))
      .sort((p, q) => q.points - p.points || p.latest - q.latest);
  }
}
