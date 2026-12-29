import { Mesh, Vector3, type BufferGeometry } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { subdivide } from './subdivide';

/** Loads the first mesh and normalizes it to a unit ball centered at the origin. */
export async function loadBallGeometry(url: string): Promise<BufferGeometry> {
  const { scene } = await new GLTFLoader().loadAsync(url);
  scene.updateMatrixWorld(true);
  let mesh: Mesh | undefined;
  scene.traverse((node) => {
    if (!mesh && node instanceof Mesh) mesh = node;
  });
  if (!mesh) throw new Error(`No mesh in ${url}`);

  const raw = (mesh.geometry as BufferGeometry).clone().applyMatrix4(mesh.matrixWorld);
  // Printing does not use the model's UVs.
  for (const name of Object.keys(raw.attributes)) {
    if (name !== 'position' && name !== 'normal') raw.deleteAttribute(name);
  }
  // Without UVs the seam duplicates can be welded, then the coarse mesh is refined once.
  const geometry = subdivide(mergeVertices(raw));
  geometry.computeBoundingBox();
  const center = geometry.boundingBox!.getCenter(new Vector3());
  geometry.translate(-center.x, -center.y, -center.z);

  const position = geometry.getAttribute('position');
  const point = new Vector3();
  let radius = 0;
  for (let i = 0; i < position.count; i++) {
    radius = Math.max(radius, point.fromBufferAttribute(position, i).length());
  }
  geometry.scale(1 / radius, 1 / radius, 1 / radius);
  geometry.computeBoundingSphere();
  return geometry;
}
