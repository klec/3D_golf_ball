import { createLine, createPrint, normalizePlayNumber, type BallConfig, type Logo, type PrintLine, type ZoneId, type ZonePrint } from '../config';

/** Longest side of a logo asset on the ball, measured on Scene7 renders. */
const LOGO_ANGLE = 0.9;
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
  return { name: id, url: `${base}${path}?wid=1024&hei=1024&fmt=png-alpha`, angle };
};

export function toBallConfig(image: Scene7Image): BallConfig {
  const { params, model } = image;
  const zones: Record<ZoneId, ZonePrint> = {
    standard: createPrint(),
    nameplate: { ...createPrint(), marking: readImage(image, '$marking') },
    northPole: createPrint(),
    southPole: createPrint(),
  };
  for (const [prefix, zone] of Object.entries(PRINT_PREFIXES)) {
    zones[zone] = {
      ...createPrint(),
      lines: [1, 2, 3].map((n) => readLine(params, `${prefix}msg${n}`)) as ZonePrint['lines'],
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
