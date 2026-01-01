/**
 * Server Composition Root
 *
 * This file creates and wires together all services with their dependencies.
 * It follows the dependency injection pattern where all services receive
 * their dependencies through constructors.
 */

import { serve } from "bun";
import {
  SCORE_LIMIT,
  SERVER_TICK_MS,
  SESSION_EXPIRY_MS,
  STATE_HISTORY_DURATION_MS,
} from "../shared/constants";
import { EventBus } from "./events/event-bus";
import { ExpirySweep } from "./expiry-sweep";
import { GameService, type GameServiceConfig } from "./game/game-service";
import { createHttpHandlers } from "./http/handlers";
import { RealClock } from "./infra/real-clock";
import { RealIdGenerator } from "./infra/real-id-generator";
import { RealTimer } from "./infra/real-timer";
import { WeriftPeerFactory } from "./infra/werift-peer-factory";
import { type RtcConfig, RtcService } from "./rtc/rtc-service";
import { PlayerStore } from "./session/player-store";
import { type SessionConfig, SessionService } from "./session/session-service";
import { SessionStore } from "./session/session-store";
import type { WsData } from "./ws/connection-store";
import { WsConnectionStore } from "./ws/connection-store";
import { createWsHandlers, createWsUpgradeHandler } from "./ws/handlers";

/**
 * Server configuration.
 */
export interface ServerConfig {
  session: SessionConfig;
  game: GameServiceConfig;
  rtc: RtcConfig;
  expirySweep: {
    intervalMs: number;
  };
}

/**
 * Default server configuration.
 */
export const defaultConfig: ServerConfig = {
  session: {
    expiryMs: SESSION_EXPIRY_MS,
  },
  game: {
    instance: {
      scoreLimit: SCORE_LIMIT,
      respawnDelayMs: 3000,
      historyCapacity: 60, // ~1 second at 60 tick
      historyDurationMs: STATE_HISTORY_DURATION_MS,
    },
    loop: {
      tickMs: SERVER_TICK_MS,
      warnThresholdMs: SERVER_TICK_MS * 0.75,
    },
  },
  rtc: {
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    pingIntervalMs: 2000,
  },
  expirySweep: {
    intervalMs: 30000,
  },
};

/**
 * All server services and state.
 */
export interface ServerInstance {
  server: ReturnType<typeof serve<WsData>>;
  eventBus: EventBus;
  sessionService: SessionService;
  gameService: GameService;
  rtcService: RtcService;
  expirySweep: ExpirySweep;
  wsConnectionStore: WsConnectionStore;
  shutdown: () => void;
}

/**
 * Create and start the server with all services wired up.
 */
export function createServer(
  config: ServerConfig = defaultConfig,
  indexHtml?: unknown
): ServerInstance {
  // === Infrastructure ===
  const clock = new RealClock();
  const timer = new RealTimer();
  const idGenerator = new RealIdGenerator();
  const peerFactory = new WeriftPeerFactory();

  // === Event Bus ===
  const eventBus = new EventBus();

  // === Stores ===
  const sessionStore = new SessionStore();
  const playerStore = new PlayerStore();
  const wsConnectionStore = new WsConnectionStore();

  // === Services ===
  const sessionService = new SessionService(
    sessionStore,
    playerStore,
    eventBus,
    clock,
    idGenerator,
    config.session
  );

  const rtcService = new RtcService(peerFactory, eventBus, timer, clock, config.rtc);

  const gameService = new GameService(eventBus, timer, clock, idGenerator, config.game);

  // === Wire up callbacks ===

  // RTC input handler -> GameService
  rtcService.setInputHandler((sessionId, playerId, frames) => {
    const instance = gameService.getInstanceBySession(sessionId);
    if (instance) {
      gameService.processInput(instance.matchId, playerId, frames);
    }
  });

  // GameService send callback -> RtcService
  gameService.setSendCallback((playerId, data, reliable) => {
    rtcService.send(playerId, data, reliable);
  });

  // === Event handlers for notifications ===

  // Notify host when guest joins
  eventBus.on("session:player_joined", (event) => {
    const session = sessionStore.getById(event.sessionId);
    if (session) {
      wsConnectionStore.sendToPlayer(session.sessionId, session.hostPlayerId, {
        type: "guest_joined",
        guestId: event.playerId,
      });
    }
  });

  // Notify players when someone leaves
  eventBus.on("session:player_left", (event) => {
    const session = sessionStore.getById(event.sessionId);
    if (!session) return;

    if (event.wasHost && session.guestPlayerId) {
      wsConnectionStore.sendToPlayer(event.sessionId, session.guestPlayerId, {
        type: "host_left",
      });
    } else if (!event.wasHost && session.hostPlayerId) {
      wsConnectionStore.sendToPlayer(event.sessionId, session.hostPlayerId, {
        type: "guest_left",
      });
    }
  });

  // Notify players when game ends
  eventBus.on("game:ended", (event) => {
    wsConnectionStore.broadcastToSession(event.sessionId, {
      type: "state_change",
      state: "finished",
    });

    // Update session state
    sessionService.updateSessionState(event.sessionId, "finished");
  });

  // === Expiry Sweep ===
  const expirySweep = new ExpirySweep(sessionService, timer, config.expirySweep);
  expirySweep.start();

  // === HTTP handlers ===
  const httpHandlers = createHttpHandlers({
    sessionService,
    gameService,
    wsConnectionStore,
    eventBus,
  });

  // === WebSocket handlers ===
  const wsHandlers = createWsHandlers({
    sessionService,
    gameService,
    rtcService,
    wsConnectionStore,
  });

  const wsUpgradeHandler = createWsUpgradeHandler({
    sessionService,
    gameService,
    rtcService,
    wsConnectionStore,
  });

  // === Start server ===
  // Build routes object with proper typing
  const routes = {
    ...httpHandlers,
    // Add index.html handler if provided
    ...(indexHtml ? { "/*": indexHtml } : {}),
  };

  const server = serve<WsData>({
    routes,
    websocket: wsHandlers,
    fetch(req, srv) {
      return wsUpgradeHandler(req, srv);
    },
    development: process.env.NODE_ENV !== "production" && {
      hmr: true,
      console: true,
    },
  });

  console.log(`[Server] Running at ${server.url}`);

  // === Shutdown handler ===
  const shutdown = () => {
    console.log("[Server] Shutting down...");
    expirySweep.stop();
    rtcService.cleanupAll();
    server.stop();
  };

  return {
    server,
    eventBus,
    sessionService,
    gameService,
    rtcService,
    expirySweep,
    wsConnectionStore,
    shutdown,
  };
}
