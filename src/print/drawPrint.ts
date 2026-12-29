import type { ZoneId, ZonePrint } from '../config';
import { cssFont } from './fonts';

/** Canvas side in pixels and the half-angle of the ball patch it covers. */
export const PRINT_CANVAS_SIZE = 2048;
export const PRINT_HALF_ANGLE = 0.62;

const PX_PER_RADIAN = PRINT_CANVAS_SIZE / (2 * PRINT_HALF_ANGLE);
/** Em size at fontSize 100, in radians; measured on the reference render. */
const BASE_FONT_ANGLE = 0.085;
const LINE_HEIGHT = 1.2;
const MAX_WIDTH = 0.95 * PX_PER_RADIAN;
const MAX_HEIGHT = 0.85 * PX_PER_RADIAN;
const LOGO_BOX = 0.36 * PX_PER_RADIAN;
const GAP = 0.05 * PX_PER_RADIAN;
const PLACEHOLDER_COLOR = '#2b2d2f';

interface Block {
  width: number;
  height: number;
  draw(ctx: CanvasRenderingContext2D, top: number): void;
}

const textBlock = (
  ctx: CanvasRenderingContext2D,
  lines: string[],
  font: ZonePrint['font'],
  px: number,
  color: string,
): Block => {
  ctx.font = cssFont(font, px);
  return {
    width: Math.max(...lines.map((line) => ctx.measureText(line).width)),
    height: lines.length * px * LINE_HEIGHT,
    draw(target, top) {
      target.font = cssFont(font, px);
      target.fillStyle = color;
      lines.forEach((line, i) => {
        // Center on the actual glyph box: font metrics differ between families.
        const m = target.measureText('H');
        const middle = top + (i + 0.5) * px * LINE_HEIGHT;
        target.fillText(line, 0, middle + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      });
    },
  };
};

const imageBlock = (image: HTMLImageElement): Block => {
  const scale = LOGO_BOX / Math.max(image.naturalWidth, image.naturalHeight, 1);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  return { width, height, draw: (ctx, top) => ctx.drawImage(image, -width / 2, top, width, height) };
};

/** Neutral stand-in for a manufacturer stamp. */
const placeholderBlock = (ctx: CanvasRenderingContext2D, zone: ZoneId): Block => {
  const label = zone === 'nameplate' ? '◂ MODEL ▸' : 'YOUR LOGO';
  return textBlock(ctx, [label], 'montserrat', 0.085 * PX_PER_RADIAN, PLACEHOLDER_COLOR);
};

export interface PrintSource {
  zone: ZoneId;
  print: ZonePrint;
  playNumber: string;
  logo: HTMLImageElement | null;
}

export function drawPrint(ctx: CanvasRenderingContext2D, source: PrintSource): void {
  const { zone, print, playNumber, logo } = source;
  const size = PRINT_CANVAS_SIZE;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  const blocks: Block[] = [];
  if (logo) blocks.push(imageBlock(logo));
  const lines = print.lines.map((line) => line.trim()).filter(Boolean);
  if (lines.length) {
    const px = (print.fontSize / 100) * BASE_FONT_ANGLE * PX_PER_RADIAN;
    blocks.push(textBlock(ctx, lines, print.font, px, print.color));
  }
  if (!blocks.length && zone !== 'standard') blocks.push(placeholderBlock(ctx, zone));
  if (playNumber && (zone === 'northPole' || zone === 'southPole')) {
    blocks.push(textBlock(ctx, [playNumber], 'montserrat', 0.13 * PX_PER_RADIAN, print.color));
  }
  if (!blocks.length) return;

  const width = Math.max(...blocks.map((block) => block.width));
  const height = blocks.reduce((sum, block) => sum + block.height, GAP * (blocks.length - 1));
  // Shrink uniformly instead of squeezing, so letters keep their proportions.
  const fit = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);
  ctx.setTransform(fit, 0, 0, fit, size / 2, size / 2);
  let top = -height / 2;
  for (const block of blocks) {
    block.draw(ctx, top);
    top += block.height + GAP;
  }
}
