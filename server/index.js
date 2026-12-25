// The party server. Start it with: npm start
import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { Server } from 'socket.io';
import { EMOTES, EXPRESSIONS } from '../public/shared/options.js';
import { FriendPhotos, isImage } from './faces.js';
import { isThisMac, wifiAddress } from './network.js';
import { Room } from './room.js';
import { createSecureDoor, noTunnel } from './secure.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 3000;
const room = new Room(process.env.ROOM_CODE);
const friends = new FriendPhotos(process.env.FRIENDS_DIR || path.join(root, 'friends'));

const app = express();
const http = createServer(app);
const io = new Server(http, {
  maxHttpBufferSize: 6e6, // room for one selfie
  pingInterval: 5000,
  pingTimeout: 6000,
  // Only accept connections from our own pages, not from other websites.
  allowRequest: (req, done) => {
    const { origin, host } = req.headers;
    let ok = true;
    if (origin) { try { ok = new URL(origin).host === host; } catch { ok = false; } }
    done(null, ok);
  },
});

// ---------- Pages and files ----------
app.disable('x-powered-by');
app.use((req, res, next) => { res.set('Cache-Control', 'no-cache'); next(); });
app.get('/', (req, res) => res.redirect(isThisMac(req.socket.remoteAddress) ? '/tv' : '/controller'));
for (const folder of ['tv', 'controller', 'shared', 'models']) {
  app.use(`/${folder}`, express.static(path.join(root, 'public', folder)));
}
const libraries = {
  three: 'three', rapier: '@dimforge/rapier3d-compat', gsap: 'gsap', quarks: 'three.quarks/dist',
  'quarks-core': 'quarks.core/dist', postprocessing: 'postprocessing/build', mediapipe: '@mediapipe/tasks-vision',
};
for (const [url, folder] of Object.entries(libraries)) {
  app.use(`/lib/${url}`, express.static(path.join(root, 'node_modules', folder), { maxAge: '1h' }));
}

// The chunky title font that comes with every Mac.
const FONT = '/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf';
app.get('/font.ttf', (req, res) => (existsSync(FONT) ? res.sendFile(FONT) : res.sendStatus(404)));

app.get('/qr.svg', async (req, res) => {
  res.type('svg').send(await QRCode.toString(joinAddress(), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }));
});

// Lets the pretend players on this Mac find the room.
app.get('/room-code', (req, res) => (isThisMac(req.socket.remoteAddress) ? res.type('text').send(room.code) : res.sendStatus(403)));

// A quick health check: http://localhost:3000/status
app.get('/status', (req, res) => {
  if (!isThisMac(req.socket.remoteAddress)) return res.sendStatus(403);
  return res.json({ tv: Boolean(tv), mode, ...tvHealth, secure: door.url ? { url: door.url, phones: door.ids() } : null, players: room.publicPlayers() });
});

// The head studio: http://localhost:3000/tv/studio.html. Only this Mac can use it.
function studio(req, res, next) {
  const here = isThisMac(req.socket.remoteAddress) && ['localhost', '127.0.0.1'].includes(req.hostname);
  const { origin, host } = req.headers;
  return here && (!origin || origin === `http://${host}`) ? next() : res.sendStatus(403);
}
app.get('/studio/friends', studio, async (req, res) => {
  const list = [...(await friends.list()).values()];
  res.json(await Promise.all(list.map(async (f) => ({ name: f.name, expressions: Object.keys(f.files), look: await friends.look(f.name) }))));
});
app.get('/studio/photo/:name/:expression', studio, async (req, res) => {
  try {
    const bytes = await friends.photo(req.params.name, req.params.expression, 3000);
    return bytes ? res.type('jpeg').send(bytes) : res.sendStatus(404);
  } catch { return res.sendStatus(500); }
});
app.post('/studio/look/:name', studio, express.json({ limit: '2kb' }), async (req, res) => {
  try { return res.sendStatus((await friends.saveLook(req.params.name, req.body)) ? 204 : 400); } catch { return res.sendStatus(500); }
});

// Small friend photos for the "who are you?" list. Needs the room code.
app.get('/friend-photo/:name', async (req, res) => {
  if (!room.isCode(req.query.room)) return res.sendStatus(403);
  try {
    const bytes = await friends.photo(req.params.name, 'normal', 240);
    return bytes ? res.type('jpeg').send(bytes) : res.sendStatus(404);
  } catch (err) {
    console.error(`Could not read the photo for ${req.params.name}: ${err.message}`);
    return res.sendStatus(500);
  }
});

function joinAddress() {
  return `http://${wifiAddress() ?? 'localhost'}:${PORT}/controller?room=${room.code}`;
}

// ---------- Live connections ----------
let tv = null; // the one TV page that runs the game
// Games that use movement. Their phones move to a secure page, because iPhones only share movement with those.
const SECURE = { heist: { min: 2, max: 8, name: 'Laser Heist' }, check: { min: 1, max: 8, name: 'The phone check' } };
const GAMES = ['boats', 'race', ...Object.keys(SECURE)];
let mode = 'lobby'; // 'lobby', 'test' or one of the games
const PICKS = ['boats', 'race', 'heist']; // the games in the lobby's selector
let picked = 'boats';
function pick(next) {
  if (!PICKS.includes(next)) return;
  picked = next;
  tv?.emit('picked', picked);
  sendPhones();
}
let game = null; // what the TV last said about the game being played
let tvHealth = {}; // frame rate and problems, reported by the TV page

const phones = () => [...io.sockets.sockets.values()].filter((s) => s.data.playerId);
const phoneOf = (id) => phones().find((s) => s.data.playerId === id);

function sendPlayers() {
  tv?.emit('players', room.publicPlayers());
  sendPhones();
}
function sendPhones() {
  const players = room.publicPlayers();
  for (const s of phones()) {
    const me = players.find((p) => p.id === s.data.playerId);
    if (me) s.emit('you', { ...me, mode, picked, tv: Boolean(tv), canStart: room.readyPlayers().length >= 2, game: myGame(me.id), door: doorLink(me) });
  }
}

// The part of the game news that one phone needs.
function myGame(id) {
  if (!game) return null;
  const { phase, round, need, playing, alive, wins, places, winner } = game;
  return { phase, round, need, wins: wins[id] ?? 0, place: places[id] ?? 0, playing: playing.includes(id), afloat: alive.includes(id), won: winner === id };
}

function sendFace(id, expression) {
  const bytes = room.players.get(id)?.faces[expression];
  if (bytes) tv?.emit('face', { id, expression, bytes });
}

let opening = false;
async function setMode(next) {
  if (!['lobby', 'test', ...GAMES].includes(next)) return { ok: false, error: 'That game does not exist.' };
  const { min = 2, max = 99, name } = Object.hasOwn(SECURE, next) ? SECURE[next] : {}, ready = room.readyPlayers().length;
  if (GAMES.includes(next) && !tv) return { ok: false, error: 'Open the TV page on the Mac first.' };
  if (GAMES.includes(next) && ready < min && mode !== next) return { ok: false, error: `You need at least ${min} ${min === 1 ? 'player who is' : 'players who are'} ready.` };
  if (ready > max) return { ok: false, error: `${name} is for up to ${max} players. There are ${ready} here.` };
  if (next in SECURE) {
    if (opening) return { ok: false, error: 'Already opening. One moment.' };
    opening = true;
    try { await goingHome; await door.open(); } catch (err) {
      console.error(`The secure page could not open: ${err.message}`);
      return { ok: false, error: err.message };
    } finally { opening = false; }
  } else sendHome();
  mode = next;
  game = null;
  if (PICKS.includes(next)) { picked = next; tv?.emit('picked', picked); }
  tv?.emit('mode', mode);
  sendPlayers();
  return { ok: true };
}

// ---------- The secure page, for games that use movement ----------
const HOP = 60_000; // how long a phone may take to move between the two pages
const hopping = new Map(); // player id -> timer
let goingHome = null;
const door = createSecureDoor({
  root, port: Number(process.env.SECURE_PORT) || PORT + 1, tunnel: process.env.HEIST_TUNNEL === 'off' ? noTunnel : undefined,
  on: {
    arrive(id) {
      const p = room.players.get(id);
      if (!p) return;
      clearTimeout(hopping.get(id)); hopping.delete(id);
      p.connected = true;
      room.pickHost();
      tv?.emit('heist', { id, type: 'arrive' });
      sendPlayers();
    },
    gone(id) { tv?.emit('heist', { id, type: 'gone' }); hop(id); },
    message(id, news) {
      if (news.type === 'quit') { if (room.players.get(id)?.host) setMode('lobby'); return; }
      tv?.emit('heist', { id, ...news });
    },
  },
});
// The part after # is never sent over the internet. It holds a private ticket, and the phone adds its way back.
function doorLink({ id, bot }) {
  if (!(mode in SECURE) || !door.url) return null;
  return `${bot ? `http://localhost:${door.port}` : door.url}/#${door.ticketFor(id)}`;
}
// Everyone goes back to the lobby page, then the door and the tunnel close.
function sendHome() {
  if (!door.url || goingHome) return;
  door.send(null, { home: true });
  goingHome = new Promise((done) => { setTimeout(done, 1200); }).then(() => door.close()).finally(() => { goingHome = null; });
}
// A phone left one page. Keep its place while it opens the other one.
function hop(id) {
  clearTimeout(hopping.get(id));
  hopping.set(id, setTimeout(() => {
    hopping.delete(id);
    if (room.players.has(id) && !phoneOf(id) && !door.has(id)) { room.disconnect(id); console.log(`${room.players.get(id).name} lost connection (their place is saved)`); sendPlayers(); }
  }, HOP).unref());
}

// Every message goes through here, so a broken one can never stop the party.
function listen(socket, event, handler) {
  socket.on(event, async (...args) => {
    const reply = typeof args.at(-1) === 'function' ? args.pop() : () => {};
    try { await handler(args[0] ?? {}, reply); } catch (err) {
      console.error(`Problem with "${event}": ${err.message}`);
      reply({ ok: false, error: 'Something went wrong. Please try again.' });
    }
  });
}

io.on('connection', (socket) => {
  if (socket.handshake.auth?.role === 'tv') return connectTv(socket);
  return connectPhone(socket);
});

function connectTv(socket) {
  // Only this Mac may be the TV, so a phone can't take over the game.
  if (!isThisMac(socket.handshake.address)) {
    socket.emit('refused', 'Open the TV page on the Mac itself, at http://localhost:' + PORT + '/tv');
    return socket.disconnect(true);
  }
  if (tv) { tv.emit('replaced'); tv.disconnect(true); }
  tv = socket;
  if (GAMES.includes(mode)) mode = 'lobby'; // a reloaded TV page starts again from the lobby
  sendHome();
  game = null;
  socket.emit('room', { code: room.code, address: joinAddress(), mode, picked });
  sendPlayers();
  for (const p of room.players.values()) for (const e of Object.keys(p.faces)) sendFace(p.id, e);

  // The TV draws the 3D head, then the phone shows a picture of it.
  listen(socket, 'preview', ({ id, expression, image, found, hairGuess, glasses }) => {
    if (!Buffer.isBuffer(image)) return;
    phoneOf(id)?.emit('preview', { expression, image, found: Boolean(found), hairGuess, glasses: Boolean(glasses) });
  });
  listen(socket, 'mode', async (next, reply) => reply(await setMode(next)));
  listen(socket, 'pick', pick);
  // What the phones on the secure page should show, and who is there already.
  listen(socket, 'cue', ({ to = null, ...cue }) => door.send(to, cue));
  listen(socket, 'who-is-here', () => { for (const id of door.ids()) socket.emit('heist', { id, type: 'arrive' }); });
  // News about the game, which each phone shows in its own way.
  listen(socket, 'game', (news) => {
    if (!GAMES.includes(mode)) return;
    const ids = (list) => (Array.isArray(list) ? list.map(String) : []);
    game = {
      phase: String(news.phase), round: Number(news.round) || 0, need: Number(news.need) || 0, winner: news.winner ?? null,
      playing: ids(news.playing), alive: ids(news.alive), wins: Object(news.wins), places: Object(news.places),
    };
    sendPhones(); // not the TV: it would answer with more news, forever
  });
  listen(socket, 'buzz', ({ id, ms }) => { phoneOf(id)?.emit('buzz', Math.min(400, Number(ms) || 0)); });
  listen(socket, 'health', (h) => {
    tvHealth = { fps: h?.fps, sharpness: h?.sharpness, slowestFrame: h?.slowestFrame, browser: h?.browser, problems: h?.problems };
    if (h?.newProblem) console.error(`TV page problem: ${h.newProblem}`);
  });
  listen(socket, 'clear-away', () => {
    for (const p of [...room.players.values()]) if (!p.connected) room.remove(p.id);
    sendPlayers();
  });
  socket.on('disconnect', () => { if (tv === socket) { tv = null; sendPlayers(); } });
}

function connectPhone(socket) {
  const me = () => room.players.get(socket.data.playerId);

  listen(socket, 'check-room', async ({ code }, cb) => {
    if (!room.isCode(code)) return cb({ ok: false, error: 'That room code is not right. Check the TV.' });
    const list = [...(await friends.list()).values()].map((f) => f.name);
    return cb({ ok: true, friends: list });
  });

  listen(socket, 'join', (data, cb) => {
    const bot = data.bot === true && isThisMac(socket.handshake.address); // only this Mac can add pretend players
    const result = room.join({ ...data, bot });
    if (!result.ok) return cb(result);
    const { player } = result;
    const old = phoneOf(player.id);
    socket.data.playerId = player.id;
    if (old && old !== socket) { old.data.playerId = null; old.emit('replaced'); old.disconnect(true); }
    cb({
      ok: true, token: player.token, returning: result.returning, room: room.code,
      player: room.publicPlayers().find((p) => p.id === player.id),
    });
    console.log(`${player.name} ${result.returning ? 'came back' : 'joined'}`);
    sendPlayers();
    return undefined;
  });

  listen(socket, 'selfie', ({ expression, bytes }, cb) => {
    if (!me() || !EXPRESSIONS.includes(expression)) return cb({ ok: false, error: 'Please join again.' });
    if (!isImage(bytes)) return cb({ ok: false, error: 'That photo could not be read. Try another.' });
    if (!tv) return cb({ ok: false, error: 'The TV page is not open yet. Open it on the Mac first.' });
    if (expression === 'normal') { me().faces = {}; delete me().hair.glasses; } // a new face replaces the old set
    room.setFace(me().id, expression, bytes);
    sendPlayers();
    sendFace(me().id, expression);
    return cb({ ok: true });
  });

  listen(socket, 'use-friend', async ({ name }, cb) => {
    const id = me()?.id;
    if (!id) return cb({ ok: false, error: 'Please join again.' });
    if (!tv) return cb({ ok: false, error: 'The TV page is not open yet. Open it on the Mac first.' });
    try {
      const faces = {};
      for (const e of EXPRESSIONS) {
        const bytes = await friends.photo(name, e, 3000); // big, so small faces stay sharp
        if (bytes) faces[e] = bytes;
      }
      if (!faces.normal || !room.players.has(id)) return cb({ ok: false, error: 'No photo found for that name.' });
      room.players.get(id).faces = faces;
      delete room.players.get(id).hair.glasses;
      const look = await friends.look(name);
      if (look) room.setHair(id, look);
      sendPlayers();
      for (const e of Object.keys(faces)) sendFace(id, e);
      return cb({ ok: true, look: Boolean(look?.color) });
    } catch (err) {
      console.error(`Could not read the photos for ${name}: ${err.message}`);
      return cb({ ok: false, error: 'That photo could not be opened. Take a selfie instead.' });
    }
  });

  listen(socket, 'hair', (hair) => { if (me() && room.setHair(me().id, hair)) sendPlayers(); });
  listen(socket, 'ready', (ready) => { if (me()) { me().ready = Boolean(ready); sendPlayers(); } });

  listen(socket, 'button', ({ button, down }) => {
    if (me() && room.setButton(me().id, button, Boolean(down))) {
      tv?.emit('button', { id: me().id, button, down: Boolean(down) });
    }
  });
  listen(socket, 'emote', (emote) => {
    if (me() && EMOTES.some((e) => e.id === emote)) tv?.emit('emote', { id: me().id, emote });
  });
  listen(socket, 'pick', (next) => { if (me()?.host) pick(next); });
  listen(socket, 'mode', async (next, reply) => reply(me()?.host ? await setMode(next) : { ok: false, error: 'Only the host can do that.' }));

  listen(socket, 'leave', () => {
    const p = me();
    if (!p) return;
    socket.data.playerId = null;
    door.forget(p.id);
    room.remove(p.id);
    console.log(`${p.name} left`);
    sendPlayers();
  });

  socket.on('disconnect', () => {
    const p = me();
    if (!p) return;
    if (door.url) { // it is probably on its way to the secure page, or already there
      for (const button of p.held) tv?.emit('button', { id: p.id, button, down: false });
      p.held.clear();
      if (!door.has(p.id)) hop(p.id);
      return;
    }
    for (const button of room.disconnect(p.id)) tv?.emit('button', { id: p.id, button, down: false });
    console.log(`${p.name} lost connection (their place is saved)`);
    sendPlayers();
  });
}

// Measure each phone's delay every 2 seconds.
setInterval(() => {
  for (const s of phones()) {
    const start = performance.now();
    s.timeout(2000).emit('are-you-there', (err) => {
      const p = room.players.get(s.data.playerId);
      if (!p || !p.connected) return;
      p.ping = err ? null : Math.round(performance.now() - start);
      tv?.emit('ping-time', { id: p.id, ping: p.ping });
    });
  }
}, 2000).unref();

setInterval(async () => {
  for (const id of door.ids()) {
    const ping = await door.ping(id), p = room.players.get(id);
    if (p) { p.ping = ping; tv?.emit('ping-time', { id, ping }); }
  }
}, 2000).unref();

// Players who have been gone for 10 minutes lose their saved place.
setInterval(() => {
  const gone = [...room.players.values()].filter((p) => !p.connected && Date.now() - p.awaySince > 600_000);
  for (const p of gone) { door.forget(p.id); room.remove(p.id); }
  if (gone.length) sendPlayers();
}, 30_000).unref();

// ---------- Start ----------
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0)); // this also closes the tunnel
http.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} is already in use. The server may already be running in another Terminal tab.\n`);
    process.exit(1);
  }
  throw err;
});
http.listen(PORT, () => {
  console.log(`
  PARTY GAMES are running!

  1. On this Mac, open:   http://localhost:${PORT}/tv
  2. On phones, scan the QR code on the TV, or open:
     ${joinAddress()}

  Room code: ${room.code}
  To stop: press Control + C
`);
  if (!wifiAddress()) console.log('  WARNING: no Wi-Fi found. Phones cannot join until this Mac is on Wi-Fi.\n');
});
