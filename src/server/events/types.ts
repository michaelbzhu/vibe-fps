import type { EndReason, LeaveReason } from "../types/errors";

/**
 * All server-side events that can be emitted on the event bus.
 */
export type ServerEvent =
  // Session events
  | { type: "session:created"; sessionId: string; playerId: string }
  | { type: "session:player_joined"; sessionId: string; playerId: string }
  | {
      type: "session:player_left";
      sessionId: string;
      playerId: string;
      reason: LeaveReason;
      wasHost: boolean;
    }
  | { type: "session:deleted"; sessionId: string }
  | { type: "session:expired"; sessionId: string }

  // Game events
  | { type: "game:starting"; sessionId: string; matchId: string }
  | { type: "game:started"; matchId: string }
  | {
      type: "game:ended";
      matchId: string;
      sessionId: string;
      winnerSlot: number;
      reason: EndReason;
    }
  | { type: "game:tick"; matchId: string; tickNumber: number }

  // RTC events
  | { type: "rtc:player_ready"; sessionId: string; playerId: string }
  | { type: "rtc:player_disconnected"; playerId: string; sessionId: string }
  | { type: "rtc:rtt_updated"; playerId: string; rttMs: number };

/**
 * Extract a specific event type from ServerEvent union.
 */
export type ExtractEvent<T extends ServerEvent["type"]> = Extract<ServerEvent, { type: T }>;

/**
 * Handler function for a specific event type.
 */
export type EventHandler<T extends ServerEvent["type"]> = (event: ExtractEvent<T>) => void;
