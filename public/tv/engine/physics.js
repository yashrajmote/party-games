// Real 3D physics, using Rapier.
import RAPIER from 'rapier';

export const STEP = 1 / 120;

// Collision groups. Limbs only touch the ground, heads also touch each other.
const GROUND = 0x0001, LIMB = 0x0002, HEAD = 0x0004;
const group = (member, hits) => ((member << 16) | hits) >>> 0;
export const HITS = {
  ground: group(GROUND, 0xffff),
  limb: group(LIMB, GROUND),
  head: group(HEAD, GROUND | HEAD),
};

export async function createPhysics() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  world.timestep = STEP;
  const steppers = new Set();
  let left = 0;

  return {
    RAPIER, world,
    onStep(fn) { steppers.add(fn); return () => steppers.delete(fn); },
    update(dt) {
      left = Math.min(left + dt, 0.06);
      while (left >= STEP - 1e-6) {
        for (const fn of steppers) fn(STEP);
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
