import type { PrintLine, ZoneId, ZonePrint } from '../config';
import { cssFont } from './fonts';

/** Canvas side in pixels and the half-angle of the ball patch it covers. */
export const PRINT_CANVAS_SIZE = 2048;
export const PRINT_HALF_ANGLE = 0.75;

const PX_PER_RADIAN = PRINT_CANVAS_SIZE / (2 * PRINT_HALF_ANGLE);
/** Em size at fontSize 100, in radians; measured on the reference render. */
const BASE_FONT_ANGLE = 0.085;
const LINE_HEIGHT = 1.2;
const MAX_WIDTH = 0.95 * PX_PER_RADIAN;
const MAX_HEIGHT = 0.85 * PX_PER_RADIAN;
const LOGO_ANGLE = 0.36;
/** Marking slot beside the nameplate, measured on the reference render. */
const MARKING = { x: 0.535, y: -0.335, angle: 0.25 };
const GAP = 0.05 * PX_PER_RADIAN;
const PLACEHOLDER_COLOR = '#2b2d2f';

interface Block {
  width: number;
  height: number;
  draw(ctx: CanvasRenderingContext2D, top: number): void;
}

const textBlock = (
  ctx: CanvasRenderingContext2D,
  lines: PrintLine[],
  font: ZonePrint['font'],
): Block => {
  const rows = lines.map(({ text, fontSize, color }) => {
    const px = (fontSize / 100) * BASE_FONT_ANGLE * PX_PER_RADIAN;
    ctx.font = cssFont(font, px);
    return { text, color, px, width: ctx.measureText(text).width };
  });
  return {
    width: Math.max(...rows.map((row) => row.width)),
    height: rows.reduce((sum, row) => sum + row.px * LINE_HEIGHT, 0),
    draw(target, top) {
      let rowTop = top;
      rows.forEach(({ text, color, px }) => {
        target.font = cssFont(font, px);
        target.fillStyle = color;
        // Center on the actual glyph box: font metrics differ between families.
        const m = target.measureText('H');
        const middle = rowTop + 0.5 * px * LINE_HEIGHT;
        target.fillText(text, 0, middle + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
        rowTop += px * LINE_HEIGHT;
      });
    },
  };
};

export type PrintImage = HTMLImageElement | HTMLCanvasElement;

const imageBlock = (image: PrintImage, angle: number, scaleY = 1): Block => {
  const [w, h] = image instanceof HTMLImageElement ? [image.naturalWidth, image.naturalHeight] : [image.width, image.height];
  const scale = (angle * PX_PER_RADIAN) / Math.max(w, h, 1);
  const width = w * scale;
  const height = h * scale * scaleY;
  return { width, height, draw: (ctx, top) => ctx.drawImage(image, -width / 2, top, width, height) };
};

/** Neutral stand-in for a manufacturer stamp. */
const PLACEHOLDER: PrintLine = { text: 'YOUR LOGO', fontSize: 130, color: PLACEHOLDER_COLOR };
const PLAY_NUMBER_SIZE = 270;

export interface PlayNumber {
  text: string;
  color: string;
}

export interface PrintSource {
  zone: ZoneId;
  print: ZonePrint;
  number: PlayNumber;
  logo: PrintImage | null;
  marking: PrintImage | null;
  artwork: PrintImage | null;
}

export function drawPrint(ctx: CanvasRenderingContext2D, source: PrintSource): void {
  const { zone, print, number, logo, marking, artwork } = source;
  const size = PRINT_CANVAS_SIZE;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  if (artwork) {
    const block = imageBlock(artwork, print.artwork?.angle ?? LOGO_ANGLE, print.artwork?.scaleY);
    ctx.setTransform(1, 0, 0, 1, size / 2, size / 2);
    block.draw(ctx, -block.height / 2);
    if (zone === 'nameplate') return;
  }

  const blocks: Block[] = [];
  if (logo) blocks.push(imageBlock(logo, print.logo?.angle ?? LOGO_ANGLE, print.logo?.scaleY));
  const lines = artwork ? [] : print.lines.filter((line) => line.text.trim());
  if (lines.length) blocks.push(textBlock(ctx, lines, print.font));
  if (zone === 'nameplate') {
    if (!blocks.length) blocks.push(textBlock(ctx, [PLACEHOLDER], 'montserrat'));
    if (number.text) blocks.push(textBlock(ctx, [{ ...number, fontSize: PLAY_NUMBER_SIZE }], 'montserrat'));
    if (marking) {
      const block = imageBlock(marking, MARKING.angle);
      ctx.setTransform(1, 0, 0, 1, size / 2 + MARKING.x * PX_PER_RADIAN, size / 2 + MARKING.y * PX_PER_RADIAN);
      block.draw(ctx, -block.height / 2);
    }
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
