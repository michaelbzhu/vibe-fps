import type { Player, Session } from "../../shared/types";
import type { IEventBus } from "../events/event-bus";
import type { Clock } from "../interfaces/clock";
import type { IdGenerator } from "../interfaces/id-generator";
import type { LeaveReason, SessionError } from "../types/errors";
import { Err, Ok, type Result } from "../types/result";
import type { PlayerStore } from "./player-store";
import type { SessionStore } from "./session-store";

/**
 * Configuration for the SessionService.
 */
export interface SessionConfig {
  /** How long a session remains valid before expiring (ms) */
  expiryMs: number;
}

/**
 * Result of creating a session.
 */
export interface CreateResult {
  session: Session;
  player: Player;
}

/**
 * Result of joining a session.
 */
export interface JoinResult {
  session: Session;
  player: Player;
  hostId: string;
}

/**
 * Result of leaving a session.
 */
export type LeaveResult =
  | { action: "deleted" }
  | { action: "reset"; session: Session }
  | { action: "forfeit"; session: Session };

/**
 * Business logic for session operations.
 * Uses dependency injection for all external dependencies.
 */
export class SessionService {
  constructor(
    private sessionStore: SessionStore,
    private playerStore: PlayerStore,
    private eventBus: IEventBus,
    private clock: Clock,
    private idGenerator: IdGenerator,
    private config: SessionConfig
  ) {}

  /**
   * Create a new session with a host player.
   */
  create(): Result<CreateResult, never> {
    const sessionId = this.idGenerator.uuid();
    const playerId = this.idGenerator.uuid();
    const roomCode = this.generateUniqueRoomCode();
    const now = this.clock.now();

    const session: Session = {
      sessionId,
      roomCode,
      hostPlayerId: playerId,
      guestPlayerId: null,
      state: "waiting",
      createdAt: now,
      expiresAt: now + this.config.expiryMs,
      gameInstanceId: null,
    };

    const player: Player = {
      playerId,
      sessionId,
      slot: 0,
    };

    this.sessionStore.add(session);
    this.playerStore.add(player);

    this.eventBus.emit({
      type: "session:created",
      sessionId,
      playerId,
    });

    return Ok({ session, player });
  }

  /**
   * Join an existing session by room code.
   */
  join(roomCode: string): Result<JoinResult, SessionError> {
    const session = this.sessionStore.getByRoomCode(roomCode);

    if (!session) {
      return Err({ code: "NOT_FOUND", message: "Session not found" });
    }

    if (this.clock.now() > session.expiresAt) {
      return Err({ code: "EXPIRED", message: "Session expired" });
    }

    if (session.state !== "waiting") {
      return Err({
        code: "INVALID_STATE",
        message: "Cannot join - room is full or game in progress",
        currentState: session.state,
      });
    }

    const playerId = this.idGenerator.uuid();
    const player: Player = {
      playerId,
      sessionId: session.sessionId,
      slot: 1,
    };

    this.playerStore.add(player);
    this.sessionStore.update(session.sessionId, {
      guestPlayerId: playerId,
      state: "ready",
    });

    this.eventBus.emit({
      type: "session:player_joined",
      sessionId: session.sessionId,
      playerId,
    });

    // Get updated session
    const updatedSession = this.sessionStore.getById(session.sessionId)!;

    return Ok({
      session: updatedSession,
      player,
      hostId: session.hostPlayerId,
    });
  }

  /**
   * Leave a session.
   */
  leave(
    sessionId: string,
    playerId: string,
    reason: LeaveReason = "voluntary"
  ): Result<LeaveResult, SessionError> {
    const session = this.sessionStore.getById(sessionId);
    if (!session) {
      return Err({ code: "NOT_FOUND", message: "Session not found" });
    }

    const player = this.playerStore.getById(playerId);
    if (!player || player.sessionId !== sessionId) {
      return Err({ code: "NOT_IN_SESSION", message: "Player not in this session" });
    }

    const isHost = playerId === session.hostPlayerId;

    // Delete the leaving player
    this.playerStore.delete(playerId);

    // Emit leave event
    this.eventBus.emit({
      type: "session:player_left",
      sessionId,
      playerId,
      reason,
      wasHost: isHost,
    });

    // Handle game in progress
    if (session.state === "playing") {
      this.sessionStore.update(sessionId, { state: "finished" });
      const updatedSession = this.sessionStore.getById(sessionId)!;
      return Ok({ action: "forfeit", session: updatedSession });
    }

    // Handle host leaving
    if (isHost) {
      // Delete guest player if exists
      if (session.guestPlayerId) {
        this.playerStore.delete(session.guestPlayerId);
      }
      // Delete the session
      this.sessionStore.delete(sessionId);

      this.eventBus.emit({
        type: "session:deleted",
        sessionId,
      });

      return Ok({ action: "deleted" });
    }

    // Guest leaving - reset session to waiting
    this.sessionStore.update(sessionId, {
      guestPlayerId: null,
      state: "waiting",
    });

    const updatedSession = this.sessionStore.getById(sessionId)!;
    return Ok({ action: "reset", session: updatedSession });
  }

  /**
   * Get a session by ID.
   */
  getSession(sessionId: string): Session | undefined {
    return this.sessionStore.getById(sessionId);
  }

  /**
   * Get a session by room code.
   */
  getSessionByRoomCode(roomCode: string): Session | undefined {
    return this.sessionStore.getByRoomCode(roomCode);
  }

  /**
   * Get a player by ID.
   */
  getPlayer(playerId: string): Player | undefined {
    return this.playerStore.getById(playerId);
  }

  /**
   * Update session state.
   */
  updateSessionState(sessionId: string, state: Session["state"]): Result<Session, SessionError> {
    const session = this.sessionStore.getById(sessionId);
    if (!session) {
      return Err({ code: "NOT_FOUND", message: "Session not found" });
    }

    this.sessionStore.update(sessionId, { state });
    return Ok(this.sessionStore.getById(sessionId)!);
  }

  /**
   * Set game instance for a session.
   */
  setGameInstance(sessionId: string, gameInstanceId: string | null): boolean {
    return this.sessionStore.update(sessionId, { gameInstanceId });
  }

  /**
   * Clean up expired sessions.
   * Returns the number of sessions cleaned up.
   */
  cleanupExpired(): number {
    const now = this.clock.now();
    const expired = this.sessionStore.findExpired(now);

    for (const session of expired) {
      // Delete all players in session
      this.playerStore.deleteBySession(session.sessionId);

      // Delete session
      this.sessionStore.delete(session.sessionId);

      this.eventBus.emit({
        type: "session:expired",
        sessionId: session.sessionId,
      });
    }

    return expired.length;
  }

  /**
   * Get all sessions (for debugging/admin).
   */
  getAllSessions(): Session[] {
    return this.sessionStore.all();
  }

  /**
   * Get all players (for debugging/admin).
   */
  getAllPlayers(): Player[] {
    return this.playerStore.all();
  }

  /**
   * Generate a unique room code that's not already in use.
   */
  private generateUniqueRoomCode(): string {
    let code: string;
    do {
      code = this.idGenerator.roomCode();
    } while (this.sessionStore.hasRoomCode(code));
    return code;
  }
}
