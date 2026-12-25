// Checks the secure page that Laser Heist uses, start to finish, in under a minute:
//   npm run check-tunnel             opens the real ngrok tunnel, tests it, then closes it
//   npm run check-tunnel -- local    the same checks without ngrok
// It uses its own server and two pretend players, so nothing of yours is touched.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';
import { playHeist } from './heist-bot.js';

const local = process.argv.includes('local'), root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), base = 'http://localhost:3200';
const server = spawn('node', ['server/index.js'], { cwd: root, env: { ...process.env, PORT: '3200', HEIST_TUNNEL: local ? 'off' : 'on' }, stdio: ['ignore', 'pipe', 'pipe'] });
server.stdout.resume(); server.stderr.resume();
const say = (...a) => console.log(...a);
let ok = true; const check = (name, good, note = '') => { ok &&= good; say(good ? 'ok  ' : 'FAIL', name, note); };
setTimeout(() => { say('FAIL It took too long.'); server.kill('SIGTERM'); process.exit(1); }, 80_000).unref();
try {
  await wait(1.5);
  const code = await (await fetch(base + '/room-code')).text();
  const tv = io(base, { auth: { role: 'tv' }, transports: ['websocket'] }), heard = [];
  tv.on('heist', (n) => heard.push(n));
  await new Promise((r) => tv.once('room', r));
  const links = [];
  const phones = await Promise.all(['Ann', 'Bob'].map(async (name, i) => {
    const s = io(base, { transports: ['websocket'], forceNew: true });
    s.on('you', (me) => { if (me.door) links[i] ??= me.door; });
    await new Promise((r) => s.once('connect', r));
    await s.emitWithAck('join', { code, name }); s.emit('ready', true); return s;
  }));
  await wait(0.5);
  const t0 = Date.now(), res = await tv.emitWithAck('mode', 'check');
  check(local ? 'secure page opens' : 'tunnel opens', res.ok, res.ok ? `${((Date.now() - t0) / 1000).toFixed(1)} s` : res.error);
  if (!res.ok) throw new Error('the rest needs the tunnel, so it was skipped');
  await wait(0.5);
  const url = links[0].split('/#')[0];
  check('the address has no room code or name in it', (local || url.startsWith('https://')) && !links[0].includes(code) && !/Ann|Bob/.test(links[0]));
  const get = async (p) => { const r = await fetch(url + p, { headers: { 'ngrok-skip-browser-warning': '1' } }); return [r.status, await r.text()]; };
  const [st, page] = await get('/');
  check('opens the heist page', st === 200 && /heist|Vesper/i.test(page));
  check('Vesper\'s voice loads', (await get('/voice/freeze.m4a'))[0] === 200);
  for (const p of ['/tv', '/controller', '/room-code', '/status', '/qr.svg', '/studio/friends', '/friend-photo/Ann', '/shared/options.js', '/server/index.js', '/voice/..%2f..%2fpackage.m4a', '/package.json', '/shared/heist/..%2f..%2f..%2fpackage.json']) { const [s] = await get(p); check(`refuses ${p}`, s === 404 || s === 403 || s === 400, String(s)); }
  const tryIn = (auth) => new Promise((r) => { const s = io(url, { auth, transports: ['websocket'], forceNew: true, reconnection: false }); s.on('connect', () => { r('in'); s.disconnect(); }); s.on('connect_error', (e) => r(e.message)); setTimeout(() => r('silent'), 6000); });
  check('refuses someone pretending to be the TV', (await tryIn({ role: 'tv' })) !== 'in');
  check('refuses a made-up ticket', (await tryIn({ ticket: 'nope' })) !== 'in');
  phones.forEach((s) => s.disconnect());
  const back = links.map((l, i) => playHeist(l, { seed: i + 1 }));
  await wait(2); tv.emit('cue', { state: { scene: 'check', phase: 'play', light: 'green' } });
  await wait(12);
  const seen = {}; for (const n of heard) seen[n.type] = (seen[n.type] ?? 0) + 1;
  check('movement reaches the TV', seen.arrive === 2 && seen.ready === 2 && seen.sample > 20, JSON.stringify(seen));
  const st2 = await (await fetch(base + '/status')).json();
  check('phones keep their place, and there is still a host', st2.players.every((p) => p.connected) && st2.players.some((p) => p.host), `ping ${st2.players.map((p) => p.ping).join(', ')} ms`);
  await tv.emitWithAck('mode', 'lobby');
  await Promise.race([Promise.all(back), wait(4)]);
  await wait(2.5);
  const after = await fetch(url + '/', { headers: { 'ngrok-skip-browser-warning': '1' } }).then((r) => r.status, () => 'no answer');
  check('it is closed afterward', after === 404 || after === 'no answer' || after === 502, String(after));
} catch (err) { ok = false; say('Stopped:', err.message.replace(/https:\/\/\S+/g, '<address>')); }
server.kill('SIGTERM'); await wait(0.5);
say(ok ? '\nEverything works.' : '\nSomething needs fixing. The lines marked FAIL say what.');
process.exit(ok ? 0 : 1);
