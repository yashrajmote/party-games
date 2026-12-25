// The secure door: a second, much smaller server that is the only thing the internet tunnel can reach.
// It has the heist phone page, Vesper's voice and movement messages, and nothing else. No photos, no names,
// no room code, and no way to become the TV. Phones need a private ticket, given to them over Wi-Fi.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import { LINES } from '../public/shared/heist/script.js';
import { openTunnel } from './tunnel.js';

const TOO_CHATTY = 90; // messages per second from one phone
const TYPES = ['gloves', 'answered', 'ready', 'level', 'alarm', 'sample', 'quit'];

// on.message(id, data), on.arrive(id) and on.gone(id) hear about the phones.
export function createSecureDoor({ root, port, on, tunnel = openTunnel }) {
  const tickets = new Map(); // ticket -> player id
  let http = null, io = null, way = null, url = null, opening = null;

  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  app.use('/shared/heist', express.static(path.join(root, 'public/shared/heist'), { index: false }));
  // Your friend's recording if there is one, otherwise the Mac's voice.
  app.get('/voice/:name.m4a', (req, res) => {
    const { name } = req.params;
    if (!Object.hasOwn(LINES, name)) return res.sendStatus(404);
    const file = ['recorded', 'temporary'].map((f) => path.join(root, 'voice', f, `${name}.m4a`)).find(existsSync);
    return file ? res.sendFile(file) : res.sendStatus(404);
  });
  app.use('/', express.static(path.join(root, 'public/heist')));

  const phones = () => (io ? [...io.sockets.sockets.values()].filter((s) => s.data.id) : []);
  const phoneOf = (id) => phones().find((s) => s.data.id === id);

  function connect(socket) {
    const { id } = socket.data;
    const old = phones().find((s) => s !== socket && s.data.id === id);
    if (old) { old.data.id = null; old.emit('replaced'); old.disconnect(true); }
    let count = 0, since = Date.now();
    socket.on('move', (data) => {
      if (Date.now() - since > 1000) { since = Date.now(); count = 0; }
      if (++count > TOO_CHATTY || !data || !TYPES.includes(data.type) || !socket.data.id) return;
      const num = (v) => (Number.isFinite(v) ? v : 0);
      const news = { type: data.type };
      if (data.type === 'level') news.level = data.level === 'gentle' ? 'gentle' : 'still';
      if (data.type === 'alarm') news.why = ['jolt', 'tilt', 'moved'].includes(data.why) ? data.why : 'jolt';
      if (data.type === 'sample') Object.assign(news, { movement: num(data.movement), power: num(data.power), tilt: num(data.tilt), level: data.level === 'gentle' ? 'gentle' : 'still', down: [0, 1, 2].map((i) => num(data.down?.[i])), limits: { still: num(data.limits?.still), jolt: num(data.limits?.jolt) } });
      on.message(id, news);
    });
    socket.on('disconnect', () => { if (socket.data.id === id) on.gone(id); });
    on.arrive(id);
  }

  async function start() {
    http = createServer(app);
    io = new Server(http, {
      maxHttpBufferSize: 4000, pingInterval: 4000, pingTimeout: 5000,
      allowRequest: (req, done) => {
        const { origin, host } = req.headers;
        let ok = true;
        if (origin) { try { ok = new URL(origin).host === host; } catch { ok = false; } }
        done(null, ok);
      },
    });
    io.use((socket, next) => {
      const id = tickets.get(String(socket.handshake.auth?.ticket ?? ''));
      if (!id) return next(new Error('no ticket'));
      socket.data.id = id;
      return next();
    });
    io.on('connection', connect);
    // Only this Mac can reach the port. Everyone else has to come through the tunnel.
    await new Promise((done, fail) => { http.once('error', fail); http.listen(port, '127.0.0.1', done); });
    way = await tunnel(port);
    url = way.url;
    return url;
  }

  async function close() {
    const [oldIo, oldWay] = [io, way];
    io = http = way = url = null;
    tickets.clear();
    opening = null;
    oldWay?.close();
    if (oldIo) await new Promise((done) => { oldIo.close(done); setTimeout(done, 500); });
  }

  return {
    get url() { return url; },
    get port() { return port; },
    // Opening twice is fine: the second time just waits for the first.
    open() { opening ??= start().catch(async (err) => { await close(); throw err; }); return opening; },
    close,
    // Every player keeps the same ticket until the door closes.
    ticketFor(id) {
      for (const [ticket, owner] of tickets) if (owner === id) return ticket;
      const ticket = randomBytes(16).toString('hex');
      tickets.set(ticket, id);
      return ticket;
    },
    forget(id) { for (const [ticket, owner] of tickets) if (owner === id) tickets.delete(ticket); phoneOf(id)?.disconnect(true); },
    has: (id) => Boolean(phoneOf(id)),
    ids: () => phones().map((s) => s.data.id),
    // To one phone, or to all of them when id is null.
    send(id, data) { if (id) phoneOf(id)?.emit('cue', data); else io?.emit('cue', data); },
    // Measures one phone's delay in milliseconds, or null.
    ping: (id) => new Promise((done) => {
      const s = phoneOf(id), start = performance.now();
      if (!s) return done(null);
      return s.timeout(2000).emit('are-you-there', (err) => done(err ? null : Math.round(performance.now() - start)));
    }),
  };
}

// For tests and pretend players on this Mac: no internet, just this Mac's own address.
export const noTunnel = async (port) => ({ url: `http://localhost:${port}`, close() {} });
