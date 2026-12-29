import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { Logo, ZoneId, ZonePrint } from '../config';
import { drawPrint, PRINT_CANVAS_SIZE, type PlayNumber } from './drawPrint';
import { loadFont } from './fonts';
import { loadImage } from './logo';

/** One zone's canvas and its GPU texture. */
export class PrintTexture {
  readonly texture: CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly images = new Map<string, Promise<HTMLImageElement | null>>();
  private version = 0;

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

  /** Resolves to null for a broken image: the rest of the print is still worth showing. */
  private load(source: Logo | null): Promise<HTMLImageElement | null> {
    if (!source) return Promise.resolve(null);
    let image = this.images.get(source.url);
    if (!image) {
      image = loadImage(source.url).catch(() => {
        console.warn(`Print image failed to load: ${source.name}`);
        this.images.delete(source.url);
        return null;
      });
      this.images.set(source.url, image);
    }
    return image;
  }

  async paint(print: ZonePrint, number: PlayNumber): Promise<void> {
    const version = ++this.version;
    const [logo, marking] = await Promise.all([
      this.load(print.logo),
      this.load(print.marking),
      loadFont(print.font, print.lines.map((line) => line.text).join('')),
      loadFont('montserrat', 'YOUR LOGO 0123456789'),
    ]);
    // A newer edit started while assets were loading.
    if (version !== this.version) return;
    drawPrint(this.ctx, { zone: this.zone, print, number, logo, marking });
    this.texture.needsUpdate = true;
  }
}
