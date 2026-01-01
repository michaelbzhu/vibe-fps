import type { Timer, TimerHandle } from "../../interfaces/timer";

interface ScheduledCallback {
  id: number;
  callback: () => void;
  intervalMs: number;
  nextTriggerAt: number;
  isInterval: boolean;
}

/**
 * Mock implementation of Timer for testing.
 * Allows manual triggering of timers.
 */
export class MockTimer implements Timer {
  private nextId = 1;
  private scheduled = new Map<number, ScheduledCallback>();
  private currentTime = 0;

  setInterval(callback: () => void, ms: number): TimerHandle {
    const id = this.nextId++;
    this.scheduled.set(id, {
      id,
      callback,
      intervalMs: ms,
      nextTriggerAt: this.currentTime + ms,
      isInterval: true,
    });
    return id;
  }

  clearInterval(handle: TimerHandle): void {
    this.scheduled.delete(handle as number);
  }

  setTimeout(callback: () => void, ms: number): TimerHandle {
    const id = this.nextId++;
    this.scheduled.set(id, {
      id,
      callback,
      intervalMs: ms,
      nextTriggerAt: this.currentTime + ms,
      isInterval: false,
    });
    return id;
  }

  clearTimeout(handle: TimerHandle): void {
    this.scheduled.delete(handle as number);
  }

  /**
   * Advance time and trigger any due callbacks.
   */
  advance(ms: number): void {
    const targetTime = this.currentTime + ms;

    // Process in time order
    while (this.currentTime < targetTime) {
      // Find next callback to trigger
      let nextCallback: ScheduledCallback | null = null;
      for (const cb of this.scheduled.values()) {
        if (
          cb.nextTriggerAt <= targetTime &&
          (!nextCallback || cb.nextTriggerAt < nextCallback.nextTriggerAt)
        ) {
          nextCallback = cb;
        }
      }

      if (!nextCallback || nextCallback.nextTriggerAt > targetTime) {
        this.currentTime = targetTime;
        break;
      }

      // Advance to callback time
      this.currentTime = nextCallback.nextTriggerAt;

      // Execute callback
      nextCallback.callback();

      // Reschedule or remove
      if (nextCallback.isInterval) {
        nextCallback.nextTriggerAt += nextCallback.intervalMs;
      } else {
        this.scheduled.delete(nextCallback.id);
      }
    }
  }

  /**
   * Trigger all pending interval callbacks once.
   */
  tick(): void {
    const callbacks = [...this.scheduled.values()].filter((cb) => cb.isInterval);
    for (const cb of callbacks) {
      cb.callback();
    }
  }

  /**
   * Get the number of scheduled timers.
   */
  get pendingCount(): number {
    return this.scheduled.size;
  }

  /**
   * Clear all scheduled timers.
   */
  reset(): void {
    this.scheduled.clear();
    this.currentTime = 0;
    this.nextId = 1;
  }
}
