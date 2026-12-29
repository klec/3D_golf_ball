import type { BallConfig, ZoneId } from '../config';
import { BallViewer } from '../scene/BallViewer';
import { loadEnvironment } from './assets';
import { loadScene7Picture, parseScene7Url, toBallConfig, type Scene7Image } from './scene7';

const CONTAINER = '.configurator-main-image';
const THUMBNAILS = '.configurator-product-thumbnails';
/** The store preloads new renders here before it swaps the carousel. */
const PRELOAD_ID = 'preload-scene7-images';

const CSS = `
.gb3d-stage{position:absolute;z-index:5;visibility:hidden}
.gb3d-stage canvas{position:absolute;inset:0;width:100%;height:100%;cursor:grab}
.gb3d-stage canvas:active{cursor:grabbing}
.gb3d-stage.gb3d-visible{visibility:visible}
.gb3d-on .slick-list{pointer-events:none}
.gb3d-on .slick-list .primary-image{visibility:hidden}
.gb3d-on .slick-arrow{z-index:6}
.gb3d-thumb{position:relative}
.gb3d-thumb::after{content:"3D";position:absolute;top:2px;right:2px;padding:1px 4px;border-radius:3px;background:#111;color:#fff;font:700 10px/14px sans-serif;pointer-events:none}
.gb3d-on ${THUMBNAILS} li.slick-active{border-bottom-color:transparent}
${THUMBNAILS} li.gb3d-thumb.gb3d-selected{border-bottom:2px solid #c8102e}`;

/**
 * Reads whichever URL the slide still has: a failed render gets a placeholder src,
 * and the store removes href from some slides.
 */
const parseSlide = (link: HTMLElement): Scene7Image | null => {
  for (const url of [link.dataset.thumb, link.getAttribute('href'), link.querySelector('img')?.src]) {
    const image = url ? parseScene7Url(url) : null;
    if (image) return image;
  }
  return null;
};

/** Adds a 3D slide to the store's slick carousel and keeps it in step with the Scene7 URLs. */
export class Carousel3D {
  private readonly style = document.createElement('style');
  private readonly stage = document.createElement('div');
  private readonly thumb = document.createElement('li');
  private readonly thumbImage = document.createElement('img');
  private readonly viewer: BallViewer;
  private readonly observers: MutationObserver[] = [];
  private readonly resizeObserver: ResizeObserver;
  private preload: Element | null = null;
  private config: BallConfig | null = null;
  private configKey = '';
  private zone: ZoneId | null = null;
  private active = false;
  private ready = false;
  private scheduled = false;

  constructor(private readonly container: HTMLElement) {
    this.style.textContent = CSS;
    document.head.append(this.style);

    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', 'Interactive 3D ball, drag to rotate');
    this.stage.className = 'gb3d-stage';
    this.stage.append(canvas);

    const link = document.createElement('div');
    link.className = 'thumbnail-link';
    this.thumbImage.className = 'productthumbnail';
    this.thumbImage.alt = '3D view';
    link.append(this.thumbImage);
    this.thumb.className = 'gb3d-thumb';
    this.thumb.tabIndex = 0;
    this.thumb.setAttribute('role', 'button');
    this.thumb.setAttribute('aria-label', 'Show the interactive 3D view');
    this.thumb.append(link);
    this.thumb.addEventListener('click', () => this.show());
    this.thumb.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      this.show();
    });

    // Beside the container, not inside: slick would turn it into a slide.
    container.after(this.stage);
    this.viewer = new BallViewer(canvas, { loadEnvironment, loadPicture: loadScene7Picture, wheelZoom: false });

    container.addEventListener('click', this.onCarouselClick, true);
    this.resizeObserver = new ResizeObserver(this.schedule);
    this.resizeObserver.observe(container);
    this.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'src'] });
    this.observe(document.body, { childList: true });
  }

  async start(): Promise<void> {
    this.sync();
    await this.viewer.load();
    this.ready = true;
    await this.applied;
    this.takeThumbnail();
    this.schedule();
  }

  show(): void {
    this.active = true;
    this.zone = null;
    this.sync();
  }

  hide(): void {
    this.active = false;
    this.sync();
  }

  destroy(): void {
    this.observers.forEach((observer) => observer.disconnect());
    this.resizeObserver.disconnect();
    this.container.removeEventListener('click', this.onCarouselClick, true);
    this.container.classList.remove('gb3d-on');
    this.viewer.dispose();
    this.stage.remove();
    this.thumb.remove();
    this.style.remove();
  }

  private applied: Promise<void> = Promise.resolve();

  private observe(target: Node, options: MutationObserverInit): void {
    const observer = new MutationObserver(this.schedule);
    observer.observe(target, options);
    this.observers.push(observer);
  }

  private readonly schedule = (): void => {
    if (this.scheduled) return;
    this.scheduled = true;
    requestAnimationFrame(() => {
      this.scheduled = false;
      this.sync();
    });
  };

  /** The user picked a regular slide. */
  private readonly onCarouselClick = (event: Event): void => {
    const target = event.target as Element;
    if (!this.active || this.thumb.contains(target)) return;
    if (target.closest(`.slick-arrow, ${THUMBNAILS} li`)) this.hide();
  };

  /** Brings the added elements and the ball in line with the page; safe to call at any time. */
  private sync(): void {
    // The store rebuilds the whole carousel on every change, which drops the added elements.
    const dots = this.container.querySelector(THUMBNAILS);
    if (dots && this.thumb.parentElement !== dots) dots.append(this.thumb);
    this.watchPreload();
    this.place();
    this.container.classList.toggle('gb3d-on', this.active);
    this.stage.classList.toggle('gb3d-visible', this.active);
    this.thumb.classList.toggle('gb3d-selected', this.active);

    this.updateConfig();
    if (this.active) this.followSlide();
  }

  private watchPreload(): void {
    const preload = document.getElementById(PRELOAD_ID);
    if (preload && preload !== this.preload) {
      this.preload = preload;
      this.observe(preload, { childList: true });
    }
  }

  private readImage(): Scene7Image | null {
    // Fresh renders first: the ball then updates before Scene7 has finished loading.
    for (const root of [this.preload, this.container]) {
      const links = root ? [...root.querySelectorAll<HTMLAnchorElement>('a.main-image')] : [];
      for (const link of links) {
        const image = parseSlide(link);
        if (image?.params.has('$playnumber')) return image;
      }
    }
    return null;
  }

  private updateConfig(): void {
    const image = this.readImage();
    if (!image) return;
    const next = toBallConfig(image);
    const key = JSON.stringify(next);
    if (key === this.configKey) return;
    // Keep untouched zones by reference, so that only changed ones are repainted.
    const previous = this.config;
    if (previous) {
      for (const id of Object.keys(next.zones) as ZoneId[]) {
        if (JSON.stringify(next.zones[id]) === JSON.stringify(previous.zones[id])) next.zones[id] = previous.zones[id];
      }
    }
    this.config = next;
    this.configKey = key;
    this.applied = this.viewer.apply(next, previous ?? undefined).then(() => {
      if (this.ready) this.takeThumbnail();
    });
    this.applied.catch((reason) => console.error('[GolfBall3D]', reason));
  }

  /** Turns the ball to the side the carousel would show, e.g. after a tab change. */
  private followSlide(): void {
    const current = this.container.querySelector<HTMLElement>('.slick-current');
    const link = current?.matches('a') ? current : current?.querySelector('a');
    const zone = link && parseSlide(link)?.zone;
    if (!zone || zone === this.zone) return;
    this.zone = zone;
    this.viewer.focusZone(zone);
  }

  private place(): void {
    const list = this.container.querySelector<HTMLElement>('.slick-list');
    if (!list) return;
    const image = list.querySelector<HTMLElement>('.slick-current .primary-image');
    const imageRect = image?.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    const rect = imageRect && imageRect.width > 50 && imageRect.height > 50 ? imageRect : listRect;
    // Slides move sideways while slick animates, so only the size is taken from the image.
    const left = listRect.left + (listRect.width - rect.width) / 2;
    if (!rect.width || !rect.height) return;
    // On phones the store pins the slide to the top of the screen.
    const pinned = getComputedStyle(list).position === 'fixed';
    this.stage.style.position = pinned ? 'fixed' : 'absolute';
    const parent = pinned ? null : this.stage.offsetParent;
    const origin = parent?.getBoundingClientRect() ?? { left: 0, top: 0 };
    Object.assign(this.stage.style, {
      zIndex: pinned ? '101' : '',
      left: `${left - origin.left}px`,
      top: `${rect.top - origin.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
  }

  private takeThumbnail(): void {
    this.thumbImage.src = this.viewer.snapshot(150);
  }
}

export const findContainer = (): HTMLElement | null => document.querySelector<HTMLElement>(CONTAINER);
