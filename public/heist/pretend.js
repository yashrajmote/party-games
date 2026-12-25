// Only used at http://localhost, where there is no motion sensor. It feeds the page made-up movement.
// In the console: pretend.doing = 'creep' or 'still', pretend.phone.jolt(), pretend.phone.lean = 30
import { PretendPhone, RATE } from './shared/heist/pretend.js';

export function start(onMotion) {
  const phone = new PretendPhone({ seed: Math.floor(Math.random() * 1e6) });
  const pretend = window.pretend = { phone, doing: 'still', auto: true };
  phone.time = performance.now() / 1000;
  setInterval(() => {
    const now = performance.now() / 1000;
    // Catches up after a pause, because browsers slow down pages in the background.
    for (let i = 0; i < 40 && phone.time + RATE <= now; i++) {
      if (pretend.auto && window.heist?.step === 'fit') pretend.doing = document.querySelector('#fit-title').textContent === 'Now creep' ? 'creep' : 'still';
      onMotion(...phone.read(pretend.doing));
    }
    if (now - phone.time > 1) phone.time = now;
  }, 16);
  addEventListener('keydown', (e) => {
    pretend.auto = false;
    if (e.key === '1') pretend.doing = 'still';
    if (e.key === '2') pretend.doing = 'creep';
    if (e.key === '3') phone.jolt(14);
    if (e.key === '4') phone.lean = phone.lean ? 0 : 35;
  });
}
