// Runs the real server and talks to it like a TV and some phones would.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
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

test('broken messages do not crash the server', async () => {
  const s = connect();
  await next(s, 'connect');
  for (const e of ['join', 'check-room', 'selfie', 'use-friend', 'hair', 'button', 'emote', 'mode', 'ready']) { s.emit(e); s.emit(e, null); s.emit(e, 'x'); s.emit(e, { name: {} }); }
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
});
