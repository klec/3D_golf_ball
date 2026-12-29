import '@fontsource/montserrat/600.css';
import '@fontsource/oswald/500.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/caveat/700.css';
import type { FontId } from '../config';

export const FONTS: Record<FontId, { label: string; family: string; weight: number }> = {
  montserrat: { label: 'Montserrat', family: 'Montserrat', weight: 600 },
  oswald: { label: 'Oswald', family: 'Oswald', weight: 500 },
  playfair: { label: 'Playfair Display', family: 'Playfair Display', weight: 700 },
  caveat: { label: 'Caveat', family: 'Caveat', weight: 700 },
};

export const cssFont = (id: FontId, px: number): string =>
  `${FONTS[id].weight} ${px}px "${FONTS[id].family}", sans-serif`;

/** Canvas does not trigger web font loading; the text selects the needed subset. */
export const loadFont = (id: FontId, text: string): Promise<unknown> =>
  document.fonts.load(cssFont(id, 64), text || 'A');
