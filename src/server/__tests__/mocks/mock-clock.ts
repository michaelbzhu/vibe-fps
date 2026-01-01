import type { Clock } from "../../interfaces/clock";

/**
 * Mock implementation of Clock for testing.
 * Allows manual control of time.
 */
export class MockClock implements Clock {
  private _time = 0;
  private _performanceTime = 0;

  now(): number {
    return this._time;
  }

  performanceNow(): number {
    return this._performanceTime;
  }

  /**
   * Set the current time.
   */
  setTime(time: number): void {
    this._time = time;
  }

  /**
   * Advance time by a given amount.
   */
  advance(ms: number): void {
    this._time += ms;
    this._performanceTime += ms;
  }

  /**
   * Set the performance time.
   */
  setPerformanceTime(time: number): void {
    this._performanceTime = time;
  }

  /**
   * Reset both clocks to 0.
   */
  reset(): void {
    this._time = 0;
    this._performanceTime = 0;
  }
}
