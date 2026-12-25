// Pretend players, for testing without friends.
//   npm run bots          adds 5
//   npm run bots -- 15    adds 15
import { io } from 'socket.io-client';
import { EMOTES, HAIR_COLORS, HAIR_STYLES } from '../public/shared/options.js';

const count = Math.min(16, Math.max(1, Number(process.argv[2]) || 5));
const url = process.env.URL || 'http://localhost:3000';
const names = ['Bolt', 'Peach', 'Noodle', 'Ziggy', 'Waffle', 'Pickle', 'Moose', 'Kiwi', 'Taco', 'Biscuit', 'Mango', 'Turbo', 'Pebble', 'Jinx', 'Sprout', 'Dizzy'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

// Bots run on this Mac, so they can read the room code from the join link.
const home = await fetch(`${url}/room-code`).catch(() => null);
if (!home?.ok) { console.error('\nThe server is not running. In another Terminal tab, run: npm start\n'); process.exit(1); }
const code = await home.text();

const sockets = [];
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { for (const s of sockets) s.emit('leave'); setTimeout(() => process.exit(0), 300); });
}

async function bot(i) {
  const s = io(url, { transports: ['websocket'], forceNew: true });
  sockets.push(s);
  s.on('are-you-there', (cb) => setTimeout(cb, 5 + Math.random() * 40));
  await new Promise((done) => { s.once('connect', done); });
  const res = await s.emitWithAck('join', { code, name: names[i] });
  if (!res.ok) { console.log(`${names[i]}: ${res.error}`); s.disconnect(); return; }
  s.emit('hair', { style: HAIR_STYLES[i % HAIR_STYLES.length].id, color: pick(HAIR_COLORS).id });
  s.emit('ready', true);
  console.log(`${names[i]} joined`);
  while (s.connected) {
    await wait(400 + Math.random() * 1600);
    const button = pick(['spin', 'dash', 'dash']);
    if (Math.random() < 0.15) s.emit('emote', pick(EMOTES).id);
    s.emit('button', { button, down: true });
    await wait(200 + Math.random() * 900);
    s.emit('button', { button, down: false });
  }
}
console.log(`Adding ${count} pretend players. Press Control + C to remove them.`);
for (let i = 0; i < count; i++) { bot(i); await wait(350); }
