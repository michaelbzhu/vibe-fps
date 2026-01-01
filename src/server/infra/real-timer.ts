import type { Timer, TimerHandle } from "../interfaces/timer";

/**
 * Production implementation of Timer interface.
 * Uses the native setInterval/setTimeout functions.
 */
export class RealTimer implements Timer {
  setInterval(callback: () => void, ms: number): TimerHandle {
    return setInterval(callback, ms);
  }

  clearInterval(handle: TimerHandle): void {
    clearInterval(handle as ReturnType<typeof setInterval>);
  }

  setTimeout(callback: () => void, ms: number): TimerHandle {
    return setTimeout(callback, ms);
  }

  clearTimeout(handle: TimerHandle): void {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  }
}
