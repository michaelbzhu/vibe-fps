import {
  BTN_SHOOT,
  END_FORFEIT,
  END_SCORE_LIMIT,
  INTERPOLATION_DELAY_MS,
  LIFE_ALIVE,
  PLAYER_HEIGHT,
  RESPAWN_DELAY_MS,
  SCORE_LIMIT,
  STATE_HISTORY_DURATION_MS,
} from "../../shared/constants";
import {
  applyInput,
  getSpawnPoint,
  raycastWorld,
  resetToSpawn,
  resolvePlayerCollision,
  simulateStep,
} from "../../shared/physics";
import { encodeEvent, encodeSnapshot } from "../../shared/protocol";
import type { GameEvent, InputFrame, Player, Session, Snapshot } from "../../shared/types";
import {
  WEAPON_DAMAGE,
  WEAPON_FIRE_RATE_MS,
  WEAPON_MAX_AMMO,
  WEAPON_PELLETS,
  WEAPON_RANGE,
  WEAPON_RELOAD_TIME_MS,
  WEAPON_SPREAD,
} from "../../shared/weapons";
import type { IEventBus } from "../events/event-bus";
import type { Clock } from "../interfaces/clock";
import type { IdGenerator } from "../interfaces/id-generator";
import type { Timer } from "../interfaces/timer";
import type { GameError } from "../types/errors";
import { Err, Ok, type Result } from "../types/result";
import { CombatSystem } from "./combat-system";
import { type GameInstanceConfig, GameInstanceNew } from "./game-instance";
import { GameLoop, type GameLoopConfig, type TickResult } from "./game-loop";

/**
 * Configuration for the game service.
 */
export interface GameServiceConfig {
  instance: GameInstanceConfig;
  loop: GameLoopConfig;
}

/**
 * Pending game start state.
 */
interface PendingStart {
  instance: GameInstanceNew;
  playersReady: Set<string>;
}

/**
 * Send callback type for sending data to players.
 */
export type SendCallback = (playerId: string, data: ArrayBuffer, reliable: boolean) => void;

/**
 * Coordinates game lifecycle, including:
 * - Creating game instances
 * - Waiting for RTC ready signals
 * - Running game loops
 * - Processing inputs and shots
 * - Broadcasting snapshots and events
 */
export class GameService {
  private instances = new Map<string, GameInstanceNew>();
  private loops = new Map<string, GameLoop>();
  private pendingStarts = new Map<string, PendingStart>();
  private rttEstimates = new Map<string, number>();
  private sendCallback: SendCallback | null = null;
  private combatSystem = new CombatSystem();

  constructor(
    private eventBus: IEventBus,
    private timer: Timer,
    private clock: Clock,
    private idGenerator: IdGenerator,
    private config: GameServiceConfig
  ) {
    // Listen for RTC ready events
    this.eventBus.on("rtc:player_ready", (event) => {
      this.onPlayerReady(event.sessionId, event.playerId);
    });

    this.eventBus.on("rtc:player_disconnected", (event) => {
      this.handleDisconnect(event.playerId, event.sessionId);
    });

    this.eventBus.on("rtc:rtt_updated", (event) => {
      this.updateRttEstimate(event.playerId, event.rttMs);
    });
  }

  /**
   * Set the callback for sending data to players.
   */
  setSendCallback(callback: SendCallback): void {
    this.sendCallback = callback;
  }

  /**
   * Create a new game instance for a session.
   */
  createGame(
    session: Session,
    hostPlayer: Player,
    guestPlayer: Player
  ): Result<GameInstanceNew, GameError> {
    if (session.state !== "ready") {
      return Err({
        code: "SESSION_NOT_READY",
        message: "Session must be in ready state to start game",
      });
    }

    const existingInstance = this.getInstanceBySession(session.sessionId);
    if (existingInstance) {
      return Err({
        code: "GAME_ALREADY_EXISTS",
        message: "Game already exists for this session",
      });
    }

    const matchId = this.idGenerator.uuid();
    const instance = new GameInstanceNew(
      matchId,
      session.sessionId,
      [hostPlayer, guestPlayer],
      this.clock.now(),
      this.config.instance
    );

    this.instances.set(matchId, instance);
    this.pendingStarts.set(session.sessionId, {
      instance,
      playersReady: new Set(),
    });

    this.eventBus.emit({
      type: "game:starting",
      sessionId: session.sessionId,
      matchId,
    });

    console.log(
      `[Game] Created match ${matchId} for session ${session.sessionId}, waiting for RTC connections`
    );

    return Ok(instance);
  }

  /**
   * Get a game instance by session ID.
   */
  getInstanceBySession(sessionId: string): GameInstanceNew | undefined {
    for (const instance of this.instances.values()) {
      if (instance.sessionId === sessionId) {
        return instance;
      }
    }
    return undefined;
  }

  /**
   * Get a game instance by match ID.
   */
  getInstanceByMatchId(matchId: string): GameInstanceNew | undefined {
    return this.instances.get(matchId);
  }

  /**
   * Process incoming input from a player.
   */
  processInput(matchId: string, playerId: string, frames: InputFrame[]): void {
    const instance = this.instances.get(matchId);
    if (!instance) return;

    const slot = instance.getSlotForPlayer(playerId);
    if (slot === undefined) return;

    instance.queueInput(slot, frames);
  }

  /**
   * Update RTT estimate for a player.
   */
  updateRttEstimate(playerId: string, rttMs: number): void {
    const current = this.rttEstimates.get(playerId) ?? rttMs;
    const alpha = 0.2;
    this.rttEstimates.set(playerId, current * (1 - alpha) + rttMs * alpha);
  }

  /**
   * Stop a game instance.
   */
  stopGame(matchId: string): void {
    const loop = this.loops.get(matchId);
    if (loop) {
      loop.stop();
      this.loops.delete(matchId);
    }

    const instance = this.instances.get(matchId);
    if (instance) {
      this.instances.delete(matchId);
      this.pendingStarts.delete(instance.sessionId);
    }

    console.log(`[Game] Stopped match ${matchId}`);
  }

  /**
   * Called when a player's RTC connection is ready.
   */
  private onPlayerReady(sessionId: string, playerId: string): void {
    const pending = this.pendingStarts.get(sessionId);
    if (!pending) return;

    pending.playersReady.add(playerId);
    console.log(`[Game] Player ${playerId} RTC ready (${pending.playersReady.size}/2)`);

    const allReady = pending.instance.players.every((p) => pending.playersReady.has(p.playerId));

    if (allReady) {
      console.log(`[Game] Both players ready, starting game`);
      this.pendingStarts.delete(sessionId);
      this.startGameLoop(pending.instance);
    }
  }

  /**
   * Handle player disconnect during game.
   */
  private handleDisconnect(playerId: string, sessionId: string): void {
    const instance = this.getInstanceBySession(sessionId);
    if (!instance) return;

    const slot = instance.getSlotForPlayer(playerId);
    if (slot === undefined) return;

    // End game with forfeit
    this.endGame(instance, slot === 0 ? 1 : 0, END_FORFEIT);
  }

  /**
   * Start the game loop for an instance.
   */
  private startGameLoop(instance: GameInstanceNew): void {
    const loop = new GameLoop(this.timer, this.clock, this.config.loop, (inst, now, dt) =>
      this.executeTick(inst, now, dt)
    );

    this.loops.set(instance.matchId, loop);
    loop.start(instance);

    // Send game_start events
    this.sendGameStartEvents(instance);

    this.eventBus.emit({
      type: "game:started",
      matchId: instance.matchId,
    });

    console.log(`[Game] Started match ${instance.matchId} for session ${instance.sessionId}`);
  }

  /**
   * Send game_start events to both players.
   */
  private sendGameStartEvents(instance: GameInstanceNew): void {
    const serverTimeMs = this.clock.now();
    const spawns: [
      { pos: { x: number; y: number; z: number }; yaw: number },
      { pos: { x: number; y: number; z: number }; yaw: number },
    ] = [getSpawnPoint(0), getSpawnPoint(1)];

    for (const slot of [0, 1] as const) {
      const event: GameEvent = {
        type: "game_start",
        yourSlot: slot,
        scoreLimit: SCORE_LIMIT,
        respawnDelayMs: RESPAWN_DELAY_MS,
        interpolationDelayMs: INTERPOLATION_DELAY_MS,
        stateHistoryMs: STATE_HISTORY_DURATION_MS,
        serverTimeMs,
        spawns,
      };

      this.sendEventToPlayer(instance, slot, event);
    }
  }

  /**
   * Execute a single game tick.
   */
  private executeTick(instance: GameInstanceNew, now: number, dt: number): TickResult {
    instance.incrementTick();

    // Process inputs for each player
    for (const slot of [0, 1] as const) {
      this.processPlayerInputs(instance, slot, now, dt);
    }

    // Run physics simulation
    for (const slot of [0, 1] as const) {
      simulateStep(instance.getPlayerState(slot), dt);
    }

    // Resolve player-player collisions
    resolvePlayerCollision(instance.getPlayerState(0), instance.getPlayerState(1));

    // Handle respawn
    if (instance.shouldRespawn(now, RESPAWN_DELAY_MS)) {
      resetToSpawn(instance.getPlayerState(0), 0);
      resetToSpawn(instance.getPlayerState(1), 1);
      instance.clearDeath();
      this.broadcastEvent(instance, { type: "respawn", serverTimeMs: now });
    }

    // Check win condition
    const winner = instance.checkWinner();
    if (winner !== undefined) {
      this.endGame(instance, winner, END_SCORE_LIMIT);
      return { shouldStop: true, stopReason: "score_limit" };
    }

    // Save to state history
    instance.saveToHistory(now);
    instance.pruneHistory(now - STATE_HISTORY_DURATION_MS);

    // Broadcast snapshots
    this.broadcastSnapshots(instance, now);

    // Emit tick event
    this.eventBus.emit({
      type: "game:tick",
      matchId: instance.matchId,
      tickNumber: instance.tickNumber,
    });

    return { shouldStop: false };
  }

  /**
   * Process inputs for a player slot.
   */
  private processPlayerInputs(
    instance: GameInstanceNew,
    slot: 0 | 1,
    now: number,
    dt: number
  ): void {
    const inputs = instance.consumeInputs(slot);
    const state = instance.getPlayerState(slot);

    for (const frame of inputs) {
      // Apply movement input
      applyInput(state, frame.buttons, frame.yaw, frame.pitch, dt);

      // Handle weapon switch
      if (state.weapon !== frame.weapon) {
        state.weapon = frame.weapon;
        state.isReloading = false;
        instance.clearReloadStartTime(slot);
      }

      // Handle reloading
      if (state.isReloading) {
        const start = instance.getReloadStartTime(slot) ?? 0;
        const reloadTime = WEAPON_RELOAD_TIME_MS[state.weapon];
        if (now - start >= reloadTime) {
          state.isReloading = false;
          state.ammo[state.weapon] = WEAPON_MAX_AMMO[state.weapon];
          instance.clearReloadStartTime(slot);
        }
      }

      // Handle shooting
      if (frame.buttons & BTN_SHOOT && state.lifeState === LIFE_ALIVE && !state.isReloading) {
        const weaponIdx = state.weapon;
        if (state.ammo[weaponIdx] > 0) {
          const lastFire = instance.getLastFireTime(slot);
          const fireRate = WEAPON_FIRE_RATE_MS[weaponIdx];

          if (now - lastFire >= fireRate) {
            instance.setLastFireTime(slot, now);
            state.ammo[weaponIdx]--;
            this.processShot(instance, slot, frame, now);

            // Auto-reload if empty
            if (state.ammo[weaponIdx] <= 0) {
              state.isReloading = true;
              instance.setReloadStartTime(slot, now);
            }
          }
        } else {
          // Auto-reload on empty
          state.isReloading = true;
          instance.setReloadStartTime(slot, now);
        }
      }

      instance.setLastAckedSeq(slot, frame.seq);
    }
  }

  /**
   * Process a shot with lag compensation.
   */
  private processShot(
    instance: GameInstanceNew,
    shooterSlot: 0 | 1,
    input: InputFrame,
    now: number
  ): void {
    const shooter = instance.getPlayerState(shooterSlot);
    const targetSlot: 0 | 1 = shooterSlot === 0 ? 1 : 0;

    // Calculate common origin from shooter's view
    const eyeHeight = PLAYER_HEIGHT * 0.85;
    const origin = {
      x: shooter.pos.x,
      y: shooter.pos.y + eyeHeight,
      z: shooter.pos.z,
    };

    const weaponIdx = shooter.weapon;
    const pellets = WEAPON_PELLETS[weaponIdx];
    const spread = WEAPON_SPREAD[weaponIdx];
    const range = WEAPON_RANGE[weaponIdx];
    const damage = WEAPON_DAMAGE[weaponIdx];

    // Lag compensation: find historical state
    const playerId = instance.players[shooterSlot].playerId;
    const rtt = this.rttEstimates.get(playerId) ?? 100;
    const viewTime = input.clientTimeMs - rtt / 2 - INTERPOLATION_DELAY_MS;
    const historical = instance.getHistoricalState(viewTime);

    const currentTarget = instance.getPlayerState(targetSlot);
    const historicalTarget = historical?.players[targetSlot] ?? currentTarget;

    for (let i = 0; i < pellets; i++) {
      // Apply spread
      const spreadYaw = (Math.random() - 0.5) * spread;
      const spreadPitch = (Math.random() - 0.5) * spread;

      const yaw = shooter.yaw + spreadYaw;
      const pitch = shooter.pitch + spreadPitch;

      const direction = {
        x: Math.cos(pitch) * Math.cos(yaw),
        y: Math.sin(pitch),
        z: Math.cos(pitch) * Math.sin(yaw),
      };

      const result = this.combatSystem.processShot(
        origin,
        direction,
        shooter,
        currentTarget,
        historicalTarget,
        targetSlot,
        damage,
        range
      );

      // Calculate hit distance for bullet trail (raycast against world)
      const worldHit = raycastWorld(origin, direction, range);
      const hitDistance = worldHit.hit ? worldHit.distance : range;

      // Broadcast shot event (always, for bullet trail visualization)
      this.broadcastEvent(instance, {
        type: "shot",
        shooterSlot,
        origin,
        direction,
        hitDistance,
        serverTimeMs: now,
      });

      if (result) {
        // Broadcast damage event
        this.broadcastEvent(instance, {
          type: "damage",
          targetSlot,
          fromSlot: shooterSlot,
          amount: result.damage,
          bodyPart: 0,
          remainingHealth: currentTarget.health,
          serverTimeMs: now,
        });

        if (result.killed) {
          instance.recordDeath(now);
          this.broadcastEvent(instance, {
            type: "kill",
            killerSlot: shooterSlot,
            targetSlot,
            serverTimeMs: now,
          });
          // Stop processing pellets if target is already dead
          break;
        }
      }
    }
  }

  /**
   * Broadcast snapshots to all players.
   */
  private broadcastSnapshots(instance: GameInstanceNew, now: number): void {
    for (const slot of [0, 1] as const) {
      const snapshot: Snapshot = {
        serverTick: instance.tickNumber,
        serverTimeMs: now,
        lastAckedSeq: instance.getLastAckedSeq(slot),
        localSlot: slot,
        players: [instance.getPlayerState(0), instance.getPlayerState(1)],
      };

      const data = encodeSnapshot(snapshot);
      const playerId = instance.players[slot].playerId;

      this.sendToPlayer(playerId, data, false);
    }
  }

  /**
   * Send an event to a specific player.
   */
  private sendEventToPlayer(instance: GameInstanceNew, slot: 0 | 1, event: GameEvent): void {
    const seq = instance.queueEvent(event);
    const data = encodeEvent(event, seq);
    const playerId = instance.players[slot].playerId;

    this.sendToPlayer(playerId, data, true);
  }

  /**
   * Broadcast an event to all players.
   */
  private broadcastEvent(instance: GameInstanceNew, event: GameEvent): void {
    const seq = instance.queueEvent(event);
    const data = encodeEvent(event, seq);

    for (const player of instance.players) {
      this.sendToPlayer(player.playerId, data, true);
    }
  }

  /**
   * Send data to a player.
   */
  private sendToPlayer(playerId: string, data: ArrayBuffer, reliable: boolean): void {
    if (this.sendCallback) {
      this.sendCallback(playerId, data, reliable);
    }
  }

  /**
   * End the game.
   */
  private endGame(instance: GameInstanceNew, winnerSlot: 0 | 1, reason: number): void {
    const now = this.clock.now();
    const durationMs = now - instance.startTime;

    this.broadcastEvent(instance, {
      type: "game_end",
      winnerSlot,
      endReason: reason,
      finalKills: [instance.getPlayerState(0).kills, instance.getPlayerState(1).kills],
      durationMs,
      serverTimeMs: now,
    });

    const endReason =
      reason === END_SCORE_LIMIT ? "score_limit" : reason === END_FORFEIT ? "forfeit" : "error";

    this.eventBus.emit({
      type: "game:ended",
      matchId: instance.matchId,
      sessionId: instance.sessionId,
      winnerSlot,
      reason: endReason,
    });

    this.stopGame(instance.matchId);
  }
}
