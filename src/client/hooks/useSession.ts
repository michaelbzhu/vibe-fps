import { useCallback, useEffect, useRef, useState } from "react";
import type { WsMessage } from "../../shared/types";
import { createSession, joinSession, leaveSession, startGame } from "../net/sessionApi";
import { SessionWebSocket } from "../net/sessionWs";
import { type ClientSession, createInitialSession } from "../state/gameState";

export interface UseSessionReturn {
  session: ClientSession;
  sessionRef: React.RefObject<ClientSession>;
  error: string | null;
  hasGuest: boolean;
  wsRef: React.RefObject<SessionWebSocket | null>;
  handleCreateSession: () => Promise<void>;
  handleJoinSession: (roomCode: string) => Promise<void>;
  handleStartGame: () => Promise<void>;
  handleLeave: () => Promise<void>;
  setSession: React.Dispatch<React.SetStateAction<ClientSession>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  onGameStarting: (callback: () => void) => void;
}

export function useSession(): UseSessionReturn {
  const [session, setSession] = useState<ClientSession>(createInitialSession);
  const [error, setError] = useState<string | null>(null);
  const [hasGuest, setHasGuest] = useState(false);

  const wsRef = useRef<SessionWebSocket | null>(null);
  const sessionRef = useRef<ClientSession>(session);
  const gameStartingCallbackRef = useRef<(() => void) | null>(null);

  // Keep sessionRef in sync with session state
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Set up WebSocket message handler - consolidated logic for both host and guest
  const setupWsMessageHandler = useCallback((ws: SessionWebSocket, isHost: boolean) => {
    ws.onMessage((message: WsMessage) => {
      if (isHost) {
        // Host-specific messages
        if (message.type === "guest_joined") {
          setHasGuest(true);
        } else if (message.type === "guest_left") {
          setHasGuest(false);
        }
      } else {
        // Guest-specific messages
        if (message.type === "host_left") {
          setSession((prev) => ({ ...prev, screen: "lobby" }));
          setError("Host left the room");
        }
      }

      // Common message handling
      if (message.type === "game_starting") {
        gameStartingCallbackRef.current?.();
      }
    });
  }, []);

  // Handle creating a session
  const handleCreateSession = useCallback(async () => {
    try {
      setError(null);
      const result = await createSession();

      // Connect WebSocket
      const ws = new SessionWebSocket(result.sessionId, result.playerId);
      await ws.connect();
      wsRef.current = ws;

      // Set up message handlers for host
      setupWsMessageHandler(ws, true);

      setSession((prev) => ({
        ...prev,
        screen: "waiting",
        sessionId: result.sessionId,
        playerId: result.playerId,
        roomCode: result.roomCode,
        isHost: true,
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create session");
    }
  }, [setupWsMessageHandler]);

  // Handle joining a session
  const handleJoinSession = useCallback(
    async (roomCode: string) => {
      try {
        setError(null);
        const result = await joinSession(roomCode);

        // Connect WebSocket
        const ws = new SessionWebSocket(result.sessionId, result.playerId);
        await ws.connect();
        wsRef.current = ws;

        // Set up message handlers for guest
        setupWsMessageHandler(ws, false);

        setHasGuest(true);

        setSession((prev) => ({
          ...prev,
          screen: "ready",
          sessionId: result.sessionId,
          playerId: result.playerId,
          roomCode: roomCode,
          isHost: false,
        }));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to join session");
      }
    },
    [setupWsMessageHandler]
  );

  // Handle starting the game
  const handleStartGame = useCallback(async () => {
    const currentSession = sessionRef.current;
    if (!currentSession.sessionId || !currentSession.playerId) return;

    try {
      const result = await startGame(currentSession.sessionId, currentSession.playerId);
      console.log(`[useSession] start game response:`, result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start game");
    }
  }, []);

  // Handle leaving the session
  const handleLeave = useCallback(async () => {
    // Disconnect WebSocket
    if (wsRef.current) {
      wsRef.current.disconnect();
      wsRef.current = null;
    }

    // Leave session on server
    const currentSession = sessionRef.current;
    if (currentSession.sessionId && currentSession.playerId) {
      try {
        await leaveSession(currentSession.sessionId, currentSession.playerId);
      } catch (_e) {
        // Ignore leave errors
      }
    }

    // Reset session state
    setSession(createInitialSession());
    setHasGuest(false);
    setError(null);
  }, []);

  // Register callback for game starting event
  const onGameStarting = useCallback((callback: () => void) => {
    gameStartingCallbackRef.current = callback;
  }, []);

  return {
    session,
    sessionRef,
    error,
    hasGuest,
    wsRef,
    handleCreateSession,
    handleJoinSession,
    handleStartGame,
    handleLeave,
    setSession,
    setError,
    onGameStarting,
  };
}
