import type { Clock } from "../interfaces/clock";
import type { Timer, TimerHandle } from "../interfaces/timer";
import type { GameInstanceNew } from "./game-instance";

/**
 * Configuration for the game loop.
 */
export interface GameLoopConfig {
  /** Tick interval in milliseconds */
  tickMs: number;
  /** Warn if tick exceeds this threshold (ms) */
  warnThresholdMs: number;
}

/**
 * Result from a tick execution.
 */
export interface TickResult {
  /** Whether the game loop should stop after this tick */
  shouldStop: boolean;
  /** Optional reason for stopping */
  stopReason?: string;
}

/**
 * Callback type for tick execution.
 */
export type TickCallback = (instance: GameInstanceNew, now: number, dt: number) => TickResult;

/**
 * Orchestrates game tick execution, separated from game state.
 * Handles timing, performance monitoring, and lifecycle.
 */
export class GameLoop {
  private intervalHandle: TimerHandle | null = null;

  constructor(
    private timer: Timer,
    private clock: Clock,
    private config: GameLoopConfig,
    private onTick: TickCallback
  ) {}

  /**
   * Start the game loop for an instance.
   * Returns false if already running.
   */
  start(instance: GameInstanceNew): boolean {
    if (this.intervalHandle !== null) {
      return false;
    }

    const dt = this.config.tickMs / 1000;

    this.intervalHandle = this.timer.setInterval(() => {
      const tickStart = this.clock.performanceNow();
      const now = this.clock.now();

      const result = this.onTick(instance, now, dt);

      const tickDuration = this.clock.performanceNow() - tickStart;
      if (tickDuration > this.config.warnThresholdMs) {
        console.warn(
          `[GameLoop] Tick ${instance.tickNumber} took ${tickDuration.toFixed(2)}ms (>${this.config.warnThresholdMs.toFixed(2)}ms threshold)`
        );
      }

      if (result.shouldStop) {
        this.stop();
        if (result.stopReason) {
          console.log(`[GameLoop] Stopped: ${result.stopReason}`);
        }
      }
    }, this.config.tickMs);

    return true;
  }

  /**
   * Stop the game loop.
   */
  stop(): void {
    if (this.intervalHandle !== null) {
      this.timer.clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  /**
   * Check if the loop is currently running.
   */
  get isRunning(): boolean {
    return this.intervalHandle !== null;
  }
}
