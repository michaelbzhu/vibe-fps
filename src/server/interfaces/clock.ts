/**
 * Interface for time-related operations.
 * Allows injection of mock implementations for testing.
 */
export interface Clock {
  /** Returns current time in milliseconds (like Date.now()) */
  now(): number;
  /** Returns high-resolution timestamp in milliseconds (like performance.now()) */
  performanceNow(): number;
}
