// A player's head: the sculpted face, eyes, brows, hair, glasses and reactions.
import * as THREE from 'three';
import { HAIR_COLORS } from '/shared/options.js';
import { buildEyes } from './eyes.js';
import { buildFace } from './faceMesh.js';
import { buildFuzz } from './fuzz.js';
import { buildGlasses } from './glasses.js';
import { buildHair, paintScalp } from './hair.js';
import { Reactions } from './reactions.js';
import { skinMaterial } from './skin.js';

// The game lowers these, because heads are small on the TV: simpler hair, and simple shapes that cast the shadow
// on the floor instead of every single strand.
export const quality = { hair: 1, realShadows: true };

// Invisible, but the sun still sees them.
const blob = new THREE.SphereGeometry(1, 16, 12), unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
unseen.userData.keep = true;
function shadowOf(mesh, front) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox, z = Math.min(max.z, front), m = new THREE.Mesh(blob, unseen);
  m.position.set((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + z) / 2);
  m.scale.set((max.x - min.x) * 0.44, (max.y - min.y) * 0.45, (z - min.z) * 0.42); // a little smaller, so it never darkens the face
  m.castShadow = true;
  return m;
}

// Shown until the player's photo arrives: a plain toy face, made once and shared by everyone.
let plain;
const plainFace = () => (plain ??= Object.assign(buildFace(null, null, { size: 512 }), { shared: true }));

// Throws away a part's memory, unless other heads still use it.
function free(object) {
  object?.removeFromParent();
  object?.traverse((o) => { if (o.isMesh) { if (o.geometry !== blob) o.geometry.dispose(); if (!o.material.userData.keep) o.material.dispose(); } });
}

export class Head {
  constructor(color, effects) {
    this.color = color;
    this.group = new THREE.Group();
    this.faces = {}; // expression -> { group, skin, data }
    this.hairStyle = { style: 'short', color: 'brown' };
    this.standIn = this.makeFace(plainFace());
    this.group.add(this.standIn.group);
    this.reactions = new Reactions(this.group, effects);
  }

  get hairHex() { return HAIR_COLORS.find((c) => c.id === this.hairStyle.color)?.hex ?? '#6f4326'; }
  get data() { return (this.faces.normal ?? this.standIn).data; }

  makeFace(data) {
    const group = new THREE.Group();
    // Stand-in heads share a shape, but each needs its own hairline.
    const geometry = data.shared ? data.geometry.clone() : data.geometry;
    const skin = new THREE.Mesh(geometry, skinMaterial(data));
    skin.castShadow = quality.realShadows; skin.receiveShadow = true;
    group.add(skin);
    if (!quality.realShadows) group.add(shadowOf(skin, 0.4));
    if (data.balls.length) group.add(buildEyes(data.balls, data.eyes));
    const face = { group, skin, data };
    this.dress(face);
    return face;
  }

  // Hairline, brows, lashes and beard follow the chosen hair.
  dress(face) {
    if (face.fuzz) free(face.fuzz);
    face.fuzz = face.data.balls.length ? buildFuzz(face.data, this.hairHex) : null;
    if (face.fuzz) face.group.add(face.fuzz);
    paintScalp(face.skin.geometry, this.hairStyle.style);
    face.skin.material.userData.hair.value.set(this.hairHex);
  }

  drop(face) {
    free(face.group);
    if (!face.data.shared) face.data.freeSkin();
  }

  setFace(expression, data) {
    if (this.faces[expression]) this.drop(this.faces[expression]);
    this.faces[expression] = this.makeFace(data);
    this.group.add(this.faces[expression].group);
    if (expression === 'normal') { this.growHair(); this.wearGlasses(); }
    this.show(this.showing ?? 'normal');
  }

  // Forget old bonus faces when a new selfie replaces them.
  keepFaces(list) {
    for (const [name, face] of Object.entries(this.faces)) {
      if (list.includes(name)) continue;
      this.drop(face);
      delete this.faces[name];
      if (name === 'normal') { this.growHair(); this.wearGlasses(); }
    }
    this.show(this.showing ?? 'normal');
  }

  // Returns true if something changed.
  setHair(look) {
    const before = this.hairStyle;
    if (this.hair && before.style === look.style && before.color === look.color && before.glasses === look.glasses) return false;
    this.hairStyle = look;
    if (!this.hair || before.style !== look.style || before.color !== look.color) {
      this.growHair();
      for (const face of [this.standIn, ...Object.values(this.faces)]) this.dress(face);
    }
    this.wearGlasses();
    return true;
  }

  growHair() {
    free(this.hair);
    this.hair = buildHair(this.hairStyle.style, this.hairHex, this.color, this.data.skull, quality.hair);
    const locks = this.hair.children.find((m) => m.userData.locks);
    if (locks && !quality.realShadows) { locks.castShadow = false; locks.receiveShadow = false; this.hair.add(shadowOf(locks, 0.1)); }
    this.group.add(this.hair);
  }

  // Glasses go on by themselves if the photo has them, unless the player chose otherwise.
  wearGlasses() {
    free(this.glasses);
    this.glasses = null;
    if (!(this.hairStyle.glasses ?? this.data.glasses) || !this.data.balls.length) return;
    this.glasses = buildGlasses(this.data);
    this.group.add(this.glasses);
  }

  show(expression) {
    this.showing = this.faces[expression] ? expression : 'normal';
    for (const [name, f] of Object.entries(this.faces)) f.group.visible = name === this.showing;
    this.standIn.group.visible = !this.faces.normal;
  }

  react(kind, seconds = 2) {
    const ownPhoto = Boolean(this.faces[kind]);
    this.show(kind);
    const data = this.faces[this.showing]?.data ?? this.standIn.data;
    // Cartoon eyes pop right through glasses, so take them off for a moment.
    if (this.glasses) this.glasses.visible = ownPhoto || kind === 'angry';
    this.reactions.play(kind, seconds, { ownPhoto, width: data.width, spots: data.spots, skin: data.skin });
  }

  update(dt) {
    if (!this.reactions.update(dt)) return;
    this.show('normal');
    if (this.glasses) this.glasses.visible = true;
  }

  // Stands still for a picture: no cartoon parts, just the face. Returns a function that puts everything back.
  pose(expression = 'normal') {
    const face = this.faces[expression] ?? this.faces.normal ?? this.standIn, before = this.group.children.map((o) => [o, o.visible]);
    for (const [o] of before) o.visible = o === face.group || o === this.hair || o === this.glasses;
    return () => { for (const [o, visible] of before) o.visible = visible; };
  }

  dispose() {
    this.reactions.stop(true);
    this.group.removeFromParent();
    for (const face of [this.standIn, ...Object.values(this.faces)]) this.drop(face);
    free(this.hair); free(this.glasses);
  }
}
