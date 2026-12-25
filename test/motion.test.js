// Can we tell creeping, freezing, jolting and tilting apart, on every kind of phone?
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Calibration, Judge, Motion, personalLimits } from '../public/shared/heist/motion.js';
import { SETTINGS } from '../public/shared/heist/settings.js';
import { PretendPhone, RATE } from '../public/shared/heist/pretend.js';

const base = { still: SETTINGS.still, jolt: SETTINGS.jolt, tilt: SETTINGS.tilt };
const run = (motion, phone, doing, seconds, each = () => {}) => {
  let last;
  for (let i = 0; i < seconds / RATE; i++) { last = motion.push(...phone.read(doing)); each(last, phone.time); }
  return last;
};
function calibrated(phone) {
  const motion = new Motion(base), cal = new Calibration(motion, base);
  let done = null;
  for (let i = 0; i < 20 / RATE && !done?.ok; i++) done = cal.push(RATE, motion.push(...phone.read(cal.step === 'still' ? 'still' : 'creep')));
  assert.ok(done?.ok, 'calibration finished');
  motion.limits = done.limits;
  return motion;
}
const PHONES = { iPhone: { iphone: true }, Android: { iphone: false }, 'Android without a movement sensor': { iphone: false, basic: true } };

for (const [name, kind] of Object.entries(PHONES)) describe(name, () => {
  test('standing is still, creeping is gentle, and neither is an alarm', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const phone = new PretendPhone({ ...kind, seed: seed * 91 }), motion = calibrated(phone), judge = new Judge(motion, SETTINGS);
      judge.watch(true);
      run(motion, phone, 'still', 1.5);
      run(motion, phone, 'still', 4, (r, t) => { assert.equal(r.level, 'still'); assert.equal(judge.check(t, r), null); });
      run(motion, phone, 'creep', 1, (r, t) => assert.equal(judge.check(t, r), null));
      run(motion, phone, 'creep', 8, (r, t) => { assert.equal(r.level, 'gentle'); assert.equal(judge.check(t, r), null); });
    }
  });

  test('a jolt and a steep tilt set off the alarm, once', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const phone = new PretendPhone({ ...kind, seed: seed * 77 }), motion = calibrated(phone), judge = new Judge(motion, SETTINGS);
      const alarms = [], listen = (r, t) => { const why = judge.check(t, r); if (why) alarms.push(why); };
      judge.watch(true);
      run(motion, phone, 'creep', 2, listen);
      phone.jolt(12);
      run(motion, phone, 'creep', 1, listen);
      assert.deepEqual(alarms, ['jolt']);
      judge.watch(true);
      run(motion, phone, 'still', 1, listen);
      for (let i = 0; i < 60; i++) { phone.lean = i * 0.65; run(motion, phone, 'still', RATE, listen); }
      run(motion, phone, 'still', 1.5, listen);
      assert.deepEqual(alarms, ['jolt', 'tilt']);
    }
  });

  test('on red you have 0.7 seconds, then any movement counts', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const go = (stopAfter) => {
        const phone = new PretendPhone({ ...kind, seed: seed * 13 }), motion = calibrated(phone), judge = new Judge(motion, SETTINGS);
        let why = null, at = 0;
        judge.watch(true);
        run(motion, phone, 'creep', 2);
        const red = phone.time;
        judge.light('red', red);
        const listen = (r, t) => { const w = judge.check(t, r); if (w) { why = w; at = t - red; } };
        run(motion, phone, 'creep', stopAfter, listen);
        run(motion, phone, 'still', 3, listen);
        return { why, at };
      };
      assert.equal(go(0.6).why, null, 'stopped in time');
      const late = go(3);
      assert.equal(late.why, 'moved');
      assert.ok(late.at > 0.7 && late.at < 1.4, `caught after ${late.at}`);
    }
  });
});

describe('details', () => {
  test('one odd reading is not a jolt', () => {
    const motion = new Motion(base), g = { x: 0, y: 0, z: 9.81 };
    for (let i = 0; i < 60; i++) motion.push(i * RATE, { x: 0, y: 0, z: 0 }, g);
    assert.equal(motion.push(1, { x: 0, y: 0, z: 30 }, { x: 0, y: 0, z: 39.81 }).jolt, false);
    assert.equal(motion.push(1 + RATE, { x: 0, y: 0, z: 0 }, g).jolt, false);
  });

  test('stomping while calibrating does not buy easy limits', () => {
    const limits = personalLimits(base, { rest: 3, walk: 9, peak: 40 });
    assert.ok(limits.still <= base.still * 1.5 && limits.jolt <= base.jolt * 1.5);
    const calm = personalLimits(base, { rest: 0.01, walk: 0.3, peak: 0.4 });
    assert.ok(calm.still >= base.still * 0.7 && calm.jolt >= base.jolt * 0.75);
  });

  test('calibration waits for a flat phone, and asks again if nobody creeps', () => {
    const phone = new PretendPhone({ seed: 5 }), motion = new Motion(base), cal = new Calibration(motion, base);
    phone.lean = 60;
    for (let i = 0; i < 300; i++) cal.push(RATE, motion.push(...phone.read()));
    assert.equal(cal.step, 'still'); assert.equal(cal.hint, 'flat');
    phone.lean = 0;
    let again = 0;
    for (let i = 0; i < 9 / RATE; i++) if (cal.push(RATE, motion.push(...phone.read()))?.ok === false) again++;
    assert.equal(cal.step, 'creep'); assert.equal(again, 1); assert.equal(cal.hint, 'more');
  });

  test('a phone that starts out tilted can level itself before it counts', () => {
    const phone = new PretendPhone({ seed: 9 }), motion = calibrated(phone), judge = new Judge(motion, SETTINGS);
    phone.lean = 50;
    run(motion, phone, 'still', 1);
    judge.watch(true);
    run(motion, phone, 'still', 2, (r, t) => assert.equal(judge.check(t, r), null));
    phone.lean = 0; run(motion, phone, 'still', 1, (r, t) => judge.check(t, r));
    phone.lean = 50;
    let why = null;
    run(motion, phone, 'still', 1, (r, t) => { why ??= judge.check(t, r); });
    assert.equal(why, 'tilt');
  });
});
