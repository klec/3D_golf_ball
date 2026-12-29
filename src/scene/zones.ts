import { Vector3 } from 'three';
import { ZONE_IDS, type ZoneId } from '../config';

export interface ZoneFrame {
  /** Unit direction from the ball center to the zone center. */
  normal: Vector3;
  /** Text baseline direction, left to right for the viewer. */
  right: Vector3;
  up: Vector3;
}

const frame = (normal: Vector3, up: Vector3): ZoneFrame => ({
  normal,
  up,
  // up x normal points to the viewer's right, which keeps the print unmirrored.
  right: new Vector3().crossVectors(up, normal),
});

/**
 * Layout of a real ball: two nameplates on opposite sides, and between them, around
 * the equator, the standard zone with the poles 90 degrees to its right and left.
 */
export const ZONE_FRAMES: Record<ZoneId, ZoneFrame> = {
  standard: frame(new Vector3(0, 0, 1), new Vector3(0, 1, 0)),
  nameplate: frame(new Vector3(0, 1, 0), new Vector3(1, 0, 0)),
  northPole: frame(new Vector3(1, 0, 0), new Vector3(0, 1, 0)),
  southPole: frame(new Vector3(-1, 0, 0), new Vector3(0, 1, 0)),
};

/** Everything that gets printed; the second nameplate repeats the first one. */
export const PRINT_FRAMES: { zone: ZoneId; frame: ZoneFrame }[] = [
  ...ZONE_IDS.map((zone) => ({ zone, frame: ZONE_FRAMES[zone] })),
  { zone: 'nameplate', frame: frame(new Vector3(0, -1, 0), new Vector3(1, 0, 0)) },
];
