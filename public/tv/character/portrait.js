// Takes a picture of a player's 3D head, to show on their phone.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

let kit;
function studio() {
  if (kit) return kit;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(560, 560, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  const sun = new THREE.DirectionalLight('#fff3df', 2.3);
  sun.position.set(-3, 4, 6);
  scene.add(sun, new THREE.HemisphereLight('#dff3ff', '#ffc9a3', 1));
  const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 20);
  camera.position.set(0, 0.2, 4.7);
  camera.lookAt(0, 0.14, 0);
  kit = { renderer, scene, camera };
  return kit;
}

export async function takePortrait(head) {
  const { renderer, scene, camera } = studio();
  const copy = head.group.clone(true); // shares shapes and materials
  copy.position.set(0, 0, 0);
  copy.scale.setScalar(1);
  copy.rotation.set(0.04, 0.3, 0);
  scene.add(copy);
  renderer.render(scene, camera);
  copy.removeFromParent();
  const blob = await new Promise((done) => { renderer.domElement.toBlob(done, 'image/png'); });
  return blob.arrayBuffer();
}
