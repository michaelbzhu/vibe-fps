import { useCallback, useEffect, useRef } from "react";
import { useGameLoop } from "./hooks/useGameLoop";
import { useSession } from "./hooks/useSession";
import { GameOver } from "./ui/GameOver";
import { HUD } from "./ui/HUD";
import { Lobby } from "./ui/Lobby";
import { WaitingRoom } from "./ui/WaitingRoom";

export function App() {
  const gameContainerRef = useRef<HTMLDivElement>(null);

  // Session management
  const {
    session,
    sessionRef,
    error,
    hasGuest,
    wsRef,
    handleCreateSession,
    handleJoinSession,
    handleStartGame,
    handleLeave: sessionLeave,
    setSession,
    onGameStarting,
  } = useSession();

  // Game loop management
  const { game, result, rtcRef, initGame, cleanupAll } = useGameLoop(gameContainerRef, setSession);

  // Wire up game starting callback
  useEffect(() => {
    onGameStarting(() => {
      if (wsRef.current) {
        initGame(wsRef.current, sessionRef);
      }
    });
  }, [onGameStarting, wsRef, sessionRef, initGame]);

  // Combined leave handler (cleanup game + session)
  const handleLeave = useCallback(async () => {
    cleanupAll();
    if (wsRef.current) {
      wsRef.current.disconnect();
      wsRef.current = null;
    }
    await sessionLeave();
  }, [cleanupAll, sessionLeave, wsRef]);

  // Render based on current screen
  const renderScreen = () => {
    switch (session.screen) {
      case "lobby":
        return (
          <Lobby
            onCreateSession={handleCreateSession}
            onJoinSession={handleJoinSession}
            error={error}
          />
        );

      case "waiting":
      case "ready":
        return (
          <WaitingRoom
            roomCode={session.roomCode!}
            isHost={session.isHost}
            hasGuest={hasGuest}
            onStart={handleStartGame}
            onLeave={handleLeave}
          />
        );

      case "playing":
        if (!game) return null; // Type guard
        return (
          <>
            <div ref={gameContainerRef} className="game-container" />
            <HUD
              serverSelf={game.serverSelf}
              serverOpponent={game.serverOpponent}
              clientSelf={game.clientSelf}
              localSlot={game.localSlot}
              rtt={rtcRef.current?.rtt ?? 0}
              inputSeq={game.inputSeq}
              lastAckedSeq={game.lastAckedSeq}
              unackedInputCount={game.unackedInputs.length}
              remoteSnapshotCount={game.opponentBuffer.length}
            />
          </>
        );

      case "finished":
        if (!result) return null; // Type guard
        return (
          <GameOver
            winnerSlot={result.winnerSlot}
            localSlot={result.localSlot}
            endReason={result.endReason}
            localKills={result.localKills}
            remoteKills={result.remoteKills}
            onLeave={handleLeave}
          />
        );
    }
  };

  return <div className="app">{renderScreen()}</div>;
}
