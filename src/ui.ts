import {
  BALL_COLORS, FONT_IDS, FONT_SIZE_RANGE, MAX_LINE_LENGTH, SURFACES, ZONE_IDS, normalizeLine, normalizePlayNumber,
  type BallColor, type FontId, type PrintLine, type Surface, type ZoneId, type ZonePrint,
} from './config';
import { FONTS } from './print/fonts';
import { readLogo } from './print/logo';
import type { ConfigStore } from './store';

const ZONE_LABELS: Record<ZoneId, string> = {
  standard: 'Standard',
  nameplate: 'Nameplate',
  northPole: 'NorthPole',
  southPole: 'SouthPole',
};
const COLOR_LABELS: Record<BallColor, string> = { yellow: 'Жёлтый', white: 'Белый' };
const SURFACE_LABELS: Record<Surface, string> = { procedural: 'Процедурные', model: 'Готовая модель' };
const INKS = [
  ['#000000', 'Чёрный'], ['#c8102e', 'Красный'], ['#0b3d91', 'Синий'], ['#00693e', 'Зелёный'],
] as const;

const template = `
  <h1>Мяч для гольфа</h1>
  <fieldset>
    <legend>Цвет мяча</legend>
    <div class="segments">${BALL_COLORS.map(
      (id) => `<label><input type="radio" name="ballColor" value="${id}" /><span><i class="swatch ${id}"></i>${COLOR_LABELS[id]}</span></label>`,
    ).join('')}</div>
  </fieldset>
  <fieldset>
    <legend>Лунки</legend>
    <div class="segments">${SURFACES.map(
      (id) => `<label><input type="radio" name="surface" value="${id}" /><span>${SURFACE_LABELS[id]}</span></label>`,
    ).join('')}</div>
  </fieldset>
  <fieldset>
    <legend>Зона печати</legend>
    <div class="segments zones">${ZONE_IDS.map(
      (id) => `<button type="button" data-zone="${id}">${ZONE_LABELS[id]}</button>`,
    ).join('')}</div>
  </fieldset>
  <fieldset>
    <legend>Надпись</legend>
    ${[0, 1, 2].map(
      (i) => `<input type="text" data-line="${i}" aria-label="Строка ${i + 1}" placeholder="Строка ${i + 1}" maxlength="${MAX_LINE_LENGTH}" spellcheck="false" />`,
    ).join('')}
    <label class="row"><span>Шрифт</span><select name="font">${FONT_IDS.map(
      (id) => `<option value="${id}">${FONTS[id].label}</option>`,
    ).join('')}</select></label>
    <label class="row"><span>Размер</span><input type="range" name="fontSize" min="${FONT_SIZE_RANGE.min}" max="${FONT_SIZE_RANGE.max}" step="5" /><output name="fontSizeValue"></output></label>
    <div class="row"><span>Цвет</span>
      <div class="inks">${INKS.map(
        ([hex, label]) => `<button type="button" data-ink="${hex}" style="background:${hex}" aria-label="${label}" title="${label}"></button>`,
      ).join('')}<input type="color" name="color" aria-label="Другой цвет" title="Другой цвет" /></div>
    </div>
  </fieldset>
  <fieldset>
    <legend>Логотип</legend>
    <label class="file"><input type="file" name="logo" accept="image/png,image/svg+xml" /><span>Загрузить PNG или SVG</span></label>
    <p class="logo-state"><span data-logo-name></span><button type="button" data-logo-remove>Убрать</button></p>
    <p class="error" role="alert" hidden></p>
  </fieldset>
  <fieldset>
    <legend>Игровой номер</legend>
    <input type="text" name="playNumber" inputmode="numeric" maxlength="2" aria-label="Игровой номер" />
    <p class="hint">Печатается под обеими надписями Nameplate.</p>
  </fieldset>`;

export function mountPanel(form: HTMLFormElement, store: ConfigStore, focusZone: (id: ZoneId) => void): void {
  form.innerHTML = template;
  const find = <T extends HTMLElement>(selector: string): T => {
    const element = form.querySelector<T>(selector);
    if (!element) throw new Error(`Missing ${selector}`);
    return element;
  };
  const all = <T extends HTMLElement>(selector: string): T[] => [...form.querySelectorAll<T>(selector)];

  const lines = all<HTMLInputElement>('[data-line]');
  const font = find<HTMLSelectElement>('[name=font]');
  const size = find<HTMLInputElement>('[name=fontSize]');
  const sizeValue = find<HTMLOutputElement>('[name=fontSizeValue]');
  const color = find<HTMLInputElement>('[name=color]');
  const file = find<HTMLInputElement>('[name=logo]');
  const logoState = find('.logo-state');
  const logoName = find('[data-logo-name]');
  const error = find('.error');
  const playNumber = find<HTMLInputElement>('[name=playNumber]');
  let zone: ZoneId = 'standard';

  const setValue = (input: HTMLInputElement | HTMLSelectElement, value: string): void => {
    // Assigning an equal value would still move the caret in some browsers.
    if (input.value !== value) input.value = value;
  };

  const sync = (): void => {
    const config = store.get();
    const print = config.zones[zone];
    lines.forEach((input, i) => setValue(input, print.lines[i]!.text));
    setValue(font, print.font);
    setValue(size, String(print.lines[0].fontSize));
    sizeValue.value = `${print.lines[0].fontSize}%`;
    setValue(color, print.lines[0].color);
    setValue(playNumber, config.playNumber);
    logoState.hidden = !print.logo;
    logoName.textContent = print.logo?.name ?? '';
    all('[data-zone]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.zone === zone)));
    all('[data-ink]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ink === print.lines[0].color)));
    all<HTMLInputElement>('[name=ballColor]').forEach((r) => (r.checked = r.value === config.ballColor));
    all<HTMLInputElement>('[name=surface]').forEach((r) => (r.checked = r.value === config.surface));
  };

  const selectZone = (id: ZoneId): void => {
    zone = id;
    error.hidden = true;
    sync();
    focusZone(id);
  };
  const edit = (patch: Partial<ZonePrint>): void => store.updateZone(zone, patch);
  // The panel styles all lines of a zone together.
  const editLines = (patch: (line: PrintLine, i: number) => Partial<PrintLine>): void =>
    edit({ lines: store.get().zones[zone].lines.map((l, i) => ({ ...l, ...patch(l, i) })) as ZonePrint['lines'] });

  lines.forEach((input) =>
    input.addEventListener('input', (event) => {
      // Rewriting the value mid-composition breaks IME input.
      if ((event as InputEvent).isComposing) return;
      const caret = input.selectionStart;
      const value = normalizeLine(input.value);
      if (input.value !== value) {
        input.value = value;
        input.setSelectionRange(caret, caret);
      }
      editLines((_, i) => ({ text: normalizeLine(lines[i]!.value) }));
    }),
  );
  lines.forEach((input) =>
    input.addEventListener('compositionend', () => input.dispatchEvent(new InputEvent('input'))),
  );
  font.addEventListener('change', () => edit({ font: font.value as FontId }));
  size.addEventListener('input', () => editLines(() => ({ fontSize: Number(size.value) })));
  color.addEventListener('input', () => editLines(() => ({ color: color.value })));
  all('[data-ink]').forEach((b) => b.addEventListener('click', () => editLines(() => ({ color: b.dataset.ink! }))));
  all('[data-zone]').forEach((b) => b.addEventListener('click', () => selectZone(b.dataset.zone as ZoneId)));
  all<HTMLInputElement>('[name=ballColor]').forEach((r) =>
    r.addEventListener('change', () => store.update({ ballColor: r.value as BallColor })),
  );
  all<HTMLInputElement>('[name=surface]').forEach((r) =>
    r.addEventListener('change', () => store.update({ surface: r.value as Surface })),
  );
  playNumber.addEventListener('input', () => {
    playNumber.value = normalizePlayNumber(playNumber.value);
    store.update({ playNumber: playNumber.value });
    if (zone !== 'nameplate') selectZone('nameplate');
  });
  find('[data-logo-remove]').addEventListener('click', () => edit({ logo: null }));
  file.addEventListener('change', async () => {
    const picked = file.files?.[0];
    const target = zone;
    if (!picked) return;
    error.hidden = true;
    try {
      store.updateZone(target, { logo: await readLogo(picked) });
    } catch (reason) {
      error.textContent = reason instanceof Error ? reason.message : 'Не удалось загрузить файл.';
      error.hidden = false;
    }
    // Lets the same file be picked again after removal.
    file.value = '';
  });
  form.addEventListener('submit', (event) => event.preventDefault());

  store.subscribe(sync);
  sync();
}
