import { useEffect, useRef, useState } from "react";
import "./HitIndicator.css";
import type { HitIndicatorData } from "../hooks/useHitIndicators";
import { CRITICAL_DAMAGE_THRESHOLD } from "../utils/animation";

const INDICATOR_DURATION_MS = 600;
const CRITICAL_DURATION_MS = 900;

export interface HitIndicatorProps {
  indicators: HitIndicatorData[];
}

export const HitIndicator = ({ indicators }: HitIndicatorProps) => {
  return (
    <div className="hit-indicator-container">
      {indicators.map((indicator) => (
        <DirectionalFlash key={indicator.id} indicator={indicator} />
      ))}
    </div>
  );
};

interface DirectionalFlashProps {
  indicator: HitIndicatorData;
}

const DirectionalFlash = ({ indicator }: DirectionalFlashProps) => {
  const [progress, setProgress] = useState(0);
  const frameRef = useRef<number>(0);

  const isCritical = indicator.amount >= CRITICAL_DAMAGE_THRESHOLD || indicator.isKilling;
  const duration = isCritical ? CRITICAL_DURATION_MS : INDICATOR_DURATION_MS;
  const position = calculateFlashPosition(indicator.direction);

  useEffect(() => {
    const updateProgress = () => {
      const elapsed = Date.now() - indicator.createdAt;
      const newProgress = Math.min(1, elapsed / duration);
      setProgress(newProgress);

      if (newProgress < 1) {
        frameRef.current = requestAnimationFrame(updateProgress);
      }
    };

    frameRef.current = requestAnimationFrame(updateProgress);
    return () => cancelAnimationFrame(frameRef.current);
  }, [duration, indicator.createdAt]);

  let opacity: number;
  if (progress < 0.15) {
    opacity = progress / 0.15;
  } else {
    opacity = 1 - (progress - 0.15) / 0.85;
  }

  if (isCritical) {
    opacity = Math.min(1, opacity * 1.5);
  } else {
    opacity = Math.min(1, opacity * 1.2);
  }

  const classes = ["directional-flash", position.edge, isCritical ? "critical" : "standard"].join(
    " "
  );

  return (
    <div
      className={classes}
      style={
        {
          opacity,
          "--flash-position": `${position.offset}%`,
          "--flash-spread": `${position.spread}%`,
        } as React.CSSProperties
      }
    />
  );
};

interface FlashPosition {
  edge: "top" | "right" | "bottom" | "left";
  offset: number;
  spread: number;
}

/**
 * Maps direction angle to screen edge position.
 * Direction: 0=front(top), π/2=right, π=back(bottom), 3π/2=left
 * Each edge covers 90° centered on its cardinal direction.
 */
function calculateFlashPosition(direction: number): FlashPosition {
  const TWO_PI = Math.PI * 2;
  let dir = direction % TWO_PI;
  if (dir < 0) dir += TWO_PI;

  const degrees = (dir * 180) / Math.PI;

  let edge: "top" | "right" | "bottom" | "left";
  let offset: number;
  const spread = 40;

  if (degrees >= 315 || degrees < 45) {
    edge = "top";
    if (degrees >= 315) {
      offset = ((degrees - 315) / 90) * 50;
    } else {
      offset = 50 + (degrees / 45) * 50;
    }
  } else if (degrees >= 45 && degrees < 135) {
    edge = "right";
    offset = ((degrees - 45) / 90) * 100;
  } else if (degrees >= 135 && degrees < 225) {
    edge = "bottom";
    offset = ((degrees - 135) / 90) * 100;
  } else {
    edge = "left";
    offset = ((degrees - 225) / 90) * 100;
  }

  return { edge, offset, spread };
}
