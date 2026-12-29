import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { ZoneId, ZonePrint } from '../config';
import { drawPrint, PRINT_CANVAS_SIZE } from './drawPrint';
import { loadFont } from './fonts';
import { loadImage } from './logo';

/** One zone's canvas and its GPU texture. */
export class PrintTexture {
  readonly texture: CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private version = 0;
  private logoUrl: string | null = null;
  private logo: HTMLImageElement | null = null;

  constructor(private readonly zone: ZoneId, anisotropy: number) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PRINT_CANVAS_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.premultiplyAlpha = true;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.anisotropy = anisotropy;
  }

  async paint(print: ZonePrint, playNumber: string): Promise<void> {
    const version = ++this.version;
    const url = print.logo?.dataUrl ?? null;
    const [logo] = await Promise.all([
      url === this.logoUrl ? this.logo : url ? loadImage(url) : null,
      loadFont(print.font, print.lines.join('')),
      loadFont('montserrat', '0123456789◂▸'),
    ]);
    // A newer edit started while assets were loading.
    if (version !== this.version) return;
    this.logoUrl = url;
    this.logo = logo;
    drawPrint(this.ctx, { zone: this.zone, print, playNumber, logo });
    this.texture.needsUpdate = true;
  }
}
