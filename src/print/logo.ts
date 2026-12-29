import type { Logo } from '../config';

const MAX_BYTES = 5 * 1024 * 1024;

const readAsDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Gives the SVG explicit pixel dimensions: without them browsers disagree on its size. */
const sizeSvg = (source: string): string => {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const svg = doc.documentElement;
  if (svg.nodeName !== 'svg') throw new Error('Файл не похож на SVG.');
  const box = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  let width = box?.[2] || parseFloat(svg.getAttribute('width') ?? '') || 300;
  let height = box?.[3] || parseFloat(svg.getAttribute('height') ?? '') || 300;
  if (!box) svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const scale = 1024 / Math.max(width, height);
  width *= scale;
  height *= scale;
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  return new XMLSerializer().serializeToString(doc);
};

export const loadImage = async (url: string): Promise<HTMLImageElement> => {
  const image = new Image();
  // Lets images from another origin be drawn without tainting the canvas.
  image.crossOrigin = 'anonymous';
  image.src = url;
  await image.decode();
  return image;
};

export async function readLogo(file: File): Promise<Logo> {
  const isSvg = file.type === 'image/svg+xml';
  if (!isSvg && file.type !== 'image/png') throw new Error('Подходят только PNG и SVG.');
  if (file.size > MAX_BYTES) throw new Error('Файл больше 5 МБ.');
  const blob = isSvg ? new Blob([sizeSvg(await file.text())], { type: 'image/svg+xml' }) : file;
  const dataUrl = await readAsDataUrl(blob);
  try {
    await loadImage(dataUrl);
  } catch {
    throw new Error('Не удалось прочитать изображение.');
  }
  return { name: file.name, url: dataUrl };
}
