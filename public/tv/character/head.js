// A player's big toy head: skull, ears, photo face, hair and reactions.
import * as THREE from 'three';
import { HAIR_COLORS } from '/shared/options.js';
import { mergeByMaterial, vinyl } from '../engine/stage.js';
import { DEFAULT_SPOTS, skullFront, skullGeometry } from './faceMesh.js';
import { buildHair } from './hair.js';
import { Reactions } from './reactions.js';

const SURFACE = { roughness: 0.46, clearcoat: 0.32, clearcoatRoughness: 0.35 };

export class Head {
  constructor(color, effects) {
    this.color = color;
    this.group = new THREE.Group();
    this.faces = {}; // expression -> { mesh, data }
    this.skin = vinyl('#ffd08a', SURFACE);
    this.width = 0.6;
    this.hairKey = '';
    this.buildSkull();
    this.addCartoonFace();
    this.reactions = new Reactions(this.group, effects);
  }

  buildSkull() {
    this.skull?.removeFromParent();
    const g = this.skull = new THREE.Group();
    g.add(new THREE.Mesh(skullGeometry(this.width), this.skin));
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), this.skin);
      ear.position.set(s * this.width * 0.99, -0.06, -0.02);
      ear.scale.set(0.07, 0.14, 0.1);
      ear.rotation.set(0, s * -0.35, s * -0.12);
      g.add(ear);
    }
    mergeByMaterial(g);
    this.group.add(g);
  }

  // Shown until the player's photo arrives.
  addCartoonFace() {
    const g = this.cartoon = new THREE.Group();
    const ink = vinyl('#1f1d2b');
    for (const x of [-0.19, 0.19]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), ink);
      eye.position.set(x, 0.05, skullFront(x, 0.05, 0.6) - 0.02);
      eye.scale.set(0.06, 0.1, 0.05);
      g.add(eye);
    }
    const smile = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.03, 10, 24, Math.PI), ink);
    smile.rotation.z = Math.PI;
    smile.position.set(0, -0.22, skullFront(0, -0.28, 0.6) + 0.005);
    g.add(smile);
    mergeByMaterial(g, { shadows: false });
    this.group.add(g);
  }

  setFace(expression, data) {
    const old = this.faces[expression];
    if (old) { old.mesh.removeFromParent(); old.mesh.geometry.dispose(); old.mesh.material.map.dispose(); old.mesh.material.dispose(); }
    const material = new THREE.MeshPhysicalMaterial({ map: data.texture, ...SURFACE });
    const mesh = new THREE.Mesh(data.geometry, material);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.faces[expression] = { mesh, data };
    if (expression === 'normal') {
      this.skin.color.set(data.skin);
      if (Math.abs(data.width - this.width) > 0.001) {
        this.width = data.width;
        this.buildSkull();
        this.hairKey = '';
        if (this.hair) this.setHair(this.hairStyle);
      }
      this.cartoon.visible = false;
    }
    this.show(this.showing ?? 'normal');
  }

  // Forget old bonus faces when a new selfie replaces them.
  keepFaces(list) {
    for (const [name, face] of Object.entries(this.faces)) {
      if (list.includes(name)) continue;
      face.mesh.removeFromParent(); face.mesh.geometry.dispose(); face.mesh.material.map.dispose(); face.mesh.material.dispose();
      delete this.faces[name];
    }
    this.show(this.showing ?? 'normal');
  }

  setHair(style) {
    this.hairStyle = style;
    const key = `${style.style}|${style.color}`;
    if (key === this.hairKey) return false;
    this.hairKey = key;
    this.hair?.removeFromParent();
    const hex = HAIR_COLORS.find((c) => c.id === style.color)?.hex ?? '#6f4326';
    this.hair = buildHair(style.style, hex, this.color, this.width);
    this.group.add(this.hair);
    return true;
  }

  show(expression) {
    this.showing = this.faces[expression] ? expression : 'normal';
    for (const [name, f] of Object.entries(this.faces)) f.mesh.visible = name === this.showing;
  }

  react(kind, seconds = 2) {
    const ownPhoto = Boolean(this.faces[kind]);
    this.show(kind);
    const face = this.faces[this.showing];
    this.cartoon.visible = false;
    this.reactions.play(kind, seconds, {
      ownPhoto, width: this.width, spots: face?.data.spots ?? DEFAULT_SPOTS(this.width), skin: this.skin.color.getStyle(),
    });
  }

  update(dt) {
    if (!this.reactions.update(dt)) return;
    this.show('normal');
    this.cartoon.visible = !this.faces.normal;
  }

  dispose() {
    this.reactions.stop(true);
    this.group.removeFromParent();
    this.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); } });
  }
}
