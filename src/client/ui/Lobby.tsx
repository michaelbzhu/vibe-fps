import type React from "react";
import { useState } from "react";

interface LobbyProps {
  onCreateSession: () => Promise<void>;
  onJoinSession: (roomCode: string) => Promise<void>;
  error: string | null;
}

export function Lobby({ onCreateSession, onJoinSession, error }: LobbyProps) {
  const [roomCode, setRoomCode] = useState("");
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    setLoading(true);
    try {
      await onCreateSession();
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomCode.trim()) return;

    setLoading(true);
    try {
      await onJoinSession(roomCode.toUpperCase());
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="lobby-screen">
      <div className="lobby-overlay center-content">
        <div className="lobby-logo-large">
          <h1>VIBE FPS</h1>
          <div className="subtitle">Ultimate Showdown</div>
        </div>

        {/* MAIN CONTENT AREA */}
        <div
          className="lobby-content"
          style={{ padding: 0, justifyContent: "start", alignItems: "center" }}
        >
          <div className="panel-card">
            <div className="panel-title">
              <span className="icon">★</span> Game Setup
            </div>

            {error && <div className="error">⚠ {error}</div>}

            <div className="lobby-actions">
              <div className="action-section">
                <div className="input-label">Host a match</div>
                <button onClick={handleCreate} disabled={loading} className="btn-primary">
                  {loading ? "PREPARING..." : "CREATE MATCH"}
                </button>
              </div>

              <div className="divider">OR</div>

              <form onSubmit={handleJoin} className="lobby-actions">
                <div className="input-group">
                  <span className="input-label">Join a match</span>
                  <input
                    type="text"
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="ENTER CODE"
                    maxLength={4}
                    disabled={loading}
                    className="cs-input"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading || !roomCode.trim()}
                  className="btn-accent"
                  style={{ fontSize: "1rem", padding: "12px", width: "100%" }}
                >
                  {loading ? "CONNECTING..." : "JOIN SESSION"}
                </button>
              </form>
            </div>
          </div>

          <div className="instructions-panel">
            <h3>Controls</h3>
            <ul>
              <li>
                <span className="key-hint">WASD</span> <span>Movement</span>
              </li>
              <li>
                <span className="key-hint">MOUSE</span> <span>Aim / Fire</span>
              </li>
              <li>
                <span className="key-hint">SPACE</span> <span>Jump</span>
              </li>
              <li>
                <span className="key-hint">1-2</span> <span>Weapons</span>
              </li>
              <li>
                <span className="key-hint">R</span> <span>Reload</span>
              </li>
            </ul>
            <div style={{ marginTop: "1rem", fontSize: "0.8rem", color: "#666" }}>
              OBJECTIVE: ELIMINATE OPPONENTS (5 KILLS)
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
