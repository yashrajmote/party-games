// The room: who is playing, what they look like, and who is the host.
// This file has no networking in it, so it can be tested on its own.
import { randomBytes, randomInt } from 'node:crypto';
import {
  MAX_PLAYERS, PLAYER_COLORS, HAIR_STYLES, HAIR_COLORS, EXPRESSIONS, BUTTONS,
} from '../public/shared/options.js';

// No I, O, 0 or 1, because they are easy to mix up on a TV.
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function makeRoomCode() {
  return Array.from({ length: 4 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
}

export function cleanName(raw) {
  return String(raw ?? '')
    .normalize('NFC')
    .replace(/[\p{C}<>]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12)
    .trim();
}

export class Room {
  constructor(code = makeRoomCode()) {
    this.code = code;
    this.players = new Map(); // id -> player
    this.nextNumber = 1;
  }

  isCode(code) {
    return String(code ?? '').trim().toUpperCase() === this.code;
  }

  byToken(token) {
    if (typeof token !== 'string' || token.length < 16) return null;
    for (const p of this.players.values()) if (p.token === token) return p;
    return null;
  }

  // Join as a new player, or come back as the same one if the token matches.
  join({ code, name, token, bot = false }) {
    const returning = this.byToken(token);
    if (returning) {
      returning.connected = true;
      const newName = cleanName(name);
      if (newName && newName !== returning.name) returning.name = this.uniqueName(newName, returning.id);
      this.pickHost();
      return { ok: true, player: returning, returning: true };
    }
    if (!this.isCode(code)) return { ok: false, error: 'That room code is not right. Check the TV.' };
    const clean = cleanName(name);
    if (!clean) return { ok: false, error: 'Please type a name.' };
    if (this.players.size >= MAX_PLAYERS && !this.dropOneAbsent()) {
      return { ok: false, error: `The room is full (${MAX_PLAYERS} players).` };
    }
    const player = {
      id: `p${this.nextNumber++}`,
      token: randomBytes(16).toString('hex'),
      name: this.uniqueName(clean),
      color: this.freeColor(),
      hair: { style: 'short', color: 'brown' },
      ready: false,
      connected: true,
      host: false,
      bot, // a pretend player, steered by the TV during games
      ping: null,
      held: new Set(),
      faces: {}, // expression -> image bytes, kept only in memory
    };
    this.players.set(player.id, player);
    this.pickHost();
    return { ok: true, player, returning: false };
  }

  uniqueName(name, exceptId) {
    const taken = new Set(
      [...this.players.values()].filter((p) => p.id !== exceptId).map((p) => p.name.toLowerCase()),
    );
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const tryName = `${name.slice(0, 10).trim()} ${n}`;
      if (!taken.has(tryName.toLowerCase())) return tryName;
    }
  }

  freeColor() {
    const used = new Set([...this.players.values()].map((p) => p.color));
    return PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[0];
  }

  // The host is the first connected player. They get the Start button.
  pickHost() {
    const people = [...this.players.values()].filter((p) => p.connected && !p.bot);
    const current = people.find((p) => p.host);
    if (current) return current;
    for (const p of this.players.values()) p.host = false;
    const [next] = people;
    if (next) next.host = true;
    return next ?? null;
  }

  // Everyone who is here and has finished choosing a face.
  readyPlayers() { return [...this.players.values()].filter((p) => p.connected && p.ready); }

  dropOneAbsent() {
    const absent = [...this.players.values()].find((p) => !p.connected);
    return absent ? this.remove(absent.id) : false;
  }

  disconnect(id) {
    const p = this.players.get(id);
    if (!p) return [];
    p.connected = false;
    p.awaySince = Date.now();
    p.ping = null;
    const released = [...p.held]; // buttons that must be let go
    p.held.clear();
    this.pickHost();
    return released;
  }

  remove(id) {
    const gone = this.players.delete(id);
    if (gone) this.pickHost();
    return gone;
  }

  setHair(id, hair) {
    const p = this.players.get(id);
    if (!p || !hair) return false;
    if (HAIR_STYLES.some((h) => h.id === hair.style)) p.hair.style = hair.style;
    if (HAIR_COLORS.some((h) => h.id === hair.color)) p.hair.color = hair.color;
    if (typeof hair.glasses === 'boolean') p.hair.glasses = hair.glasses; // not set: the TV decides from the photo
    return true;
  }

  setFace(id, expression, bytes) {
    const p = this.players.get(id);
    if (!p || !EXPRESSIONS.includes(expression)) return false;
    p.faces[expression] = bytes;
    return true;
  }

  // Returns true only when the button really changed, so repeats are ignored.
  setButton(id, button, down) {
    const p = this.players.get(id);
    if (!p || !BUTTONS.includes(button)) return false;
    if (down === p.held.has(button)) return false;
    if (down) p.held.add(button); else p.held.delete(button);
    return true;
  }

  // What the TV and phones may see. Never includes the secret token.
  publicPlayers() {
    return [...this.players.values()].map((p) => ({
      id: p.id, name: p.name, color: p.color, hair: { ...p.hair }, ready: p.ready,
      connected: p.connected, host: p.host, bot: p.bot, ping: p.ping, faces: Object.keys(p.faces),
    }));
  }
}
