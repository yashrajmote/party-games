// Which physics objects can touch each other.
const GROUND = 0x0001, LIMB = 0x0002, HEAD = 0x0004, BOAT = 0x0008;
const group = (member, hits) => ((member << 16) | hits) >>> 0;
export const HITS = {
  ground: group(GROUND, 0xffff),
  limb: group(LIMB, GROUND),
  head: group(HEAD, GROUND | HEAD),
  boat: group(BOAT, BOAT),
  none: group(BOAT, 0),
};
