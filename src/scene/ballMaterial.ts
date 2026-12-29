import { Color, MeshPhysicalMaterial, type Texture } from 'three';
import { ZONE_IDS, type BallColor, type ZoneId } from '../config';
import { PRINT_HALF_ANGLE } from '../print/drawPrint';
import { DIMPLE_SHADER, type DimpleTextures } from './dimpleShader';
import { PRINT_FRAMES } from './zones';

/** Rim is linear RGB: above 1 it stays bright on yellow, below 1 it keeps the white ball visible on a white page. */
const LOOKS: Record<BallColor, { base: string; glow: string; rim: [number, number, number] }> = {
  yellow: { base: '#b4f000', glow: '#1c2a00', rim: [1.25, 1.4, 0.95] },
  white: { base: '#f1f2f0', glow: '#000000', rim: [0.72, 0.74, 0.76] },
};

const FRAME_COUNT = PRINT_FRAMES.length;

const FRAGMENT_HEADER = /* glsl */ `
varying vec3 vBallDir;
uniform sampler2D uPrint[${ZONE_IDS.length}];
uniform vec3 uZoneNormal[${FRAME_COUNT}];
uniform vec3 uZoneRight[${FRAME_COUNT}];
uniform vec3 uZoneUp[${FRAME_COUNT}];
uniform vec3 uRimColor;

// Azimuthal equidistant projection: canvas distance equals arc length on the ball.
vec2 zoneUv(vec3 dir, vec3 n, vec3 right, vec3 up) {
  vec2 p = vec2(dot(dir, right), dot(dir, up));
  float len = length(p);
  float k = len > 1e-4 ? atan(len, dot(dir, n)) / len : 1.0;
  return p * k / ${(2 * PRINT_HALF_ANGLE).toFixed(4)} + 0.5;
}

void applyPrint(inout vec3 base, inout float bare, sampler2D map, vec3 dir, vec3 n, vec3 right, vec3 up) {
  vec2 uv = zoneUv(dir, n, right, up);
  vec4 ink = texture2D(map, uv);
  // The texture is premultiplied, so edges keep the ink color.
  if (dot(dir, n) > 0.0 && all(lessThan(abs(uv - 0.5), vec2(0.5)))) {
    base = base * (1.0 - ink.a) + ink.rgb;
    bare *= 1.0 - ink.a;
  }
}
`;

const PRINT_CALLS = PRINT_FRAMES.map(
  ({ zone }, i) =>
    `applyPrint(diffuseColor.rgb, bare, uPrint[${ZONE_IDS.indexOf(zone)}], ballDir, uZoneNormal[${i}], uZoneRight[${i}], uZoneUp[${i}]);`,
).join('\n');

export class BallMaterial extends MeshPhysicalMaterial {
  private readonly dimpled = { value: false };
  private readonly dimpleData = { value: null as Texture | null };
  private readonly dimpleLookup = { value: null as Texture | null };
  private readonly rim = { value: new Color() };

  constructor(prints: Record<ZoneId, Texture>) {
    super({ roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.13, ior: 1.5 });
    this.onBeforeCompile = (shader) => {
      const frames = PRINT_FRAMES.map(({ frame }) => frame);
      Object.assign(shader.uniforms, {
        uPrint: { value: ZONE_IDS.map((id) => prints[id]) },
        uZoneNormal: { value: frames.map((f) => f.normal) },
        uZoneRight: { value: frames.map((f) => f.right) },
        uZoneUp: { value: frames.map((f) => f.up) },
        uRimColor: this.rim,
        uDimpled: this.dimpled,
        uDimpleData: this.dimpleData,
        uDimpleLookup: this.dimpleLookup,
      });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBallDir;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBallDir = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_HEADER}${DIMPLE_SHADER}`)
        .replace(
          '#include <normal_fragment_begin>',
          /* glsl */ `
          #include <normal_fragment_begin>
          if (uDimpled) normal = nonPerturbedNormal = normalize(normalMatrix * dimpleNormal(ballDir));`,
        )
        .replace('#include <map_fragment>', `vec3 ballDir = normalize(vBallDir);\nfloat bare = 1.0;\n${PRINT_CALLS}`)
        // Fluorescent glow comes from the cover, not from the ink on top of it.
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= bare;')
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
          float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.6);
          outgoingLight = mix(outgoingLight, uRimColor, 0.95 * rim);
          #include <opaque_fragment>`,
        );
    };
  }

  /** Pass null for a model that brings its own dimple normals. */
  setDimples(textures: DimpleTextures | null): void {
    this.dimpled.value = textures !== null;
    if (!textures) return;
    this.dimpleData.value = textures.data;
    this.dimpleLookup.value = textures.lookup;
  }

  setLook(color: BallColor): void {
    const look = LOOKS[color];
    this.color.set(look.base);
    this.emissive.set(look.glow);
    this.rim.value.setRGB(...look.rim);
  }
}
