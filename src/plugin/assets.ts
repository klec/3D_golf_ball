import latinExtFont from '@fontsource/montserrat/files/montserrat-latin-ext-700-normal.woff2?inline';
import latinFont from '@fontsource/montserrat/files/montserrat-latin-700-normal.woff2?inline';
import { DataTexture, LinearFilter, LinearSRGBColorSpace, RGBAFormat } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { FONTS } from '../print/fonts';
import studio from './assets/studio_small_09_512.hdr?inline';

/** Decodes a data URL without fetch(), which the host page's CSP may forbid. */
const toBuffer = (dataUrl: string): ArrayBuffer => {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
};

export async function loadEnvironment(): Promise<DataTexture> {
  const { data, width, height, type } = new HDRLoader().parse(toBuffer(studio));
  const texture = new DataTexture(data, width, height, RGBAFormat, type);
  texture.colorSpace = LinearSRGBColorSpace;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.flipY = true;
  texture.needsUpdate = true;
  return texture;
}

export async function loadFonts(): Promise<void> {
  const { family, weight } = FONTS.montserrat;
  const face = (source: string, unicodeRange: string): FontFace =>
    new FontFace(family, toBuffer(source), { weight: String(weight), unicodeRange });
  const faces = [face(latinFont, 'U+0000-00FF, U+2000-206F, U+20AC, U+2122'), face(latinExtFont, 'U+0100-02FF, U+1E00-1EFF')];
  await Promise.all(faces.map((item) => item.load()));
  faces.forEach((item) => document.fonts.add(item));
}
