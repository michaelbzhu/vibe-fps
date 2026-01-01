import { seqGreaterThan, vec3Copy } from "../../shared/math";
import { createPlayerState } from "../../shared/physics";
import type { GameEvent, HistoryEntry, InputFrame, Player, PlayerState } from "../../shared/types";
import { CircularBuffer } from "./circular-buffer";

/**
 * Configuration for a game instance.
 */
export interface GameInstanceConfig {
  scoreLimit: number;
  respawnDelayMs: number;
  historyCapacity: number;
  historyDurationMs: number;
}

/**
 * Pure game state container.
 * No I/O, no timers - just state and state transitions.
 * All time-dependent operations take time as a parameter.
 */
export class GameInstanceNew {
  readonly matchId: string;
  readonly sessionId: string;
  readonly players: readonly [Player, Player];
  readonly config: GameInstanceConfig;

  private _playerStates: [PlayerState, PlayerState];
  private _tickNumber = 0;
  private _startTime: number;
  private _lastDeathTime: number | null = null;
  private _respawnScheduled = false;
  private _inputQueues: [InputFrame[], InputFrame[]] = [[], []];
  private _lastAckedSeq: [number, number] = [0, 0];
  private _stateHistory: CircularBuffer<HistoryEntry>;
  private _eventQueue: GameEvent[] = [];
  private _eventSeq = 0;
  private _lastFireTime = new Map<0 | 1, number>();
  private _reloadStartTime = new Map<0 | 1, number>();

  constructor(
    matchId: string,
    sessionId: string,
    players: [Player, Player],
    startTime: number,
    config: GameInstanceConfig
  ) {
    this.matchId = matchId;
    this.sessionId = sessionId;
    this.players = players;
    this.config = config;
    this._startTime = startTime;
    this._playerStates = [createPlayerState(0), createPlayerState(1)];
    this._stateHistory = new CircularBuffer(config.historyCapacity);
  }

  // ===== Getters =====

  get tickNumber(): number {
    return this._tickNumber;
  }

  get startTime(): number {
    return this._startTime;
  }

  get playerStates(): readonly [PlayerState, PlayerState] {
    return this._playerStates;
  }

  get lastDeathTime(): number | null {
    return this._lastDeathTime;
  }

  get respawnScheduled(): boolean {
    return this._respawnScheduled;
  }

  get eventSeq(): number {
    return this._eventSeq;
  }

  // ===== Player Queries =====

  /**
   * Get the slot (0 or 1) for a player ID.
   */
  getSlotForPlayer(playerId: string): 0 | 1 | undefined {
    const idx = this.players.findIndex((p) => p.playerId === playerId);
    return idx === -1 ? undefined : (idx as 0 | 1);
  }

  /**
   * Get the player state for a slot.
   */
  getPlayerState(slot: 0 | 1): PlayerState {
    return this._playerStates[slot];
  }

  /**
   * Get the last processed sequence number for a slot.
   */
  getLastAckedSeq(slot: 0 | 1): number {
    return this._lastAckedSeq[slot];
  }

  // ===== State History =====

  /**
   * Get historical state closest to the target time.
   */
  getHistoricalState(targetTimeMs: number): HistoryEntry | undefined {
    return this._stateHistory.findClosest((entry) => Math.abs(entry.timestampMs - targetTimeMs));
  }

  /**
   * Save current state to history.
   */
  saveToHistory(timestampMs: number): void {
    this._stateHistory.push({
      tick: this._tickNumber,
      timestampMs,
      players: [
        this.copyPlayerState(this._playerStates[0]),
        this.copyPlayerState(this._playerStates[1]),
      ],
    });
  }

  /**
   * Remove history entries older than cutoff time.
   */
  pruneHistory(cutoffMs: number): number {
    return this._stateHistory.removeWhile((entry) => entry.timestampMs < cutoffMs);
  }

  // ===== Input Queue Management =====

  /**
   * Queue input frames for a player slot.
   * Filters out already-processed frames and maintains order.
   */
  queueInput(slot: 0 | 1, frames: InputFrame[]): void {
    const lastSeq = this._lastAckedSeq[slot];

    for (const frame of frames) {
      if (seqGreaterThan(frame.seq, lastSeq)) {
        this._inputQueues[slot].push(frame);
      }
    }

    // Sort by sequence number (insertion sort since usually in order)
    this._inputQueues[slot].sort((a, b) => {
      if (seqGreaterThan(a.seq, b.seq)) return 1;
      if (seqGreaterThan(b.seq, a.seq)) return -1;
      return 0;
    });
  }

  /**
   * Consume and clear all queued inputs for a slot.
   */
  consumeInputs(slot: 0 | 1): InputFrame[] {
    const inputs = this._inputQueues[slot];
    this._inputQueues[slot] = [];
    return inputs;
  }

  /**
   * Update the last processed sequence number for a slot.
   */
  setLastAckedSeq(slot: 0 | 1, seq: number): void {
    this._lastAckedSeq[slot] = seq;
  }

  // ===== Weapon State =====

  /**
   * Get the last fire time for a slot.
   */
  getLastFireTime(slot: 0 | 1): number {
    return this._lastFireTime.get(slot) ?? 0;
  }

  /**
   * Set the last fire time for a slot.
   */
  setLastFireTime(slot: 0 | 1, time: number): void {
    this._lastFireTime.set(slot, time);
  }

  /**
   * Get the reload start time for a slot.
   */
  getReloadStartTime(slot: 0 | 1): number | undefined {
    return this._reloadStartTime.get(slot);
  }

  /**
   * Set the reload start time for a slot.
   */
  setReloadStartTime(slot: 0 | 1, time: number): void {
    this._reloadStartTime.set(slot, time);
  }

  /**
   * Clear the reload start time for a slot.
   */
  clearReloadStartTime(slot: 0 | 1): void {
    this._reloadStartTime.delete(slot);
  }

  // ===== Tick & State Mutations =====

  /**
   * Increment the tick counter.
   */
  incrementTick(): void {
    this._tickNumber++;
  }

  /**
   * Record a death.
   */
  recordDeath(deathTimeMs: number): void {
    this._lastDeathTime = deathTimeMs;
    this._respawnScheduled = false;
  }

  /**
   * Mark respawn as complete.
   */
  clearDeath(): void {
    this._lastDeathTime = null;
  }

  /**
   * Check if respawn should happen.
   */
  shouldRespawn(now: number, respawnDelayMs: number): boolean {
    return (
      this._lastDeathTime !== null &&
      !this._respawnScheduled &&
      now - this._lastDeathTime >= respawnDelayMs
    );
  }

  // ===== Event Queue =====

  /**
   * Queue an event for broadcast.
   */
  queueEvent(event: GameEvent): number {
    this._eventQueue.push(event);
    return this._eventSeq++;
  }

  /**
   * Consume and clear all queued events.
   */
  consumeEvents(): GameEvent[] {
    const events = this._eventQueue;
    this._eventQueue = [];
    return events;
  }

  // ===== Winner Check =====

  /**
   * Check if a player has reached the score limit.
   * Returns the winning slot or undefined.
   */
  checkWinner(): 0 | 1 | undefined {
    for (const slot of [0, 1] as const) {
      if (this._playerStates[slot].kills >= this.config.scoreLimit) {
        return slot;
      }
    }
    return undefined;
  }

  // ===== Utility =====

  /**
   * Deep copy a player state.
   */
  private copyPlayerState(state: PlayerState): PlayerState {
    return {
      pos: vec3Copy(state.pos),
      vel: vec3Copy(state.vel),
      yaw: state.yaw,
      pitch: state.pitch,
      health: state.health,
      lifeState: state.lifeState,
      weapon: state.weapon,
      ammo: [state.ammo[0] ?? 0, state.ammo[1] ?? 0, state.ammo[2] ?? 0],
      isReloading: state.isReloading,
      isGrounded: state.isGrounded,
      kills: state.kills,
      deaths: state.deaths,
      mode: state.mode,
      modeTime: state.modeTime,
      stamina: state.stamina,
      jumpCount: state.jumpCount,
    };
  }
}
