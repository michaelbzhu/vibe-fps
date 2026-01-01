/**
 * Opaque handle for a scheduled timer.
 */
export type TimerHandle = unknown;

/**
 * Interface for timer/interval operations.
 * Allows injection of mock implementations for testing.
 */
export interface Timer {
  /** Schedule a callback to run repeatedly at a given interval */
  setInterval(callback: () => void, ms: number): TimerHandle;
  /** Cancel a scheduled interval */
  clearInterval(handle: TimerHandle): void;
  /** Schedule a callback to run once after a delay */
  setTimeout(callback: () => void, ms: number): TimerHandle;
  /** Cancel a scheduled timeout */
  clearTimeout(handle: TimerHandle): void;
}
