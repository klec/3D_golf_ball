import './styles.css';
import { createDefaultConfig } from './config';
import { BallViewer } from './scene/BallViewer';
import { ConfigStore } from './store';
import { mountPanel } from './ui';

const status = document.querySelector<HTMLElement>('#status')!;
const store = new ConfigStore(createDefaultConfig());

const fail = (reason: unknown): void => {
  console.error(reason);
  status.textContent = 'Не удалось показать мяч. Нужен браузер с WebGL 2; попробуйте обновить страницу.';
  status.hidden = false;
};

try {
  const viewer = new BallViewer(document.querySelector<HTMLCanvasElement>('#view')!);
  mountPanel(document.querySelector<HTMLFormElement>('#panel')!, store, (id) => viewer.focusZone(id));
  store.subscribe((next, previous) => void viewer.apply(next, previous).catch(fail));
  Promise.all([viewer.apply(store.get()), viewer.load()]).then(() => (status.hidden = true), fail);
} catch (reason) {
  fail(reason);
}
