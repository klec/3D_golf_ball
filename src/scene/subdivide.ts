import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

/**
 * Splits every triangle into four. New points follow a cubic through the edge ends
 * and their normals, so the outline gets rounder instead of keeping flat facets.
 */
export function subdivide(source: BufferGeometry): BufferGeometry {
  const index = source.getIndex();
  if (!index) throw new Error('Indexed geometry expected');
  const oldPosition = source.getAttribute('position');
  const oldNormal = source.getAttribute('normal');
  const positions: number[] = [];
  const normals: number[] = [];
  const push = (p: Vector3, n: Vector3): number =>
    normals.push(n.x, n.y, n.z) && positions.push(p.x, p.y, p.z) / 3 - 1;

  const [pa, pb, na, nb, d, n] = Array.from({ length: 6 }, () => new Vector3()) as [
    Vector3, Vector3, Vector3, Vector3, Vector3, Vector3,
  ];
  for (let i = 0; i < oldPosition.count; i++) {
    push(pa.fromBufferAttribute(oldPosition, i), na.fromBufferAttribute(oldNormal, i).normalize());
  }

  const midpoints = new Map<number, number>();
  const midpoint = (a: number, b: number): number => {
    const key = Math.min(a, b) * oldPosition.count + Math.max(a, b);
    const known = midpoints.get(key);
    if (known !== undefined) return known;
    pa.fromBufferAttribute(oldPosition, a);
    pb.fromBufferAttribute(oldPosition, b);
    na.fromBufferAttribute(oldNormal, a).normalize();
    nb.fromBufferAttribute(oldNormal, b).normalize();
    d.subVectors(pb, pa);
    const bendA = d.dot(na);
    const bendB = d.dot(nb);
    n.addVectors(na, nb).addScaledVector(d, (-2 * (bendA + bendB)) / d.lengthSq()).normalize();
    pa.add(pb).multiplyScalar(0.5).addScaledVector(na, -bendA / 8).addScaledVector(nb, bendB / 8);
    const created = push(pa, n);
    midpoints.set(key, created);
    return created;
  };

  const triangles: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const [ab, bc, ca] = [midpoint(a, b), midpoint(b, c), midpoint(c, a)];
    triangles.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }

  const result = new BufferGeometry();
  result.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  result.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  result.setIndex(new BufferAttribute(new Uint32Array(triangles), 1));
  return result;
}
