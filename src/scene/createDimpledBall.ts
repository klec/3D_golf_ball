import { BufferAttribute, BufferGeometry, IcosahedronGeometry } from 'three';
import type { Dimple } from './dimpleLayout';

/** Edge splits per icosahedron face: 20 * 96^2 = 184,320 triangles. */
const SPLITS = 96;
/** Depth at the center of a dimple, relative to its angular radius. */
export const DIMPLE_DEPTH = 0.095;

/**
 * Builds a unit ball with displaced dimples. The mesh only provides the shape;
 * exact shading normals are computed per pixel in dimpleShader.ts.
 */
export function createDimpledBall(dimples: Dimple[]): BufferGeometry {
  const corners = new IcosahedronGeometry(1, 0).getAttribute('position');
  const perFace = ((SPLITS + 1) * (SPLITS + 2)) / 2;
  const positions = new Float32Array(perFace * 20 * 3);
  const normals = new Float32Array(perFace * 20 * 3);
  const index = new Uint32Array(SPLITS * SPLITS * 20 * 3);
  let vertex = 0;
  let cursor = 0;

  const addVertex = (px: number, py: number, pz: number): void => {
    const length = Math.hypot(px, py, pz);
    const x = px / length;
    const y = py / length;
    const z = pz / length;
    let depth = 0;
    for (const d of dimples) {
      const cos = x * d.x + y * d.y + z * d.z;
      if (cos < 0.99) continue;
      const t = Math.acos(Math.min(1, cos)) / d.radius;
      depth = Math.max(depth, DIMPLE_DEPTH * d.radius * (1 - t * t));
    }
    const r = 1 - depth;
    positions.set([x * r, y * r, z * r], vertex * 3);
    normals.set([x, y, z], vertex * 3);
    vertex++;
  };

  for (let face = 0; face < 20; face++) {
    const [a, b, c] = [face * 3, face * 3 + 1, face * 3 + 2];
    for (let row = 0; row <= SPLITS; row++) {
      const start = vertex;
      for (let column = 0; column <= row; column++) {
        const wa = SPLITS - row;
        const wb = row - column;
        addVertex(
          corners.getX(a) * wa + corners.getX(b) * wb + corners.getX(c) * column,
          corners.getY(a) * wa + corners.getY(b) * wb + corners.getY(c) * column,
          corners.getZ(a) * wa + corners.getZ(b) * wb + corners.getZ(c) * column,
        );
        if (row === SPLITS) continue;
        const here = start + column;
        const below = here + row + 1;
        index.set([here, below, below + 1], cursor);
        cursor += 3;
        if (column < row) {
          index.set([here, below + 1, here + 1], cursor);
          cursor += 3;
        }
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}
