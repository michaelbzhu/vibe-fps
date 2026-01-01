import { useCallback, useEffect, useRef, useState } from "react";
import { v4 as uuidv4 } from "uuid";
import type { ClientGameEvent } from "../state/gameState";
import { onGameEvent } from "../state/gameState";
import { getConfirmationDuration } from "../utils/animation";

export interface HitConfirmationData {
  id: string;
  amount: number;
  isKilling: boolean;
  jitterX: number;
  jitterY: number;
  createdAt: number;
}

/**
 * Hook to manage hit confirmations (outgoing damage visualization).
 * Handles subscribing to damage events, creating confirmations, and managing expiry.
 */
export function useHitConfirmations(localSlot: 0 | 1): HitConfirmationData[] {
  const [confirmations, setConfirmations] = useState<HitConfirmationData[]>([]);
  const timerRefs = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Handle outgoing damage confirmations
  const handleDamageEvent = useCallback(
    (event: ClientGameEvent): void => {
      if (event.type !== "damage") return;
      if (event.fromSlot !== localSlot) return;

      const confirmation: HitConfirmationData = {
        id: uuidv4(),
        amount: event.amount,
        isKilling: event.remainingHealth <= 0,
        jitterX: (Math.random() - 0.5) * 60, // ±30px
        jitterY: (Math.random() - 0.5) * 40, // ±20px
        createdAt: Date.now(),
      };

      setConfirmations((prev) => [...prev, confirmation]);
    },
    [localSlot]
  );

  // Manage confirmation expiry
  useEffect(() => {
    if (confirmations.length === 0) return;

    // Set up timers for each confirmation
    confirmations.forEach((conf) => {
      // Skip if timer already exists
      if (timerRefs.current.has(conf.id)) return;

      const duration = getConfirmationDuration(conf.isKilling);
      const timer = setTimeout(() => {
        setConfirmations((prev) => prev.filter((c) => c.id !== conf.id));
        timerRefs.current.delete(conf.id);
      }, duration);

      timerRefs.current.set(conf.id, timer);
    });

    // Cleanup: clear any timers for confirmations that no longer exist
    const confirmationIds = new Set(confirmations.map((c) => c.id));
    for (const [id, timer] of timerRefs.current.entries()) {
      if (!confirmationIds.has(id)) {
        clearTimeout(timer);
        timerRefs.current.delete(id);
      }
    }

    return () => {
      // Cleanup on unmount
      for (const timer of timerRefs.current.values()) {
        clearTimeout(timer);
      }
      timerRefs.current.clear();
    };
  }, [confirmations]);

  // Subscribe to game events
  useEffect(() => {
    const unsubscribe = onGameEvent(handleDamageEvent);
    return unsubscribe;
  }, [handleDamageEvent]);

  return confirmations;
}
