import { END_FORFEIT, END_SCORE_LIMIT } from "../../shared/constants";
import type { EndReason } from "../state/gameState";

interface GameOverProps {
  winnerSlot: 0 | 1;
  localSlot: 0 | 1;
  endReason: EndReason;
  localKills: number;
  remoteKills: number;
  onLeave: () => void;
}

export function GameOver({
  winnerSlot,
  localSlot,
  endReason,
  localKills,
  remoteKills,
  onLeave,
}: GameOverProps) {
  const isWinner = winnerSlot === localSlot;

  const getEndReasonText = () => {
    switch (endReason) {
      case END_SCORE_LIMIT:
        return "Score limit reached";
      case END_FORFEIT:
        return isWinner ? "Opponent disconnected" : "You disconnected";
      default:
        return "Game ended";
    }
  };

  return (
    <div className="game-over">
      <h1 className={isWinner ? "winner" : "loser"}>{isWinner ? "VICTORY!" : "DEFEAT"}</h1>

      <p className="reason">{getEndReasonText()}</p>

      <div className="final-score">
        <div className="score-item">
          <span className="label">Your Kills</span>
          <span className="value">{localKills}</span>
        </div>
        <div className="score-item">
          <span className="label">Their Kills</span>
          <span className="value">{remoteKills}</span>
        </div>
      </div>

      <div className="actions">
        <button onClick={onLeave} className="btn-primary">
          Back to Lobby
        </button>
      </div>
    </div>
  );
}
