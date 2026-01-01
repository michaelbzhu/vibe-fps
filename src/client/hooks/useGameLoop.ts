import { useCallback, useEffect, useRef, useState } from "react";
import { CLIENT_INPUT_MS } from "../../shared/constants";
import type { GameEvent } from "../../shared/types";
import { InputManager } from "../input/inputManager";
import { RTCClient } from "../net/rtcClient";
import type { SessionWebSocket } from "../net/sessionWs";
import { GameRenderer } from "../render/renderer";
import {
  applyLocalInputPrediction,
  type ClientSession,
  createInGameState,
  type EndReason,
  type InGameState,
  interpolateOpponent,
  processGameEvent,
  type ResultState,
  reconcileWithServer,
} from "../state/gameState";

export interface UseGameLoopReturn {
  game: InGameState | null;
  result: ResultState | null;
  rtcRef: React.RefObject<RTCClient | null>;
  initGame: (ws: SessionWebSocket, sessionRef: React.RefObject<ClientSession>) => void;
  stopGame: () => void;
  cleanupAll: () => void;
}

export function useGameLoop(
  containerRef: React.RefObject<HTMLDivElement | null>,
  setSession: React.Dispatch<React.SetStateAction<ClientSession>>
): UseGameLoopReturn {
  const [game, setGame] = useState<InGameState | null>(null);
  const [result, setResult] = useState<ResultState | null>(null);

  const rtcRef = useRef<RTCClient | null>(null);
  const rendererRef = useRef<GameRenderer | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const animationFrameRef = useRef<number>(0);
  const inputIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const gameRef = useRef<InGameState | null>(null);

  // Pending game loop start (set when game_start received, cleared after loop starts)
  const pendingGameLoopSlot = useRef<0 | 1 | null>(null);

  // Sync gameRef with game state
  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  // Start the game loop (render + input)
  const startGameLoop = useCallback(
    (slot: 0 | 1) => {
      const container = containerRef.current;
      if (!container) {
        console.error("[useGameLoop] startGameLoop: container not found");
        return;
      }

      console.log("[useGameLoop] Starting game loop for slot", slot);

      // Create renderer
      const renderer = new GameRenderer(container);
      renderer.init();
      rendererRef.current = renderer;

      // Create input manager
      const input = new InputManager(container);
      inputRef.current = input;

      // Input manager initialized with correct yaw from the start
      const initialYaw = slot === 0 ? 0 : Math.PI;
      input.setLook(initialYaw, 0);

      // Input loop (60Hz) - null check replaces all the old ref guards
      inputIntervalRef.current = setInterval(() => {
        const currentGame = gameRef.current;
        if (!currentGame || !rtcRef.current || !inputRef.current) return;

        // Update look direction
        const look = inputRef.current.updateLook();
        const buttons = inputRef.current.getButtons();
        const weapon = inputRef.current.getWeapon();
        const clientTimeMs = Date.now();

        // Apply local input and get frame to send
        const { game: newGame, frame: _frame } = applyLocalInputPrediction(
          currentGame,
          buttons,
          look.yaw,
          look.pitch,
          weapon,
          clientTimeMs
        );

        setGame(newGame);
        gameRef.current = newGame; // Immediate ref update for next frame

        // Send input to server (include last 3 frames for redundancy)
        const frames = newGame.unackedInputs.slice(-3);
        rtcRef.current.sendInput(frames);
      }, CLIENT_INPUT_MS);

      // Render loop
      const renderLoop = () => {
        const currentGame = gameRef.current;
        if (!currentGame) {
          // Game ended, stop render loop
          return;
        }

        if (rendererRef.current && rtcRef.current) {
          // Get interpolated remote state
          const serverOpponent = interpolateOpponent(
            currentGame,
            rtcRef.current.estimatedServerTime
          );

          // Update and render
          rendererRef.current.update(serverOpponent, currentGame.clientSelf, currentGame.localSlot);
          rendererRef.current.render();
        }

        animationFrameRef.current = requestAnimationFrame(renderLoop);
      };

      animationFrameRef.current = requestAnimationFrame(renderLoop);
    },
    [containerRef]
  );

  // Start game loop when screen changes to 'playing' and container is available
  useEffect(() => {
    if (pendingGameLoopSlot.current !== null && containerRef.current && game) {
      const slot = pendingGameLoopSlot.current;
      pendingGameLoopSlot.current = null;
      startGameLoop(slot);
    }
  }, [game, startGameLoop, containerRef]);

  // Initialize the game (called when game_starting WS message is received)
  const initGame = useCallback(
    (ws: SessionWebSocket, sessionRef: React.RefObject<ClientSession>) => {
      const currentSession = sessionRef.current;
      if (!currentSession.sessionId || !currentSession.playerId) {
        console.error("[useGameLoop] initGame called but session not ready:", currentSession);
        return;
      }

      console.log("[useGameLoop] Initializing game for session:", currentSession.sessionId);

      // Create RTC client
      const rtc = new RTCClient(ws, currentSession.playerId);
      rtcRef.current = rtc;

      // Handle snapshots
      rtc.onSnapshot((snapshot) => {
        setGame((prev) => {
          if (!prev) return prev;
          return reconcileWithServer(prev, snapshot);
        });
      });

      // Handle events
      rtc.onEvent((event: GameEvent) => {
        if (event.type === "game_start") {
          // Create game state with correct values from server
          const slot = event.yourSlot as 0 | 1;
          console.log(`[useGameLoop] Received game_start event with slot: ${slot}`);
          const newGame = createInGameState(slot);
          console.log(`[useGameLoop] Created game state:`, {
            localSlot: newGame.localSlot,
            localPos: newGame.serverSelf.pos,
            remotePos: newGame.serverOpponent.pos,
            predictedPos: newGame.clientSelf.pos,
          });
          setGame(newGame);
          gameRef.current = newGame; // Immediate ref update
          setResult(null); // Clear any previous result

          // Mark that we need to start the game loop once the container is rendered
          pendingGameLoopSlot.current = slot;
          setSession((prev) => ({ ...prev, screen: "playing" }));
          return;
        }

        if (event.type === "respawn") {
          // Reset look direction to spawn facing
          if (inputRef.current && gameRef.current) {
            const slot = gameRef.current.localSlot;
            const spawnYaw = slot === 0 ? 0 : Math.PI;
            inputRef.current.setLook(spawnYaw, 0);
          }
          return;
        }

        if (event.type === "game_end") {
          const currentGame = gameRef.current;
          const localSlot = currentGame?.localSlot ?? 0;
          setResult({
            winnerSlot: event.winnerSlot as 0 | 1,
            localSlot,
            endReason: event.endReason as EndReason,
            localKills: event.finalKills[localSlot],
            remoteKills: event.finalKills[1 - localSlot] as 0 | 1,
          });
          setSession((prev) => ({ ...prev, screen: "finished" }));

          // Stop loops
          if (inputIntervalRef.current) {
            clearInterval(inputIntervalRef.current);
            inputIntervalRef.current = null;
          }
          if (animationFrameRef.current) {
            cancelAnimationFrame(animationFrameRef.current);
            animationFrameRef.current = 0;
          }

          // Clear game state
          setGame(null);
          gameRef.current = null;
          return;
        }

        // Handle shot events for bullet trails
        if (event.type === "shot") {
          if (rendererRef.current) {
            const currentGame = gameRef.current;
            const isLocalShot = currentGame ? event.shooterSlot === currentGame.localSlot : false;
            rendererRef.current.showBulletTrail(
              event.origin,
              event.direction,
              event.hitDistance,
              isLocalShot
            );
          }
          return;
        }

        // Handle other game events
        setGame((prev) => {
          if (!prev) return prev;
          return processGameEvent(prev, event);
        });
      });

      // Connect RTC
      rtc
        .connect()
        .then(() => {
          console.log("[useGameLoop] RTC connected");
        })
        .catch((e) => {
          console.error("[useGameLoop] RTC connection failed:", e);
        });
    },
    [setSession]
  );

  // Stop the game loop (but keep RTC connection)
  const stopGame = useCallback(() => {
    // Stop loops
    if (inputIntervalRef.current) {
      clearInterval(inputIntervalRef.current);
      inputIntervalRef.current = null;
    }
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = 0;
    }

    // Clean up renderer and input
    if (rendererRef.current) {
      rendererRef.current.dispose();
      rendererRef.current = null;
    }
    if (inputRef.current) {
      inputRef.current.dispose();
      inputRef.current = null;
    }

    // Clear game state
    setGame(null);
    gameRef.current = null;
    setResult(null);
  }, []);

  // Full cleanup including RTC
  const cleanupAll = useCallback(() => {
    stopGame();

    // Disconnect RTC
    if (rtcRef.current) {
      rtcRef.current.disconnect();
      rtcRef.current = null;
    }
  }, [stopGame]);

  return {
    game,
    result,
    rtcRef,
    initGame,
    stopGame,
    cleanupAll,
  };
}
