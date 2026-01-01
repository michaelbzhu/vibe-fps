import { useState } from "react";

interface WaitingRoomProps {
  roomCode: string;
  isHost: boolean;
  hasGuest: boolean;
  onStart: () => Promise<void>;
  onLeave: () => void;
}

export function WaitingRoom({ roomCode, isHost, hasGuest, onStart, onLeave }: WaitingRoomProps) {
  const [loading, setLoading] = useState(false);

  const handleStart = async () => {
    setLoading(true);
    onStart();
  };

  return (
    <div className="lobby-screen">
      <div className="lobby-overlay center-content">
        <div
          className="lobby-content"
          style={{ padding: 0, justifyContent: "center", alignItems: "center" }}
        >
          <div className="panel-card" style={{ textAlign: "center" }}>
            <div className="panel-title" style={{ justifyContent: "center" }}>
              <span className="icon">⏱</span> Waiting for Players
            </div>

            <div className="room-code-display">
              <p style={{ color: "var(--color-text-muted)", marginBottom: "0.5rem" }}>ROOM CODE</p>
              <div className="code">{roomCode}</div>
              <button
                onClick={() => navigator.clipboard.writeText(roomCode)}
                className="btn-accent"
                style={{ fontSize: "0.8rem", padding: "8px 16px", width: "auto", margin: "0 auto" }}
              >
                COPY CODE
              </button>
            </div>

            <div
              className="player-status"
              style={{
                background: "rgba(0,0,0,0.05)",
                margin: "2rem 0",
                borderRadius: "12px",
                border: "2px solid rgba(0,0,0,0.1)",
              }}
            >
              <div className="player">
                <span className="indicator connected"></span>
                <span>PLAYER 1 (YOU) [{isHost ? "HOST" : "GUEST"}]</span>
              </div>
              <div className="player">
                <span className={`indicator ${hasGuest ? "connected" : "waiting"}`}></span>
                <span
                  style={{ color: hasGuest ? "var(--color-success)" : "var(--color-text-muted)" }}
                >
                  {hasGuest ? "PLAYER 2 CONNECTED" : "AWAITING PLAYER 2..."}
                </span>
              </div>
            </div>

            {isHost && (
              <div className="actions" style={{ width: "100%" }}>
                <button
                  onClick={handleStart}
                  disabled={!hasGuest || loading}
                  className="btn-primary"
                >
                  {loading ? "STARTING..." : "START GAME"}
                </button>
              </div>
            )}

            {!isHost && hasGuest && (
              <p
                className="waiting-text"
                style={{ color: "var(--color-accent)", fontWeight: "bold" }}
              >
                WAITING FOR HOST TO START GAME...
              </p>
            )}

            <button
              onClick={onLeave}
              className="btn-secondary"
              style={{
                marginTop: "1rem",
                width: "100%",
              }}
            >
              LEAVE ROOM
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
