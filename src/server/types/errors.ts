import type { SessionState } from "../../shared/types";

/**
 * Error codes for session operations.
 */
export type SessionError =
  | { code: "NOT_FOUND"; message: string }
  | { code: "EXPIRED"; message: string }
  | { code: "FULL"; message: string }
  | { code: "INVALID_STATE"; message: string; currentState: SessionState }
  | { code: "NOT_IN_SESSION"; message: string };

/**
 * Error codes for RTC operations.
 */
export type RtcError =
  | { code: "OFFER_FAILED"; message: string }
  | { code: "CONNECTION_FAILED"; message: string }
  | { code: "NO_CONNECTION"; message: string }
  | { code: "CHANNEL_NOT_OPEN"; message: string };

/**
 * Error codes for game operations.
 */
export type GameError =
  | { code: "SESSION_NOT_READY"; message: string }
  | { code: "GAME_ALREADY_EXISTS"; message: string }
  | { code: "GAME_NOT_FOUND"; message: string }
  | { code: "PLAYER_NOT_IN_GAME"; message: string };

/**
 * Leave reasons for session departure.
 */
export type LeaveReason = "voluntary" | "disconnect" | "forfeit" | "timeout";

/**
 * End reasons for game termination.
 */
export type EndReason = "score_limit" | "forfeit" | "mutual" | "error";
