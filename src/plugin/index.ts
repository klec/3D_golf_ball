import { loadFonts } from './assets';
import { Carousel3D, findContainer } from './Carousel3D';

export interface GolfBall3DApi {
  show(): void;
  hide(): void;
  destroy(): void;
}

declare global {
  interface Window {
    GolfBall3D?: GolfBall3DApi;
  }
}

async function start(): Promise<void> {
  // Adding the script again replaces the previous copy.
  window.GolfBall3D?.destroy();
  delete window.GolfBall3D;

  const container = findContainer();
  if (!container) throw new Error('Ball configurator carousel was not found on this page.');
  await loadFonts();
  const carousel = new Carousel3D(container);
  window.GolfBall3D = {
    show: () => carousel.show(),
    hide: () => carousel.hide(),
    destroy: () => {
      carousel.destroy();
      delete window.GolfBall3D;
    },
  };
  await carousel.start();
  console.info('[GolfBall3D] Ready: a 3D thumbnail was added to the carousel.');
}

start().catch((reason) => console.error('[GolfBall3D]', reason));
