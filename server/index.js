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
  return res.json({ tv: Boolean(tv), mode, ...tvHealth, players: room.publicPlayers() });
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
let mode = 'lobby'; // 'lobby' or 'test'
let tvHealth = {}; // frame rate and problems, reported by the TV page

const phones = () => [...io.sockets.sockets.values()].filter((s) => s.data.playerId);
const phoneOf = (id) => phones().find((s) => s.data.playerId === id);

function sendPlayers() {
  const players = room.publicPlayers();
  tv?.emit('players', players);
  for (const s of phones()) {
    const me = players.find((p) => p.id === s.data.playerId);
    if (me) s.emit('you', { ...me, mode, tv: Boolean(tv) });
  }
}

function sendFace(id, expression) {
  const bytes = room.players.get(id)?.faces[expression];
  if (bytes) tv?.emit('face', { id, expression, bytes });
}

function setMode(next) {
  if (!['lobby', 'test'].includes(next)) return;
  mode = next;
  tv?.emit('mode', mode);
  sendPlayers();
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
  socket.emit('room', { code: room.code, address: joinAddress(), mode });
  sendPlayers();
  for (const p of room.players.values()) for (const e of Object.keys(p.faces)) sendFace(p.id, e);

  // The TV draws the 3D head, then the phone shows a picture of it.
  listen(socket, 'preview', ({ id, expression, image, found, hairGuess }) => {
    if (!Buffer.isBuffer(image)) return;
    phoneOf(id)?.emit('preview', { expression, image, found: Boolean(found), hairGuess });
  });
  listen(socket, 'mode', setMode);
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
    const result = room.join(data);
    if (!result.ok) return cb(result);
    const { player } = result;
    const old = phoneOf(player.id);
    socket.data.playerId = player.id;
    if (old && old !== socket) { old.data.playerId = null; old.emit('replaced'); old.disconnect(true); }
    cb({
      ok: true, token: player.token, returning: result.returning,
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
    if (expression === 'normal') me().faces = {}; // a new face replaces the old set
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
        const bytes = await friends.photo(name, e);
        if (bytes) faces[e] = bytes;
      }
      if (!faces.normal || !room.players.has(id)) return cb({ ok: false, error: 'No photo found for that name.' });
      room.players.get(id).faces = faces;
      sendPlayers();
      for (const e of Object.keys(faces)) sendFace(id, e);
      return cb({ ok: true });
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
  listen(socket, 'mode', (next) => { if (me()?.host) setMode(next); });

  listen(socket, 'leave', () => {
    const p = me();
    if (!p) return;
    socket.data.playerId = null;
    room.remove(p.id);
    console.log(`${p.name} left`);
    sendPlayers();
  });

  socket.on('disconnect', () => {
    const p = me();
    if (!p) return;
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

// Players who have been gone for 10 minutes lose their saved place.
setInterval(() => {
  const gone = [...room.players.values()].filter((p) => !p.connected && Date.now() - p.awaySince > 600_000);
  for (const p of gone) room.remove(p.id);
  if (gone.length) sendPlayers();
}, 30_000).unref();

// ---------- Start ----------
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
