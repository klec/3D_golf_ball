import type { BallConfig, ZoneId, ZonePrint } from './config';

type Listener = (next: BallConfig, previous: BallConfig) => void;

/** Holds the configuration immutably, so listeners can compare parts by reference. */
export class ConfigStore {
  private readonly listeners = new Set<Listener>();

  constructor(private config: BallConfig) {}

  get(): BallConfig {
    return this.config;
  }

  update(patch: Partial<BallConfig>): void {
    const previous = this.config;
    this.config = { ...previous, ...patch };
    this.listeners.forEach((listener) => listener(this.config, previous));
  }

  updateZone(zone: ZoneId, patch: Partial<ZonePrint>): void {
    const { zones } = this.config;
    this.update({ zones: { ...zones, [zone]: { ...zones[zone], ...patch } } });
  }

  subscribe(listener: Listener): void {
    this.listeners.add(listener);
  }
}
