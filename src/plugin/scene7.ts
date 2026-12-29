import { createLine, createPrint, normalizePlayNumber, type BallConfig, type Logo, type PrintLine, type ZoneId, type ZonePrint } from '../config';
import { loadImage } from '../print/logo';
import { loadStamp, STAMP_ANGLE } from './stamp';

/** Longest side of a logo asset on the ball, measured on Scene7 renders. */
const LOGO_ANGLE = 0.9;
/** Side of the text picture on the ball, calibrated against the store's templates. */
const TEXT_ANGLE = 1.44;
/** Letter spacing of the store's templates in twips, the same for all sizes. */
const TEXT_TRACKING = 60;
/** The store's templates flatten text and logos slightly. */
const PRINT_SCALE_Y = 0.94;
const STAMP = 'nameplate';
const TEMPLATE = /^(.*?)(Nameplate|NorthPole|SouthPole|Standard)(PNG)?$/i;
const TEMPLATE_ZONES: Record<string, ZoneId> = {
  nameplate: 'nameplate',
  northpole: 'northPole',
  southpole: 'southPole',
  standard: 'standard',
};
/** Parameter prefixes of the zones that accept text and logos. */
const PRINT_PREFIXES = { std: 'standard', north: 'northPole', south: 'southPole' } as const;

export interface Scene7Image {
  zone: ZoneId;
  /** Template prefix, the ball model. */
  model: string;
  /** Template name suffix, "PNG" or empty. */
  suffix: string;
  /** Folder URL that also holds logos and markings. */
  base: string;
  params: Map<string, string>;
}

const decode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export function parseScene7Url(source: string): Scene7Image | null {
  let url: URL;
  try {
    url = new URL(source, location.href);
  } catch {
    return null;
  }
  if (!/(^|\.)scene7\.com$/.test(url.hostname)) return null;
  const slash = url.pathname.lastIndexOf('/');
  const match = TEMPLATE.exec(decode(url.pathname.slice(slash + 1)));
  if (!match) return null;
  // Not URLSearchParams: it garbles text with a stray "%". The store writes spaces as "+".
  const params = new Map<string, string>();
  for (const pair of url.search.slice(1).split('&')) {
    const equals = pair.indexOf('=');
    if (equals > 0) params.set(decode(pair.slice(0, equals)).toLowerCase(), decode(pair.slice(equals + 1).replaceAll('+', ' ')));
  }
  return {
    zone: TEMPLATE_ZONES[match[2]!.toLowerCase()]!,
    model: match[1]!,
    suffix: match[3] ?? '',
    base: url.origin + url.pathname.slice(0, slash + 1),
    params,
  };
}

/** A trailing "\line" is a Scene7 line break, and a backslash in the text is doubled. */
const cleanText = (value: string): string => value.replace(/\\line$/, '').replace(/\\\\/g, '\\');

const readLine = (params: Map<string, string>, key: string): PrintLine => {
  const line = createLine(cleanText(params.get(`$${key}text`) ?? ''));
  const size = Number(params.get(`$${key}fontsize`));
  if (size > 0) line.fontSize = Math.min(size, 400);
  const color = params.get(`$${key}color`) ?? '';
  if (/^[0-9a-f]{6}$/i.test(color)) line.color = `#${color}`;
  return line;
};

const readImage = ({ params, base }: Scene7Image, key: string, angle?: number): Logo | null => {
  const id = params.get(key);
  if (!id || id === 'none') return null;
  const path = id.split('/').map(encodeURIComponent).join('/');
  return { name: id, url: `${base}${path}?wid=1024&hei=1024&fmt=png-alpha`, angle, scaleY: PRINT_SCALE_Y };
};

const escapeRtf = (text: string): string =>
  [...text]
    .map((char) => {
      if ('\\{}'.includes(char)) return `\\${char}`;
      // RTF takes UTF-16 units as signed 16-bit numbers, each with a stand-in character.
      return char <= '~' ? char : char.split('').map((unit) => `\\u${(unit.charCodeAt(0) << 16) >> 16}?`).join('');
    })
    .join('');

/** Text drawn by Scene7 in the store's own font, so the font never has to ship with the plugin. */
const textArtwork = ({ base, params }: Scene7Image, prefix: string, lines: PrintLine[]): Logo | null => {
  const rows = lines.map((line, i) => ({ ...line, font: params.get(`$${prefix}msg${i + 1}font`) || 'Default' })).filter((row) => row.text.trim());
  if (!rows.length) return null;
  const channels = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const fonts = rows.map((row, i) => `{\\f${i} ${row.font.replace(/[\\{};]/g, '')};}`).join('');
  const colors = rows.map((row) => channels(row.color)).map(([r, g, b]) => `\\red${r}\\green${g}\\blue${b};`).join('');
  const body = rows
    .map((row, i) => `{\\f${i}\\fs${row.fontSize * 2}\\cf${i + 1} ${escapeRtf(row.text)}${i < rows.length - 1 ? '\\line' : ''}}`)
    .join('');
  const rtf = `{\\rtf1\\ansi{\\fonttbl${fonts}}{\\colortbl;${colors}}\\vertalc\\b\\expndtw${TEXT_TRACKING}\\qc${body}}`;
  const url = `${base.slice(0, -1)}?size=1600,1600&wid=1600&hei=1600&fmt=png-alpha&textAttr=72&textPs=${encodeURIComponent(rtf)}`;
  return { name: 'text', url, angle: TEXT_ANGLE, scaleY: PRINT_SCALE_Y };
};

const stampArtwork = ({ base, model, suffix, params }: Scene7Image): Logo => {
  const extras = ['$playnumber', '$marking']
    .filter((key) => params.has(key))
    .map((key) => `&${key}=${encodeURIComponent(params.get(key)!)}`)
    .join('');
  const template = encodeURIComponent(`${model}Nameplate${suffix}`);
  return { name: STAMP, url: `${base}${template}?wid=1600&hei=1600&fmt=jpeg&qlt=92,1${extras}`, angle: STAMP_ANGLE };
};

export const loadScene7Picture = ({ name, url }: Logo): Promise<HTMLImageElement | HTMLCanvasElement> =>
  name === STAMP ? loadStamp(url) : loadImage(url);

export function toBallConfig(image: Scene7Image): BallConfig {
  const { params, model } = image;
  const zones: Record<ZoneId, ZonePrint> = {
    standard: createPrint(),
    nameplate: { ...createPrint(), marking: readImage(image, '$marking'), artwork: stampArtwork(image) },
    northPole: createPrint(),
    southPole: createPrint(),
  };
  for (const [prefix, zone] of Object.entries(PRINT_PREFIXES)) {
    const lines = [1, 2, 3].map((n) => readLine(params, `${prefix}msg${n}`)) as ZonePrint['lines'];
    zones[zone] = {
      ...createPrint(),
      lines,
      artwork: textArtwork(image, prefix, lines),
      logo: readImage(image, `$${prefix}logoimage`, LOGO_ANGLE),
    };
  }
  return {
    ballColor: /yellow/i.test(model) ? 'yellow' : 'white',
    // "1-2023_prov1yellow": the number, then the ball model.
    playNumber: normalizePlayNumber((params.get('$playnumber') ?? '').split('-')[0]!),
    playNumberColor: /leftdash/i.test(model) ? '#c8102e' : '#000000',
    zones,
  };
}
