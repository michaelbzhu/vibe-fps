import type { Timer, TimerHandle } from "./interfaces/timer";
import type { SessionService } from "./session/session-service";

/**
 * Configuration for the expiry sweep.
 */
export interface ExpirySweepConfig {
  intervalMs: number;
}

/**
 * Periodically cleans up expired sessions.
 */
export class ExpirySweep {
  private intervalHandle: TimerHandle | null = null;

  constructor(
    private sessionService: SessionService,
    private timer: Timer,
    private config: ExpirySweepConfig
  ) {}

  /**
   * Start the expiry sweep.
   */
  start(): void {
    if (this.intervalHandle !== null) return;

    this.intervalHandle = this.timer.setInterval(() => {
      const cleaned = this.sessionService.cleanupExpired();
      if (cleaned > 0) {
        console.log(`[ExpirySweep] Cleaned up ${cleaned} expired session(s)`);
      }
    }, this.config.intervalMs);

    console.log(`[ExpirySweep] Started with ${this.config.intervalMs}ms interval`);
  }

  /**
   * Stop the expiry sweep.
   */
  stop(): void {
    if (this.intervalHandle !== null) {
      this.timer.clearInterval(this.intervalHandle);
      this.intervalHandle = null;
      console.log("[ExpirySweep] Stopped");
    }
  }

  /**
   * Check if the sweep is running.
   */
  get isRunning(): boolean {
    return this.intervalHandle !== null;
  }
}
