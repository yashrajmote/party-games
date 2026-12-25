// The secure door must only ever show the heist page, and only let in phones with a ticket.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { io } from 'socket.io-client';
import { createSecureDoor, noTunnel } from '../server/secure.js';
import { openTunnel } from '../server/tunnel.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 3981, url = `http://127.0.0.1:${PORT}`;
const heard = [], open = [];
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const connect = (auth, extra = {}) => new Promise((done) => {
  const s = io(url, { auth, transports: ['websocket'], forceNew: true, reconnection: false, ...extra });
  open.push(s);
  s.once('connect', () => done(s)); s.once('connect_error', () => done(null));
});

describe('the secure door', () => {
  const door = createSecureDoor({ root, port: PORT, tunnel: noTunnel, on: {
    message: (id, data) => heard.push([id, data]), arrive: (id) => heard.push([id, 'arrive']), gone: (id) => heard.push([id, 'gone']),
  } });
  before(() => door.open());
  after(async () => { open.forEach((s) => s.disconnect()); await door.close(); });

  test('shows the heist page and nothing private', async () => {
    assert.equal((await fetch(`${url}/`)).status, 200);
    assert.equal((await fetch(`${url}/shared/heist/motion.js`)).status, 200);
    for (const page of ['/tv', '/tv/', '/tv/main.js', '/controller/', '/controller/main.js', '/room-code', '/status', '/qr.svg', '/friend-photo/Sam?room=TEST', '/studio/friends', '/shared/options.js',
      '/voice/nope.m4a', '/voice/..%2f..%2fpackage.json.m4a', '/..%2f..%2fpackage.json', '/friends/looks.json', '/server/index.js']) {
      assert.equal((await fetch(url + page)).status, 404, page);
    }
  });

  test('needs a ticket, and never lets anyone be the TV', async () => {
    assert.equal(await connect({}), null);
    assert.equal(await connect({ role: 'tv' }), null);
    assert.equal(await connect({ ticket: 'f'.repeat(32) }), null);
    assert.equal(await connect({ ticket: door.ticketFor('p1') }, { extraHeaders: { origin: 'http://evil.example' } }), null);
    const s = await connect({ ticket: door.ticketFor('p1'), role: 'tv' });
    assert.ok(s);
    assert.deepEqual(door.ids(), ['p1']);
    assert.equal(door.ticketFor('p1'), door.ticketFor('p1'), 'reloading the page keeps working');
  });

  test('passes on movement, and cleans up anything odd', async () => {
    const s = await connect({ ticket: door.ticketFor('p2') });
    heard.length = 0;
    s.emit('move', { type: 'level', level: 'gentle', name: 'extra' });
    s.emit('move', { type: 'alarm', why: '<b>' });
    s.emit('move', { type: 'sample', movement: 'x', down: null });
    for (const bad of [null, 5, 'x', {}, { type: 'mode' }, { type: 'room-code' }]) s.emit('move', bad);
    await wait(80);
    assert.deepEqual(heard.slice(0, 2), [['p2', { type: 'level', level: 'gentle' }], ['p2', { type: 'alarm', why: 'jolt' }]]);
    assert.equal(heard.length, 3);
    assert.deepEqual(heard[2][1].down, [0, 0, 0]);
    heard.length = 0;
    for (let i = 0; i < 500; i++) s.emit('move', { type: 'level', level: 'still' });
    await wait(150);
    assert.ok(heard.length < 100, 'a runaway phone is ignored');
  });

  test('cues reach one phone or everyone, and a second tab takes over', async () => {
    const got = [], a = await connect({ ticket: door.ticketFor('a') }), b = await connect({ ticket: door.ticketFor('b') });
    a.on('cue', (d) => got.push(['a', d.n])); b.on('cue', (d) => got.push(['b', d.n]));
    door.send('a', { n: 1 }); door.send(null, { n: 2 });
    await wait(60);
    assert.deepEqual(got.sort(), [['a', 1], ['a', 2], ['b', 2]]);
    let replaced = false;
    a.on('replaced', () => { replaced = true; });
    heard.length = 0;
    await connect({ ticket: door.ticketFor('a') });
    await wait(60);
    assert.equal(replaced, true);
    assert.deepEqual(heard, [['a', 'arrive']], 'swapping tabs does not look like leaving');
    door.forget('b');
    await wait(60);
    assert.deepEqual(heard.at(-1), ['b', 'gone']);
  });

  test('old tickets stop working once the door has closed', async () => {
    const ticket = door.ticketFor('a');
    await door.close();
    await assert.rejects(fetch(`${url}/`));
    await door.open();
    assert.equal(await connect({ ticket }), null);
  });
});

describe('the tunnel', () => {
  test('explains itself when ngrok is missing or gives up', async () => {
    await assert.rejects(openTunnel(1, { command: '/nope/ngrok' }), /not installed/);
    await assert.rejects(openTunnel(1, { command: '/usr/bin/true' }), /stopped/);
    await assert.rejects(openTunnel(1, { command: '/usr/bin/yes', seconds: 0.2 }), /online/);
  });
});
