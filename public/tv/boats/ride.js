// How a boat rocks on the water, and how its rider sits. Used by every game with boats.
import * as THREE from 'three';
import gsap from 'gsap';

const UP = new THREE.Vector3(0, 1, 0), tilt = new THREE.Quaternion(), yawQ = new THREE.Quaternion(), lean = new THREE.Euler();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const freshRide = (yaw) => ({ yaw, pitch: 0, roll: 0, pitchV: 0, rollV: 0, lastV: { x: 0, z: 0 } });

// The boat pitches and rolls on small springs, pushed around by its own speed changes and the waves.
export function rockBoat(s, dt, { boat, group, heightAt, nose = 0 }) {
  const p = boat.body.translation(), v = boat.body.linvel();
  s.yaw += wrap(boat.yaw - s.yaw) * (1 - Math.exp(-dt * 26));
  const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), ax = v.x - s.lastV.x, az = v.z - s.lastV.z;
  s.lastV = { x: v.x, z: v.z };
  s.pitchV += (-s.pitch * 70 - s.pitchV * 6) * dt - (ax * sin + az * cos) * 0.13;
  s.rollV += (-s.roll * 70 - s.rollV * 6) * dt + (ax * cos - az * sin) * 0.13 + boat.turn * dt * 1.6;
  s.pitch = THREE.MathUtils.clamp(s.pitch + s.pitchV * dt, -0.42, 0.42); s.roll = THREE.MathUtils.clamp(s.roll + s.rollV * dt, -0.42, 0.42);
  const slopeX = (heightAt(p.x + 0.6, p.z) - heightAt(p.x - 0.6, p.z)) / 1.2, slopeZ = (heightAt(p.x, p.z + 0.6) - heightAt(p.x, p.z - 0.6)) / 1.2;
  tilt.setFromEuler(lean.set(s.pitch - nose - (slopeZ * cos + slopeX * sin), 0, s.roll + (slopeX * cos - slopeZ * sin)));
  group.quaternion.copy(yawQ.setFromAxisAngle(UP, s.yaw)).multiply(tilt);
}

// Riders look towards you as far as their neck allows.
export function lookAtCamera(c, boat, camera, dt) {
  const p = boat.body.translation(), d = wrap(Math.atan2(camera.position.x - p.x, camera.position.z - p.z) - boat.yaw), k = 1 - Math.exp(-7 * dt);
  c.pose.look += (Math.sin(d) * 1.15 - c.pose.look) * k;
  c.pose.nod += (-0.36 * (0.4 + 0.6 * Math.cos(d)) - c.pose.nod) * k;
}

export function resetPose(c) {
  gsap.killTweensOf(c.pose); gsap.killTweensOf(c.spot);
  Object.assign(c.pose, { crouch: 0, arms: 0, spin: 0, dance: 0, look: 0, nod: 0, lean: 0, roll: 0 });
  Object.assign(c.carry, { x: 0, y: 0, z: 0 });
}
