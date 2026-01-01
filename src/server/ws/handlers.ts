import type { ServerWebSocket } from "bun";
import type { WsMessage } from "../../shared/types";
import type { GameService } from "../game/game-service";
import type { RtcService } from "../rtc/rtc-service";
import type { SessionService } from "../session/session-service";
import type { WsConnectionStore, WsData } from "./connection-store";

/**
 * WebSocket handler dependencies.
 */
export interface WsHandlerDeps {
  sessionService: SessionService;
  gameService: GameService;
  rtcService: RtcService;
  wsConnectionStore: WsConnectionStore;
}

/**
 * Create WebSocket handlers with injected dependencies.
 */
export function createWsHandlers(deps: WsHandlerDeps) {
  const { sessionService, gameService, rtcService, wsConnectionStore } = deps;

  return {
    open(ws: ServerWebSocket<WsData>) {
      const { sessionId, playerId } = ws.data;
      console.log(`[WS] Connection opened: session=${sessionId}, player=${playerId}`);

      // Session and player already validated in upgrade handler
      wsConnectionStore.addConnection(sessionId, playerId, ws);

      // Send current state (session guaranteed to exist after upgrade validation)
      const session = sessionService.getSession(sessionId)!;
      ws.send(JSON.stringify({ type: "state_change", state: session.state }));
    },

    async message(ws: ServerWebSocket<WsData>, message: string | Buffer) {
      const { sessionId, playerId } = ws.data;

      try {
        const data = JSON.parse(message.toString()) as WsMessage;

        // Handle WebRTC signaling
        if (data.type === "signal_offer") {
          console.log(`[WS] Received offer from player ${playerId}`);
          const result = await rtcService.handleOffer(sessionId, playerId, data.sdp);

          if (result.ok) {
            ws.send(
              JSON.stringify({
                type: "signal_answer",
                sdp: result.value,
                playerId: playerId,
              })
            );
          } else {
            console.error("[WS] Failed to handle offer:", result.error.message);
          }
        } else if (data.type === "signal_ice") {
          console.log(`[WS] Received ICE candidate from player ${playerId}`);
          await rtcService.handleIceCandidate(playerId, data.candidate);
        }
      } catch (e) {
        console.error("[WS] Failed to parse message:", e);
      }
    },

    close(ws: ServerWebSocket<WsData>) {
      const { sessionId, playerId } = ws.data;
      console.log(`[WS] Connection closed: session=${sessionId}, player=${playerId}`);

      wsConnectionStore.removeConnection(sessionId, playerId);

      // Handle implicit leave
      const session = sessionService.getSession(sessionId);
      if (session && session.state === "playing") {
        // Stop the game if running
        const gameInstance = gameService.getInstanceBySession(sessionId);
        if (gameInstance) {
          gameService.stopGame(gameInstance.matchId);
        }

        // Forfeit - notify remaining player
        const remainingPlayerId =
          playerId === session.hostPlayerId ? session.guestPlayerId : session.hostPlayerId;

        if (remainingPlayerId) {
          wsConnectionStore.sendToPlayer(sessionId, remainingPlayerId, {
            type: "state_change",
            state: "finished",
          });
        }

        sessionService.updateSessionState(sessionId, "finished");
      }

      // Cleanup RTC connection
      rtcService.cleanup(playerId);
    },
  };
}

/**
 * Create the fetch handler for WebSocket upgrades.
 * Validates session and player before upgrading to return proper HTTP errors.
 */
export function createWsUpgradeHandler(deps: WsHandlerDeps) {
  const { sessionService } = deps;

  return function fetch(
    req: Request,
    server: { upgrade: (req: Request, options: { data: WsData }) => boolean }
  ): Response | undefined {
    const url = new URL(req.url);
    const wsMatch = url.pathname.match(/^\/ws\/session\/([^/]+)$/);

    if (wsMatch?.[1] && req.headers.get("upgrade") === "websocket") {
      const sessionId = wsMatch[1];
      const playerId = url.searchParams.get("playerId");

      if (!playerId) {
        return new Response("playerId required", { status: 400 });
      }

      const session = sessionService.getSession(sessionId);
      if (!session) {
        return new Response("Session not found", { status: 404 });
      }

      const player = sessionService.getPlayer(playerId);
      if (!player || player.sessionId !== sessionId) {
        return new Response("Invalid player for session", { status: 403 });
      }

      const success = server.upgrade(req, {
        data: { sessionId, playerId } as WsData,
      });

      if (success) {
        return undefined;
      }
      return new Response("WebSocket upgrade failed", { status: 500 });
    }

    return undefined;
  };
}
