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

// The face mesh as triangles. MediaPipe lists it as edges, three per triangle.
export function faceTriangles() {
  const edges = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
  const tris = [];
  for (let i = 0; i + 2 < edges.length; i += 3) tris.push([edges[i].start, edges[i + 1].start, edges[i + 2].start]);
  return tris;
}

// Returns 3D points in photo pixels (y up, z towards the camera), or null.
export async function findFace(photo) {
  const finder = await load();
  const { faceLandmarks } = finder.detect(photo);
  if (!faceLandmarks.length) return null;
  const { width: w, height: h } = photo;
  const size = (f) => Math.abs(f[152].y - f[10].y) * h * Math.abs(f[454].x - f[234].x) * w;
  const biggest = faceLandmarks.reduce((a, b) => (size(b) > size(a) ? b : a));
  return biggest.map((p) => ({ x: p.x * w, y: -p.y * h, z: -p.z * w }));
}
