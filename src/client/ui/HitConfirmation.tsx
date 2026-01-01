import { useEffect, useRef, useState } from "react";
import "./HitConfirmation.css";
import type { HitConfirmationData } from "../hooks/useHitConfirmations";
import {
  CRITICAL_DAMAGE_THRESHOLD,
  calculateConfirmationScale,
  getConfirmationDuration,
} from "../utils/animation";

/** Float distance in pixels for upward animation */
const FLOAT_DISTANCE_PX = 40;

export interface HitConfirmationProps {
  confirmations: HitConfirmationData[];
}

export const HitConfirmation = ({ confirmations }: HitConfirmationProps) => {
  return (
    <div className="hit-confirmation-container">
      {confirmations.map((confirmation) => (
        <HitConfirmationElement key={confirmation.id} confirmation={confirmation} />
      ))}
    </div>
  );
};

interface HitConfirmationElementProps {
  confirmation: HitConfirmationData;
}

const HitConfirmationElement = ({ confirmation }: HitConfirmationElementProps) => {
  const [progress, setProgress] = useState(0);
  const frameRef = useRef<number>(0);

  const isCritical = confirmation.amount >= CRITICAL_DAMAGE_THRESHOLD;
  const duration = getConfirmationDuration(confirmation.isKilling);

  useEffect(() => {
    const startTime = confirmation.createdAt;

    const updateProgress = () => {
      const elapsed = Date.now() - startTime;
      const newProgress = Math.min(1, elapsed / duration);
      setProgress(newProgress);

      if (newProgress < 1) {
        frameRef.current = requestAnimationFrame(updateProgress);
      }
    };

    frameRef.current = requestAnimationFrame(updateProgress);
    return () => cancelAnimationFrame(frameRef.current);
  }, [confirmation.createdAt, duration]);

  const classes = [
    "hit-confirmation",
    confirmation.isKilling ? "killing" : isCritical ? "critical" : "standard",
  ].join(" ");

  const opacity = confirmation.isKilling
    ? Math.max(0, 1 - progress ** 2)
    : Math.max(0, 1 - progress);
  const scale = calculateConfirmationScale(progress, confirmation.isKilling, isCritical);
  const yOffset = -progress * FLOAT_DISTANCE_PX;

  return (
    <div
      className={classes}
      style={{
        opacity,
        transform: `translate(${confirmation.jitterX}px, ${confirmation.jitterY + yOffset}px) scale(${scale})`,
      }}
    >
      {confirmation.isKilling ? (
        <div className="confirmation-text killing-text">KILLED</div>
      ) : (
        <div className="confirmation-text">+{confirmation.amount}</div>
      )}
    </div>
  );
};
