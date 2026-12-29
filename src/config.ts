/** Ball configuration: plain serializable data, no rendering code. */

export const ZONE_IDS = ['standard', 'nameplate', 'northPole', 'southPole'] as const;
export type ZoneId = (typeof ZONE_IDS)[number];

export const BALL_COLORS = ['yellow', 'white'] as const;
export type BallColor = (typeof BALL_COLORS)[number];

/** Generated dimples, or the downloaded model kept for comparison. */
export const SURFACES = ['procedural', 'model'] as const;
export type Surface = (typeof SURFACES)[number];

export const FONT_IDS = ['montserrat', 'oswald', 'playfair', 'caveat'] as const;
export type FontId = (typeof FONT_IDS)[number];

export interface Logo {
  name: string;
  dataUrl: string;
}

export interface ZonePrint {
  lines: [string, string, string];
  font: FontId;
  /** Relative size, 100 matches the reference render. */
  fontSize: number;
  /** CSS hex color. */
  color: string;
  logo: Logo | null;
}

export interface BallConfig {
  ballColor: BallColor;
  surface: Surface;
  /** Printed under both pole stamps; an empty string hides it. */
  playNumber: string;
  zones: Record<ZoneId, ZonePrint>;
}

export const MAX_LINE_LENGTH = 17;
export const FONT_SIZE_RANGE = { min: 50, max: 250 } as const;

const emptyPrint = (): ZonePrint => ({
  lines: ['', '', ''],
  font: 'montserrat',
  fontSize: 100,
  color: '#000000',
  logo: null,
});

export const createDefaultConfig = (): BallConfig => ({
  ballColor: 'yellow',
  surface: 'procedural',
  playNumber: '1',
  zones: {
    standard: { ...emptyPrint(), lines: ['HELLO', '', ''] },
    nameplate: emptyPrint(),
    northPole: emptyPrint(),
    southPole: emptyPrint(),
  },
});

export const normalizeLine = (value: string): string =>
  [...value.toLocaleUpperCase()].slice(0, MAX_LINE_LENGTH).join('');

export const normalizePlayNumber = (value: string): string => value.replace(/\D/g, '').slice(0, 2);
