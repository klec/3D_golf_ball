import { loadImage } from '../print/logo';

/** Where the ball sits in a square Scene7 render, as fractions of its side. */
const BALL = { x: 0.499, y: 0.472, radius: 0.4425 };
/** Camera distance of the 3D view in ball radii; undoes the same perspective. */
const CAMERA_DISTANCE = 8.1;
/** Side of the result in radians and in pixels. */
export const STAMP_ANGLE = 1.5;
const SIZE = 1024;
const MAX_ANGLE = 0.8;
const BLOCK = 16;
/** Must exceed half of the widest solid mark, or its middle would count as cover. */
const BACKGROUND_REACH = 5;
/** Color distance to the cover: below the first value it is shading, above the second it is ink. */
const INK_FROM = 70;
const INK_FULL = 180;

/** Flattens the visible side of the ball, so that distance equals arc length. */
function unwrap(image: HTMLImageElement): ImageData {
  const canvas = document.createElement('canvas');
  const { naturalWidth: side, naturalHeight: height } = image;
  canvas.width = side;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  const source = ctx.getImageData(0, 0, side, height).data;
  const result = new ImageData(SIZE, SIZE);
  const limb = Math.sqrt(CAMERA_DISTANCE ** 2 - 1);
  for (let row = 0, out = 0; row < SIZE; row++) {
    for (let column = 0; column < SIZE; column++, out += 4) {
      const x = ((column + 0.5) / SIZE - 0.5) * STAMP_ANGLE;
      const y = ((row + 0.5) / SIZE - 0.5) * STAMP_ANGLE;
      const angle = Math.hypot(x, y);
      if (angle > MAX_ANGLE) continue;
      const scale = angle > 1e-6 ? (Math.sin(angle) * limb) / (CAMERA_DISTANCE - Math.cos(angle)) / angle : 1;
      const sx = (BALL.x + x * scale * BALL.radius) * side - 0.5;
      const sy = (BALL.y + y * scale * BALL.radius) * height - 0.5;
      const [ix, iy] = [Math.floor(sx), Math.floor(sy)];
      const [fx, fy] = [sx - ix, sy - iy];
      const at = (iy * side + ix) * 4;
      for (let c = 0; c < 3; c++) {
        const top = source[at + c]! * (1 - fx) + source[at + 4 + c]! * fx;
        const bottom = source[at + side * 4 + c]! * (1 - fx) + source[at + side * 4 + 4 + c]! * fx;
        result.data[out + c] = top * (1 - fy) + bottom * fy;
      }
      result.data[out + 3] = 255;
    }
  }
  return result;
}

/** Cover color around each block: the brightest pixel nearby, since ink is darker than the cover. */
function estimateCover({ data }: ImageData): { colors: Uint8ClampedArray; blocks: number } {
  const blocks = SIZE / BLOCK;
  const luminance = (i: number): number => data[i]! * 0.3 + data[i + 1]! * 0.6 + data[i + 2]! * 0.1;
  const brightest = new Int32Array(blocks * blocks);
  for (let b = 0; b < brightest.length; b++) {
    const start = (Math.floor(b / blocks) * SIZE + (b % blocks)) * BLOCK * 4;
    let best = start;
    for (let y = 0; y < BLOCK; y += 2) {
      for (let x = 0; x < BLOCK; x += 2) {
        const i = start + (y * SIZE + x) * 4;
        if (luminance(i) > luminance(best)) best = i;
      }
    }
    brightest[b] = best;
  }
  const colors = new Uint8ClampedArray(blocks * blocks * 3);
  for (let row = 0; row < blocks; row++) {
    for (let column = 0; column < blocks; column++) {
      let best = brightest[row * blocks + column]!;
      for (let y = Math.max(0, row - BACKGROUND_REACH); y <= Math.min(blocks - 1, row + BACKGROUND_REACH); y++) {
        for (let x = Math.max(0, column - BACKGROUND_REACH); x <= Math.min(blocks - 1, column + BACKGROUND_REACH); x++) {
          const i = brightest[y * blocks + x]!;
          if (luminance(i) > luminance(best)) best = i;
        }
      }
      colors.set([data[best]!, data[best + 1]!, data[best + 2]!], (row * blocks + column) * 3);
    }
  }
  return { colors, blocks };
}

/**
 * Lifts the nameplate, play number and marking off a Scene7 render, on a transparent
 * background. The artwork therefore always comes from the store and is not kept here.
 */
export async function loadStamp(url: string): Promise<HTMLCanvasElement> {
  const flat = unwrap(await loadImage(url));
  const { data } = flat;
  const { colors, blocks } = estimateCover(flat);
  const distance = new Float32Array(SIZE * SIZE);
  for (let p = 0; p < distance.length; p++) {
    if (!data[p * 4 + 3]) continue;
    const b = (Math.floor(p / SIZE / BLOCK) * blocks + Math.floor((p % SIZE) / BLOCK)) * 3;
    distance[p] = Math.hypot(colors[b]! - data[p * 4]!, colors[b + 1]! - data[p * 4 + 1]!, colors[b + 2]! - data[p * 4 + 2]!);
  }

  const result = new ImageData(SIZE, SIZE);
  for (let p = 0; p < distance.length; p++) {
    const alpha = Math.min(1, (distance[p]! - INK_FROM) / (INK_FULL - INK_FROM));
    if (alpha <= 0) continue;
    let from = p;
    if (alpha < 1) {
      // Edge pixels are mixed with the cover, so borrow the color from the stroke itself.
      for (let y = -4; y <= 4; y += 2) {
        for (let x = -4; x <= 4; x += 2) {
          const q = p + y * SIZE + x;
          if ((distance[q] ?? 0) > distance[from]!) from = q;
        }
      }
    }
    result.data.set([data[from * 4]!, data[from * 4 + 1]!, data[from * 4 + 2]!, alpha * 255], p * 4);
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  canvas.getContext('2d')!.putImageData(result, 0, 0);
  return canvas;
}
