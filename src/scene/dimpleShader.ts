import { DataTexture, FloatType, RGBAFormat, RGFormat } from 'three';
import { DIMPLE_DEPTH } from './createDimpledBall';
import type { Dimple } from './dimpleLayout';

const LOOKUP_WIDTH = 512;
const LOOKUP_HEIGHT = 256;
/** Rounding of the rim: smaller is sharper. */
const RIM = 0.05;

export interface DimpleTextures {
  /** One texel per dimple: center direction and radius. */
  data: DataTexture;
  /** Longitude/latitude map with the indices of the two closest dimples. */
  lookup: DataTexture;
}

export function createDimpleTextures(dimples: Dimple[]): DimpleTextures {
  const data = new Float32Array(dimples.flatMap((d) => [d.x, d.y, d.z, d.radius]));
  const lookup = new Float32Array(LOOKUP_WIDTH * LOOKUP_HEIGHT * 2);
  for (let row = 0, out = 0; row < LOOKUP_HEIGHT; row++) {
    const phi = ((row + 0.5) / LOOKUP_HEIGHT) * Math.PI;
    for (let column = 0; column < LOOKUP_WIDTH; column++, out += 2) {
      const theta = ((column + 0.5) / LOOKUP_WIDTH) * 2 * Math.PI;
      const x = Math.sin(phi) * Math.cos(theta);
      const y = Math.cos(phi);
      const z = Math.sin(phi) * Math.sin(theta);
      let [first, second, best, next] = [0, 0, Infinity, Infinity];
      for (let i = 0; i < dimples.length; i++) {
        const d = dimples[i]!;
        const score = ((x - d.x) ** 2 + (y - d.y) ** 2 + (z - d.z) ** 2) / (d.radius * d.radius);
        if (score < best) {
          [second, next, first, best] = [first, best, i, score];
        } else if (score < next) {
          [second, next] = [i, score];
        }
      }
      lookup[out] = first;
      lookup[out + 1] = second;
    }
  }
  const textures = {
    data: new DataTexture(data, dimples.length, 1, RGBAFormat, FloatType),
    lookup: new DataTexture(lookup, LOOKUP_WIDTH, LOOKUP_HEIGHT, RGFormat, FloatType),
  };
  textures.data.needsUpdate = textures.lookup.needsUpdate = true;
  return textures;
}

export const DIMPLE_SHADER = /* glsl */ `
uniform bool uDimpled;
uniform highp sampler2D uDimpleData;
uniform highp sampler2D uDimpleLookup;
uniform mat3 normalMatrix;

// Slope of the bowl 1 - t^2, faded out over the rim; pixel is the pixel size in radians.
vec3 dimpleSlope(vec3 dir, float id, float pixel) {
  vec4 d = texelFetch(uDimpleData, ivec2(int(id + 0.5), 0), 0);
  vec3 side = dir - d.xyz * dot(dir, d.xyz);
  float sine = length(side);
  float t = atan(sine, dot(dir, d.xyz)) / d.w;
  // Never thinner than a pixel or two, which keeps rims free of jagged edges.
  float rim = max(${RIM.toFixed(3)}, 2.5 * pixel / d.w);
  float inside = clamp((1.0 - t * t + rim) / (2.0 * rim), 0.0, 1.0);
  return -side / max(sine, 1e-5) * (${(2 * DIMPLE_DEPTH).toFixed(4)} * t * inside);
}

vec3 dimpleNormal(vec3 dir) {
  vec2 uv = vec2(fract(atan(dir.z, dir.x) / 6.28318531), acos(clamp(dir.y, -1.0, 1.0)) / 3.14159265);
  ivec2 cell = min(ivec2(uv * vec2(${LOOKUP_WIDTH}.0, ${LOOKUP_HEIGHT}.0)), ivec2(${LOOKUP_WIDTH - 1}, ${LOOKUP_HEIGHT - 1}));
  vec2 ids = texelFetch(uDimpleLookup, cell, 0).xy;
  float pixel = length(fwidth(dir));
  return normalize(dir + dimpleSlope(dir, ids.x, pixel) + dimpleSlope(dir, ids.y, pixel));
}
`;
