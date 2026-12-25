import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FriendPhotos, cleanLook, isImage, parsePhotoName } from '../server/faces.js';
import { isThisMac, wifiAddress } from '../server/network.js';
import { Room, cleanName, makeRoomCode } from '../server/room.js';

const join = (room, name, extra = {}) => room.join({ code: room.code, name, ...extra });

test('room codes are 4 easy letters', () => {
  for (let i = 0; i < 200; i++) assert.match(makeRoomCode(), /^[A-HJ-NP-Z]{4}$/);
});

test('names are cleaned and shortened', () => {
  assert.equal(cleanName('  Sam   Lee '), 'Sam Lee');
  assert.equal(cleanName('<b>Sam</b>'), 'bSam/b');
  assert.equal(cleanName('A very very long name').length <= 12, true);
  assert.equal(cleanName(null), '');
});

test('joining needs the right code and a name', () => {
  const room = new Room('ABCD');
  assert.equal(room.join({ code: 'ZZZZ', name: 'Sam' }).ok, false);
  assert.equal(room.join({ code: 'ABCD', name: '  ' }).ok, false);
  assert.equal(room.join({ code: ' abcd ', name: 'Sam' }).ok, true);
});

test('a phone that comes back keeps its player, face and hair', () => {
  const room = new Room('ABCD');
  const { player } = join(room, 'Sam');
  room.setFace(player.id, 'normal', Buffer.from('x'));
  room.setHair(player.id, { style: 'mohawk', color: 'pink' });
  room.disconnect(player.id);
  const back = room.join({ token: player.token });
  assert.equal(back.returning, true);
  assert.equal(back.player.id, player.id);
  assert.deepEqual(back.player.hair, { style: 'mohawk', color: 'pink' });
  assert.ok(back.player.faces.normal);
  assert.equal(room.players.size, 1);
});

test('a bad token does not let you become someone else', () => {
  const room = new Room('ABCD');
  join(room, 'Sam');
  assert.equal(room.join({ token: 'nope', name: 'Eve' }).ok, false);
  assert.equal(room.join({ token: '', code: 'ABCD', name: 'Eve' }).player.id, 'p2');
});

test('the host moves on when the host disconnects', () => {
  const room = new Room('ABCD');
  const a = join(room, 'A').player;
  const b = join(room, 'B').player;
  assert.equal(a.host, true);
  room.disconnect(a.id);
  assert.deepEqual([a.host, b.host], [false, true]);
  room.join({ token: a.token });
  assert.deepEqual([a.host, b.host], [false, true], 'there is still only one host');
});

test('held buttons are released on disconnect, and repeats are ignored', () => {
  const room = new Room('ABCD');
  const { player } = join(room, 'A');
  assert.equal(room.setButton(player.id, 'spin', true), true);
  assert.equal(room.setButton(player.id, 'spin', true), false);
  assert.equal(room.setButton(player.id, 'explode', true), false);
  assert.deepEqual(room.disconnect(player.id), ['spin']);
});

test('16 players fit, the 17th is refused, but an absent one makes space', () => {
  const room = new Room('ABCD');
  for (let i = 0; i < 16; i++) assert.equal(join(room, 'Sam').ok, true);
  const players = [...room.players.values()];
  assert.equal(new Set(players.map((p) => p.name)).size, 16, 'names are unique');
  assert.equal(new Set(players.map((p) => p.color)).size, 16, 'colors are unique');
  assert.equal(join(room, 'Late').ok, false);
  room.disconnect('p3');
  assert.equal(join(room, 'Late').ok, true);
});

test('unknown hair and faces are ignored, and tokens stay secret', () => {
  const room = new Room('ABCD');
  const { player } = join(room, 'A');
  room.setHair(player.id, { style: 'javascript', color: 'bald' });
  assert.deepEqual(player.hair, { style: 'short', color: 'brown' });
  assert.equal(room.setFace(player.id, '__proto__', Buffer.from('x')), false);
  assert.equal(JSON.stringify(room.publicPlayers()).includes(player.token), false);
});

test('photo file names are understood', () => {
  assert.deepEqual(parsePhotoName('Sam.jpg'), { name: 'Sam', expression: 'normal' });
  assert.deepEqual(parsePhotoName('Sam-Shocked.HEIC'), { name: 'Sam', expression: 'shocked' });
  assert.deepEqual(parsePhotoName('Mary Ann-angry.png'), { name: 'Mary Ann', expression: 'angry' });
  assert.deepEqual(parsePhotoName('Jean-Luc.jpeg'), { name: 'Jean-Luc', expression: 'normal' });
  assert.equal(parsePhotoName('.DS_Store'), null);
  assert.equal(parsePhotoName('notes.txt'), null);
});

test('only real images are accepted', () => {
  assert.equal(isImage(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)])), true);
  assert.equal(isImage(Buffer.from('<script>'.repeat(40))), false);
  assert.equal(isImage('text'), false);
});

test('Wi-Fi is preferred over a VPN, and only this Mac counts as local', () => {
  const v4 = (address, internal = false) => [{ address, internal, family: 'IPv4' }];
  assert.equal(wifiAddress({ lo0: v4('127.0.0.1', true), utun3: v4('10.8.0.2'), en0: v4('192.168.1.9') }), '192.168.1.9');
  assert.equal(wifiAddress({ lo0: v4('127.0.0.1', true) }), null);
  assert.equal(isThisMac('::ffff:127.0.0.1'), true);
  assert.equal(isThisMac('192.168.1.20'), false);
});

test('glasses can be switched on and off, and junk is ignored', () => {
  const room = new Room('ABCD');
  const { player } = room.join({ code: 'ABCD', name: 'Sam' });
  assert.equal(player.hair.glasses, undefined); // the TV decides from the photo
  room.setHair(player.id, { glasses: true });
  assert.equal(player.hair.glasses, true);
  room.setHair(player.id, { glasses: 'yes' });
  assert.equal(player.hair.glasses, true);
  room.setHair(player.id, { glasses: false });
  assert.equal(player.hair.glasses, false);
});

test('a saved look keeps only choices we know', () => {
  assert.deepEqual(cleanLook({ style: 'buzz', color: 'black', glasses: true, extra: 1 }), { style: 'buzz', color: 'black', glasses: true });
  assert.deepEqual(cleanLook({ style: 'nope', color: 'pink' }), { color: 'pink' });
  for (const junk of [null, undefined, 7, 'x', {}, { style: {} }]) assert.equal(cleanLook(junk), null);
});

test('looks are saved per friend, and a broken file does no harm', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'looks-'));
  try {
    await writeFile(path.join(folder, 'Sam.jpg'), 'photo');
    const friends = new FriendPhotos(folder);
    assert.equal(await friends.look('Sam'), null);
    assert.equal(await friends.saveLook('sam', { style: 'bob', color: 'pink' }), true);
    assert.deepEqual(await friends.look('SAM'), { style: 'bob', color: 'pink' });
    assert.equal(await friends.saveLook('Stranger', { style: 'bob' }), false);
    assert.equal(await friends.saveLook('Sam', { style: 'nope' }), false);
    assert.deepEqual(Object.keys(JSON.parse(await readFile(path.join(folder, 'looks.json'), 'utf8'))), ['sam']);
    assert.deepEqual([...(await friends.list()).keys()], ['sam']); // looks.json is not a friend
    await writeFile(path.join(folder, 'looks.json'), '{ broken');
    assert.equal(await friends.look('Sam'), null);
  } finally { await rm(folder, { recursive: true }); }
});

test('pretend players never become the host', () => {
  const room = new Room('ABCD');
  const bot = join(room, 'Bolt', { bot: true }).player;
  assert.equal(bot.host, false);
  const sam = join(room, 'Sam').player;
  assert.equal(sam.host, true);
  room.disconnect(sam.id);
  assert.equal(bot.host, false);
});
