export interface Dimple {
  /** Unit direction to the dimple center. */
  x: number;
  y: number;
  z: number;
  /** Angular radius in radians. */
  radius: number;
}

export const DIMPLE_COUNT = 388;
/** Angular radii and their shares; together they cover most of the ball. */
const SIZES = [
  { radius: 0.105, share: 0.45 },
  { radius: 0.094, share: 0.4 },
  { radius: 0.076, share: 0.15 },
] as const;
const RELAX_STEPS = 260;
/** Leaves a thin land between neighbours. */
const PACKING = 0.975;

const pickRadius = (i: number): number => {
  // Golden-ratio sequence: spreads the sizes evenly and gives the same ball every time.
  let t = (i * 0.7548776662) % 1;
  for (const { radius, share } of SIZES) {
    if (t < share) return radius;
    t -= share;
  }
  return SIZES[0].radius;
};

const angle = (a: Dimple, b: Dimple): number => {
  const chord = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  return 2 * Math.asin(Math.min(1, chord / 2));
};

/** Starts from a Fibonacci sphere and pushes overlapping dimples apart. */
export function createDimpleLayout(): Dimple[] {
  const dimples: Dimple[] = Array.from({ length: DIMPLE_COUNT }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / DIMPLE_COUNT;
    const ring = Math.sqrt(1 - y * y);
    const theta = i * Math.PI * (3 - Math.sqrt(5));
    return { x: ring * Math.cos(theta), y, z: ring * Math.sin(theta), radius: pickRadius(i) };
  });

  for (let step = 0; step < RELAX_STEPS; step++) {
    for (let i = 0; i < dimples.length; i++) {
      const a = dimples[i]!;
      for (let j = i + 1; j < dimples.length; j++) {
        const b = dimples[j]!;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dz = a.z - b.z;
        // Slightly larger than touching, so that free space is shared evenly.
        const reach = (a.radius + b.radius) * 1.06;
        const squared = dx * dx + dy * dy + dz * dz;
        if (squared >= reach * reach) continue;
        const distance = Math.sqrt(squared);
        const push = (0.25 * (reach - distance)) / distance;
        a.x += dx * push; a.y += dy * push; a.z += dz * push;
        b.x -= dx * push; b.y -= dy * push; b.z -= dz * push;
      }
    }
    for (const d of dimples) {
      const length = Math.hypot(d.x, d.y, d.z);
      d.x /= length; d.y /= length; d.z /= length;
    }
  }

  // Resolve what is left: shrink overlapping pairs, then grow into free space.
  for (const grow of [1, 1.08]) {
    for (const a of dimples) {
      let free = Infinity;
      for (const b of dimples) {
        if (a === b) continue;
        const gap = angle(a, b);
        // While shrinking, split the gap in proportion to the sizes.
        free = Math.min(free, grow === 1 ? (gap * a.radius) / (a.radius + b.radius) : gap - b.radius);
      }
      a.radius = Math.min(a.radius * grow, free);
    }
  }
  for (const d of dimples) d.radius *= PACKING;
  return dimples;
}
