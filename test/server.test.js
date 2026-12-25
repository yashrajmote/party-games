// Runs the real server and talks to it like a TV and some phones would.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { io } from 'socket.io-client';

const PORT = 3977, url = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const next = (s, event) => new Promise((done, fail) => {
  const t = setTimeout(() => fail(new Error(`no "${event}" arrived`)), 3000);
  s.once(event, (d) => { clearTimeout(t); done(d); });
});
let server;
const open = [];
function connect(options = {}) {
  const s = io(url, { transports: ['websocket'], forceNew: true, reconnection: false, ...options });
  open.push(s);
  return s;
}
async function phone(name) {
  const s = connect();
  await next(s, 'connect');
  return { s, ...(await s.emitWithAck('join', { code: 'TEST', name })) };
}
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300)]);

describe('the running server', () => {
before(async () => {
  server = spawn('node', ['server/index.js'], { env: { ...process.env, PORT, ROOM_CODE: 'TEST' } });
  await new Promise((done) => { server.stdout.once('data', done); });
});
after(() => { open.forEach((s) => s.disconnect()); server.kill(); });

test('phones need the room code, and selfies need the TV', async () => {
  const s = connect();
  await next(s, 'connect');
  assert.equal((await s.emitWithAck('check-room', { code: 'NOPE' })).ok, false);
  assert.equal((await s.emitWithAck('check-room', { code: 'test' })).ok, true);
  assert.equal((await s.emitWithAck('selfie', { expression: 'normal', bytes: jpeg })).ok, false, 'not joined yet');
  const sam = await phone('NoTv');
  assert.match((await sam.s.emitWithAck('selfie', { expression: 'normal', bytes: jpeg })).error, /TV page/);
  sam.s.emit('leave');
});

test('buttons, faces, reconnecting and host all reach the TV', async () => {
  const tv = connect({ auth: { role: 'tv' } });
  assert.equal((await next(tv, 'room')).code, 'TEST');

  const sam = await phone('Sam');
  const ann = await phone('Ann');
  assert.equal(sam.player.host, true);
  assert.equal(ann.player.host, false);

  let got = next(tv, 'button');
  sam.s.emit('button', { button: 'spin', down: true });
  assert.deepEqual(await got, { id: sam.player.id, button: 'spin', down: true });

  got = next(tv, 'face');
  assert.equal((await sam.s.emitWithAck('selfie', { expression: 'normal', bytes: jpeg })).ok, true);
  assert.equal((await got).id, sam.player.id);
  assert.equal((await sam.s.emitWithAck('selfie', { expression: 'normal', bytes: Buffer.from('not a photo'.repeat(20)) })).ok, false);

  const preview = next(sam.s, 'preview');
  tv.emit('preview', { id: sam.player.id, expression: 'normal', image: jpeg, found: true });
  assert.equal((await preview).found, true);

  // The phone locks while holding Spin: the button must be let go.
  got = next(tv, 'button');
  sam.s.disconnect();
  assert.deepEqual(await got, { id: sam.player.id, button: 'spin', down: false });
  await wait(50);

  const back = connect();
  await next(back, 'connect');
  const again = await back.emitWithAck('join', { token: sam.token });
  assert.equal(again.returning, true);
  assert.equal(again.player.id, sam.player.id);
  assert.deepEqual(again.player.faces, ['normal']);

  // If the TV page reloads, it gets the faces again.
  tv.disconnect();
  await wait(50);
  const tv2 = connect({ auth: { role: 'tv' } });
  assert.equal((await next(tv2, 'face')).id, sam.player.id);
});

test('starting a game needs the host and two ready players, and each phone gets its own news', async () => {
  for (const s of open) { s.emit('leave'); } // clear out players from the other tests
  await wait(80);
  const tv = connect({ auth: { role: 'tv' } });
  await next(tv, 'room');
  const boss = await phone('Boss'), pal = await phone('Pal');
  const start = (p) => p.s.emitWithAck('mode', 'boats');
  assert.equal(boss.player.host, true);
  assert.equal((await start(pal)).ok, false, 'only the host can start');
  assert.match((await start(boss)).error, /2 players/);
  boss.s.emit('ready', true); pal.s.emit('ready', true);
  await wait(50);
  const mode = next(tv, 'mode');
  assert.equal((await start(boss)).ok, true);
  assert.equal(await mode, 'boats');
  await wait(50);
  const news = next(pal.s, 'you');
  let echoes = 0;
  tv.on('players', () => { echoes++; });
  tv.emit('game', { phase: 'play', round: 1, need: 3, playing: [boss.player.id, pal.player.id], alive: [boss.player.id], wins: { [pal.player.id]: 2 } });
  const { game } = await news;
  assert.deepEqual([game.afloat, game.playing, game.wins], [false, true, 2]);
  await wait(50);
  assert.equal(echoes, 0, 'news is never sent back to the TV, which would go round in circles');
  // The other game can be started right after the first one, and tells phones which place they came in.
  assert.equal((await boss.s.emitWithAck('mode', 'race')).ok, true);
  await wait(50);
  const placed = next(pal.s, 'you');
  tv.emit('game', { phase: 'play', round: 2, need: 3, playing: [boss.player.id, pal.player.id], alive: [boss.player.id], wins: {}, places: { [pal.player.id]: 1 } });
  const latest = await placed;
  assert.deepEqual([latest.mode, latest.game.place, latest.game.afloat], ['race', 1, false]);
  // A TV page that reloads goes back to the lobby.
  tv.disconnect();
  await wait(50);
  assert.equal((await next(connect({ auth: { role: 'tv' } }), 'room')).mode, 'lobby');
  boss.s.emit('leave'); pal.s.emit('leave');
  await wait(50);
});

test('broken messages do not crash the server', async () => {
  const s = connect();
  await next(s, 'connect');
  for (const e of ['join', 'check-room', 'selfie', 'use-friend', 'hair', 'button', 'emote', 'mode', 'ready', 'game', 'buzz']) { s.emit(e); s.emit(e, null); s.emit(e, 'x'); s.emit(e, { name: {} }); }
  const kid = await phone('Kid');
  for (const e of ['selfie', 'use-friend', 'hair', 'button', 'emote', 'mode']) { kid.s.emit(e); kid.s.emit(e, null); kid.s.emit(e, 7); }
  await wait(200);
  assert.equal(server.exitCode, null, 'the server is still running');
  assert.equal((await fetch(`${url}/status`)).status, 200);
});

test('other websites cannot connect', async () => {
  const s = connect({ extraHeaders: { origin: 'http://evil.example' } });
  await assert.rejects(new Promise((done, fail) => { s.once('connect', done); s.once('connect_error', fail); }));
});

test('the head studio only answers this Mac', async () => {
  const ask = (path, headers = {}, method = 'GET', body = '') => new Promise((done, fail) => {
    const r = request(`${url}${path}`, { method, headers }, (res) => { res.resume(); done(res.statusCode); });
    r.on('error', fail); r.end(body);
  });
  const json = { 'Content-Type': 'application/json' };
  assert.equal(await ask('/studio/friends'), 200);
  assert.equal(await ask('/studio/friends', { Host: `192.168.1.5:${PORT}` }), 403);
  assert.equal(await ask('/studio/photo/Nobody/normal'), 404);
  assert.equal(await ask('/studio/look/Nobody', json, 'POST', '{"style":"bob"}'), 400);
  assert.equal(await ask('/studio/look/Nobody', { ...json, Origin: 'http://evil.example' }, 'POST', '{"style":"bob"}'), 403);
});
});
