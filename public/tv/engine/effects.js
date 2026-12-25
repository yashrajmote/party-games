// Particle effects: puffs, confetti, stars, tears, steam and splashes.
import * as THREE from 'three';
import {
  ApplyForce, AxisAngleGenerator, BatchedRenderer, Bezier, ColorOverLife, ConeEmitter, ConstantValue, Gradient,
  IntervalValue, ParticleSystem, PiecewiseBezier, RandomColor, RandomQuatGenerator, RenderMode, Rotation3DOverLife,
  RotationOverLife, SizeOverLife, SphereEmitter,
} from 'three.quarks';

function draw(size, fn) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  fn(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const puffTexture = () => draw(128, (g, s) => {
  g.fillStyle = '#fff';
  g.beginPath(); g.arc(s / 2, s / 2, s * 0.46, 0, 7); g.fill();
  g.fillStyle = 'rgba(150,185,220,.35)';
  g.beginPath(); g.arc(s * 0.5, s / 2, s * 0.46, 0, 7); g.arc(s * 0.42, s * 0.42, s * 0.42, 0, 7, true); g.fill('evenodd');
});
const starTexture = () => draw(128, (g, s) => {
  g.translate(s / 2, s / 2); g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? s * 0.2 : s * 0.42, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath(); g.lineJoin = 'round'; g.lineWidth = s * 0.09;
  g.strokeStyle = g.fillStyle = '#fff'; g.stroke(); g.fill();
});
const dropTexture = () => draw(64, (g, s) => {
  g.fillStyle = '#fff'; g.beginPath(); g.arc(s / 2, s / 2, s * 0.42, 0, 7); g.fill();
});

const v4 = (hex, a = 1) => { const c = new THREE.Color(hex); return new THREE.Vector4(c.r, c.g, c.b, a); };
const fixed = (n) => new ConstantValue(n);
const range = (a, b) => new IntervalValue(a, b);
const curve = (a, b, c, d) => new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
const down = new THREE.Vector3(0, -1, 0);
const spinStart = () => new RandomQuatGenerator();
const tumble = () => new Rotation3DOverLife(new AxisAngleGenerator(new THREE.Vector3(1, 0.6, 0.3).normalize(), range(-9, 9)));

export function createEffects(scene) {
  const batch = new BatchedRenderer();
  scene.add(batch);
  const sprite = (map) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false });
  const mats = { puff: sprite(puffTexture()), star: sprite(starTexture()), drop: sprite(dropTexture()) };
  const paper = new THREE.MeshBasicMaterial({ color: '#fff', side: THREE.DoubleSide });
  const paperShape = new THREE.PlaneGeometry(0.13, 0.2);
  const fade = () => new ColorOverLife(new Gradient(
    [[new THREE.Vector3(1, 1, 1), 0], [new THREE.Vector3(1, 1, 1), 1]], [[1, 0], [1, 0.65], [0, 1]],
  ));

  const recipes = {
    puff: ({ count = 14, size = 0.55, color = '#ffffff' }) => ({
      startLife: range(0.4, 0.8), startSpeed: range(1.6, 3.8), startSize: range(size * 0.5, size),
      startColor: new RandomColor(v4(color), v4('#eaf6ff')), startRotation: range(0, 6.28), count,
      shape: new SphereEmitter({ radius: 0.25, thickness: 1, arc: 6.283 }), material: mats.puff,
      behaviors: [new SizeOverLife(curve(0.5, 1, 1, 0)), new ApplyForce(new THREE.Vector3(0, 1, 0), fixed(1.2))],
    }),
    splash: ({ count = 34, size = 0.3 }) => ({
      startLife: range(0.6, 1.1), startSpeed: range(4, 9), startSize: range(size * 0.4, size),
      startColor: new RandomColor(v4('#ffffff'), v4('#7fe6ff')), count,
      shape: new ConeEmitter({ radius: 0.3, arc: 6.283, thickness: 1, angle: 0.5 }), up: true, material: mats.drop,
      behaviors: [new SizeOverLife(curve(1, 1, 0.7, 0)), new ApplyForce(down, fixed(16))],
    }),
    stars: ({ count = 9, size = 0.34, color = '#ffd21f' }) => ({
      startLife: range(0.5, 0.9), startSpeed: range(3, 6), startSize: range(size * 0.6, size),
      startColor: new RandomColor(v4(color), v4('#fff2a8')), startRotation: range(0, 6.28), count,
      shape: new SphereEmitter({ radius: 0.2, thickness: 1, arc: 6.283 }), material: mats.star,
      behaviors: [new SizeOverLife(curve(0.6, 1.2, 0.9, 0)), new RotationOverLife(range(-6, 6)), new ApplyForce(down, fixed(5))],
    }),
    tear: ({ count = 2 }) => ({
      startLife: range(0.5, 0.75), startSpeed: range(2.0, 3.0), startSize: range(0.1, 0.19),
      startColor: new RandomColor(v4('#6fd3ff'), v4('#c9f1ff')), count,
      shape: new ConeEmitter({ radius: 0.02, arc: 6.283, thickness: 1, angle: 0.25 }), aim: true, material: mats.drop,
      behaviors: [new ApplyForce(down, fixed(12))],
    }),
    steam: ({ count = 3 }) => ({
      startLife: range(0.35, 0.6), startSpeed: range(2.4, 3.8), startSize: range(0.14, 0.26),
      startColor: new RandomColor(v4('#ffffff'), v4('#f3dede')), startRotation: range(0, 6.28), count,
      shape: new ConeEmitter({ radius: 0.03, arc: 6.283, thickness: 1, angle: 0.16 }), aim: true, material: mats.puff,
      behaviors: [new SizeOverLife(curve(0.4, 1, 1.4, 1.5)), fade()],
    }),
    confetti: ({ count = 90, power = 1 }) => ({
      startLife: range(2.2, 3.6), startSpeed: range(6 * power, 14 * power), startSize: range(0.8, 1.4), mesh: true,
      colors: true, count,
      shape: new ConeEmitter({ radius: 0.3, arc: 6.283, thickness: 1, angle: 0.55 }), up: true, material: paper,
      behaviors: [new ApplyForce(down, fixed(7)), new SizeOverLife(curve(1, 1, 1, 0))],
    }),
  };

  const from = new THREE.Vector3(0, 0, 1);
  const upward = new THREE.Vector3(0, 1, 0);

  // burst('stars', position, { count, direction })
  function burst(kind, position, options = {}) {
    const { count, material, up, aim, mesh, colors, ...rest } = recipes[kind](options);
    const palettes = colors ? ['#ff4d5e', '#ffc21f', '#2f9bff', '#2fc56d', '#a45cff'] : [null];
    for (const color of palettes) {
      const system = new ParticleSystem({
        duration: 0.5, looping: false, autoDestroy: true, worldSpace: true, emissionOverTime: fixed(0),
        emissionBursts: [{ time: 0, count: fixed(Math.ceil(count / palettes.length)), cycle: 1, interval: 0.01, probability: 1 }],
        renderMode: mesh ? RenderMode.Mesh : RenderMode.BillBoard, material, ...rest,
        ...(color ? { startColor: new RandomColor(v4(color), v4(color)) } : {}),
        ...(mesh ? { instancingGeometry: paperShape, startRotation: spinStart() } : {}),
      });
      if (mesh) system.addBehavior(tumble());
      system.emitter.position.copy(position);
      if (up) system.emitter.quaternion.setFromUnitVectors(from, upward);
      if (aim && options.direction) system.emitter.quaternion.setFromUnitVectors(from, options.direction);
      system.emitter.updateMatrixWorld(true);
      scene.add(system.emitter);
      batch.addSystem(system);
    }
  }
  return { burst, update(dt) { batch.update(dt); }, batch };
}
