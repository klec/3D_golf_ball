import '@fontsource/montserrat/600.css';
import '@fontsource/montserrat/700.css';
import '@fontsource/oswald/500.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/caveat/700.css';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import './styles.css';
import { createDefaultConfig } from './config';
import { BallViewer } from './scene/BallViewer';
import { loadBallGeometry } from './scene/loadBallGeometry';
import { ConfigStore } from './store';
import { mountPanel } from './ui';

const MODEL_URL = `${import.meta.env.BASE_URL}models/golf-ball.glb`;
const HDR_URL = `${import.meta.env.BASE_URL}hdri/studio_small_09_1k.hdr`;

const status = document.querySelector<HTMLElement>('#status')!;
const store = new ConfigStore(createDefaultConfig());

const fail = (reason: unknown): void => {
  console.error(reason);
  status.textContent = 'Не удалось показать мяч. Нужен браузер с WebGL 2; попробуйте обновить страницу.';
  status.hidden = false;
};

try {
  const viewer = new BallViewer(document.querySelector<HTMLCanvasElement>('#view')!, {
    loadEnvironment: () => new HDRLoader().loadAsync(HDR_URL),
    loadModel: () => loadBallGeometry(MODEL_URL),
  });
  mountPanel(document.querySelector<HTMLFormElement>('#panel')!, store, (id) => viewer.focusZone(id));
  store.subscribe((next, previous) => void viewer.apply(next, previous).catch(fail));
  Promise.all([viewer.apply(store.get()), viewer.load()]).then(() => (status.hidden = true), fail);
} catch (reason) {
  fail(reason);
}
