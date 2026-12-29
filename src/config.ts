/** Ball configuration: plain serializable data, no rendering code. */

export const ZONE_IDS = ['standard', 'nameplate', 'northPole', 'southPole'] as const;
export type ZoneId = (typeof ZONE_IDS)[number];

export const BALL_COLORS = ['yellow', 'white'] as const;
export type BallColor = (typeof BALL_COLORS)[number];

export const FONT_IDS = ['montserrat', 'oswald', 'playfair', 'caveat'] as const;
export type FontId = (typeof FONT_IDS)[number];

export interface Logo {
  name: string;
  url: string;
  /** Longest side on the ball in radians; omitted for the default size. */
  angle?: number;
  /** Vertical scale, 1 when omitted. */
  scaleY?: number;
}

export interface PrintLine {
  text: string;
  /** Relative size, 100 matches the reference render. */
  fontSize: number;
  /** CSS hex color. */
  color: string;
}

export interface ZonePrint {
  lines: [PrintLine, PrintLine, PrintLine];
  font: FontId;
  logo: Logo | null;
  /** Small mark beside the nameplate; other zones ignore it. */
  marking: Logo | null;
  /**
   * Ready-made picture of the print. Once loaded it replaces the lines, and on the
   * nameplate also the placeholder, number and marking, which remain as a fallback.
   */
  artwork: Logo | null;
}

export interface BallConfig {
  ballColor: BallColor;
  /** Printed under both nameplates; an empty string hides it. */
  playNumber: string;
  playNumberColor: string;
  zones: Record<ZoneId, ZonePrint>;
}

export const MAX_LINE_LENGTH = 17;
export const FONT_SIZE_RANGE = { min: 50, max: 250 } as const;

export const createLine = (text = ''): PrintLine => ({ text, fontSize: 100, color: '#000000' });

export const createPrint = (text = ''): ZonePrint => ({
  lines: [createLine(text), createLine(), createLine()],
  font: 'montserrat',
  logo: null,
  marking: null,
  artwork: null,
});

export const createDefaultConfig = (): BallConfig => ({
  ballColor: 'yellow',
  playNumber: '1',
  playNumberColor: '#000000',
  zones: {
    standard: createPrint('HELLO'),
    nameplate: createPrint(),
    northPole: createPrint(),
    southPole: createPrint(),
  },
});

export const normalizeLine = (value: string): string =>
  [...value.toLocaleUpperCase()].slice(0, MAX_LINE_LENGTH).join('');

export const normalizePlayNumber = (value: string): string => value.replace(/\D/g, '').slice(0, 2);
