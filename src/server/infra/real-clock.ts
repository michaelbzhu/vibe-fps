import type { Clock } from "../interfaces/clock";

/**
 * Production implementation of Clock interface.
 * Uses the system clock.
 */
export class RealClock implements Clock {
  now(): number {
    return Date.now();
  }

  performanceNow(): number {
    return performance.now();
  }
}
