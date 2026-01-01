import type { IEventBus } from "../events/event-bus";
import type { GameService } from "../game/game-service";
import type { SessionService } from "../session/session-service";
import type { WsConnectionStore } from "../ws/connection-store";

/**
 * HTTP handler dependencies.
 */
export interface HttpHandlerDeps {
  sessionService: SessionService;
  gameService: GameService;
  wsConnectionStore: WsConnectionStore;
  eventBus: IEventBus;
}

/**
 * Create HTTP route handlers with injected dependencies.
 */
export function createHttpHandlers(deps: HttpHandlerDeps) {
  const { sessionService, gameService, wsConnectionStore } = deps;

  return {
    "/api/sessions/create": {
      async POST(_req: Request) {
        const result = sessionService.create();
        // create() always succeeds, but TypeScript needs explicit check
        if (!result.ok) {
          return Response.json({ error: "Failed to create session" }, { status: 500 });
        }
        const { session, player } = result.value;
        return Response.json({
          sessionId: session.sessionId,
          roomCode: session.roomCode,
          playerId: player.playerId,
        });
      },
    },

    "/api/sessions/join": {
      async POST(req: Request) {
        const body = await req.json();
        const { roomCode } = body;

        if (!roomCode || typeof roomCode !== "string") {
          return Response.json({ error: "Room code required" }, { status: 400 });
        }

        const result = sessionService.join(roomCode);

        if (!result.ok) {
          const status = errorCodeToStatus(result.error.code);
          return Response.json({ error: result.error.message }, { status });
        }

        const { session, player, hostId } = result.value;

        // Notify host via WebSocket (handled by event bus now)

        return Response.json({
          sessionId: session.sessionId,
          playerId: player.playerId,
          hostId,
        });
      },
    },

    "/api/sessions/leave": {
      async POST(req: Request) {
        const body = await req.json();
        const { sessionId, playerId } = body;

        if (!sessionId || !playerId) {
          return Response.json({ error: "sessionId and playerId required" }, { status: 400 });
        }

        const result = sessionService.leave(sessionId, playerId);

        if (!result.ok) {
          const status = errorCodeToStatus(result.error.code);
          return Response.json({ error: result.error.message }, { status });
        }

        return Response.json({ success: true, action: result.value.action });
      },
    },

    "/api/sessions/start": {
      async POST(req: Request) {
        const body = await req.json();
        const { sessionId, playerId } = body;

        if (!sessionId || !playerId) {
          return Response.json({ error: "sessionId and playerId required" }, { status: 400 });
        }

        const session = sessionService.getSession(sessionId);
        if (!session) {
          return Response.json({ error: "Session not found" }, { status: 404 });
        }

        // Only host can start
        if (session.hostPlayerId !== playerId) {
          return Response.json({ error: "Only host can start the game" }, { status: 403 });
        }

        // Must be in ready state
        if (session.state !== "ready") {
          return Response.json({ error: "Game cannot start - waiting for guest" }, { status: 400 });
        }

        // Get players
        const hostPlayer = sessionService.getPlayer(session.hostPlayerId);
        const guestPlayer = sessionService.getPlayer(session.guestPlayerId!);
        if (!hostPlayer || !guestPlayer) {
          return Response.json({ error: "Players not found" }, { status: 500 });
        }

        // Create the game instance
        const result = gameService.createGame(session, hostPlayer, guestPlayer);

        if (!result.ok) {
          return Response.json({ error: result.error.message }, { status: 400 });
        }

        // Update session state
        sessionService.updateSessionState(sessionId, "playing");

        // Notify both players
        wsConnectionStore.broadcastToSession(sessionId, { type: "game_starting" });

        return Response.json({ success: true, matchId: result.value.matchId });
      },
    },

    "/api/sessions/:sessionId": {
      async GET(req: Request) {
        // Extract sessionId from params (Bun adds this to req)
        const url = new URL(req.url);
        const pathParts = url.pathname.split("/");
        const sessionId = pathParts[pathParts.length - 1] ?? "";

        const session = sessionService.getSession(sessionId);

        if (!session) {
          return Response.json({ error: "Session not found" }, { status: 404 });
        }

        return Response.json({
          sessionId: session.sessionId,
          roomCode: session.roomCode,
          state: session.state,
          hostPlayerId: session.hostPlayerId,
          guestPlayerId: session.guestPlayerId,
        });
      },
    },

    "/api/health": {
      GET() {
        return Response.json({ status: "ok", timestamp: Date.now() });
      },
    },
  };
}

/**
 * Map error codes to HTTP status codes.
 */
function errorCodeToStatus(code: string): number {
  switch (code) {
    case "NOT_FOUND":
      return 404;
    case "EXPIRED":
      return 410;
    case "FULL":
    case "INVALID_STATE":
      return 409;
    case "NOT_IN_SESSION":
      return 400;
    default:
      return 500;
  }
}
