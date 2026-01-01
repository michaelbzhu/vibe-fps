import { useEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import type { Vec3 } from "../../shared/types";
import { type ClientGameEvent, onGameEvent } from "../state/gameState";

const INDICATOR_DURATION_MS = 500;
const CRITICAL_DURATION_MS = 800;
const CRITICAL_DAMAGE_THRESHOLD = 30;

export interface HitIndicatorData {
  id: string;
  amount: number;
  direction: number;
  isKilling: boolean;
  fromPos: Vec3;
  createdAt: number;
}

const TWO_PI = Math.PI * 2;

function calculateDamageDirection(fromPos: Vec3, toPos: Vec3, playerYaw: number): number {
  const dx = fromPos.x - toPos.x;
  const dz = fromPos.z - toPos.z;

  const worldAngle = Math.atan2(dz, dx);
  let relativeDirection = worldAngle - playerYaw;

  while (relativeDirection < 0) relativeDirection += TWO_PI;
  while (relativeDirection >= TWO_PI) relativeDirection -= TWO_PI;

  return relativeDirection;
}

function getDuration(indicator: HitIndicatorData): number {
  const isCritical = indicator.amount >= CRITICAL_DAMAGE_THRESHOLD || indicator.isKilling;
  return isCritical ? CRITICAL_DURATION_MS : INDICATOR_DURATION_MS;
}

/**
 * Hook to manage hit indicators (incoming damage visualization).
 * Each indicator handles its own expiry via setTimeout.
 */
export function useHitIndicators(localSlot: 0 | 1): HitIndicatorData[] {
  const [indicators, setIndicators] = useState<HitIndicatorData[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  useEffect(() => {
    const unsubscribe = onGameEvent((event: ClientGameEvent) => {
      if (event.type !== "damage") return;
      if (event.targetSlot !== localSlot) return;

      // Event is now typed as DamageEventEnriched with position data
      const direction = calculateDamageDirection(event.fromPos, event.targetPos, event.targetYaw);

      const indicator: HitIndicatorData = {
        id: uuidv4(),
        amount: event.amount,
        direction,
        isKilling: event.remainingHealth <= 0,
        fromPos: event.fromPos,
        createdAt: Date.now(),
      };

      setIndicators((prev) => [...prev, indicator]);

      // Self-expiry: each indicator schedules its own removal
      const duration = getDuration(indicator);
      const timer = setTimeout(() => {
        setIndicators((prev) => prev.filter((ind) => ind.id !== indicator.id));
        timersRef.current.delete(indicator.id);
      }, duration);

      timersRef.current.set(indicator.id, timer);
    });

    // Cleanup all timers on unmount
    return () => {
      unsubscribe();
      for (const timer of timersRef.current.values()) {
        clearTimeout(timer);
      }
      timersRef.current.clear();
    };
  }, [localSlot]);

  return indicators;
}
