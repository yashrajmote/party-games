// Finds a face in a photo. Runs entirely on this Mac.
import { FaceLandmarker, FilesetResolver } from 'mediapipe';

let loading;
function load() {
  loading ??= (async () => {
    const files = await FilesetResolver.forVisionTasks('/lib/mediapipe/wasm');
    return FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/models/face_landmarker.task', delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 4, minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4,
    });
  })();
  return loading;
}
export const warmUp = () => load().catch((e) => console.error('Face finder failed to load', e));

const tall = (f) => Math.hypot(f[152].x - f[10].x, f[152].y - f[10].y);

// Looks for the biggest face inside one square of the photo. Answers in photo pixels.
function look(finder, photo, x, y, size) {
  const S = Math.min(1024, Math.round(size));
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(photo, x, y, size, size, 0, 0, S, S);
  const { faceLandmarks } = finder.detect(c);
  const faces = faceLandmarks.map((f) => f.map((p) => ({ x: x + p.x * size, y: y + p.y * size, z: p.z * size })));
  return faces.reduce((a, b) => (a && tall(a) >= tall(b) ? a : b), null);
}

// Returns 3D points in photo pixels (y up, z towards the camera), or null.
export async function findFace(photo) {
  const finder = await load();
  const { width: w, height: h } = photo;
  const long = Math.max(w, h), short = Math.min(w, h);
  let face = look(finder, photo, (w - long) / 2, (h - long) / 2, long);
  // Small faces in wide photos are easy to miss, so search piece by piece too.
  for (const part of [0.75, 0.5, 0.33]) {
    if (face) break;
    const size = short * part;
    for (let y = 0; y < h - size * 0.4; y += size * 0.5) for (let x = 0; x < w - size * 0.4; x += size * 0.5) {
      const found = look(finder, photo, Math.min(x, w - size), Math.min(y, h - size), size);
      if (found && (!face || tall(found) > tall(face))) face = found;
    }
  }
  if (!face) return null;
  // Look again up close, which places every point much more exactly.
  for (let i = 0; i < 2; i++) {
    const size = tall(face) * 1.9;
    const near = look(finder, photo, (face[10].x + face[152].x) / 2 - size / 2, (face[10].y + face[152].y) / 2 - size / 2, size);
    if (near) face = near;
  }
  return face.map((p) => ({ x: p.x, y: -p.y, z: -p.z }));
}
