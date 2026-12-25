// Real 3D physics, using Rapier.
import RAPIER from 'rapier';
import { HITS } from './hits.js';

export { HITS };

export const STEP = 1 / 120;

export async function createPhysics() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  world.timestep = STEP;
  const steppers = new Set();
  let left = 0;

  return {
    RAPIER, world,
    onStep(fn) { steppers.add(fn); return () => steppers.delete(fn); },
    // speed below 1 is slow motion: just as many steps, but smaller ones, so it stays smooth.
    update(dt, speed = 1) {
      left = Math.min(left + dt, 0.06);
      world.timestep = STEP * speed;
      while (left >= STEP - 1e-6) {
        for (const fn of steppers) fn(STEP * speed);
        world.step();
        left -= STEP;
      }
    },
    // A solid that never moves, such as the floor.
    solid(shape, { x = 0, y = 0, z = 0 } = {}, { friction = 0.9, bounce = 0.2 } = {}) {
      return world.createCollider(shape.setTranslation(x, y, z).setFriction(friction)
        .setRestitution(bounce).setCollisionGroups(HITS.ground));
    },
  };
}
