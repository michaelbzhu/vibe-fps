/**
 * Shared animation utilities for HUD components
 */

/** Critical damage threshold */
export const CRITICAL_DAMAGE_THRESHOLD = 50;

/** Animation durations in milliseconds */
export const ANIMATION_DURATIONS = {
  STANDARD: 1000,
  CRITICAL: 1500,
  KILLING: 2000,
  CONFIRMATION_STANDARD: 800,
  CONFIRMATION_KILLING: 1500,
} as const;

/** Two times PI, used for angle normalization */
export const TWO_PI = 2 * Math.PI;

/**
 * Calculate scale for pulse animations based on damage type
 * Used by both HitIndicator and HitConfirmation
 */
export function calculateIndicatorScale(
  progress: number,
  isKilling: boolean,
  isCritical: boolean
): number {
  if (isKilling) {
    // Killing: strong pulse 1.4 → 1.1 → 1.0
    if (progress < 0.15) {
      return 1.4 - (1.4 - 1.1) * (progress / 0.15);
    } else if (progress < 0.3) {
      return 1.1 - (1.1 - 1.0) * ((progress - 0.15) / 0.15);
    }
    return 1.0;
  }

  if (isCritical) {
    // Critical: medium pulse 1.2 → 1.0
    if (progress < 0.16) {
      return 1.2 - (1.2 - 1.0) * (progress / 0.16);
    }
    return 1.0;
  }

  // Standard: no pulse
  return 1.0;
}

/**
 * Calculate scale for hit confirmation animations
 * Similar to indicator scale but with different values for confirmations
 */
export function calculateConfirmationScale(
  progress: number,
  isKilling: boolean,
  isCritical: boolean
): number {
  if (isKilling) {
    // Strong pulse: 1.0 → 1.5 → 1.2
    if (progress < 0.2) {
      return 1.0 + (1.5 - 1.0) * (progress / 0.2);
    } else if (progress < 0.4) {
      return 1.5 - (1.5 - 1.2) * ((progress - 0.2) / 0.2);
    }
    return 1.2;
  }

  if (isCritical) {
    // Medium pulse: 1.0 → 1.3 → 1.0
    if (progress < 0.15) {
      return 1.0 + (1.3 - 1.0) * (progress / 0.15);
    } else if (progress < 0.3) {
      return 1.3 - (1.3 - 1.0) * ((progress - 0.15) / 0.15);
    }
    return 1.0;
  }

  // Standard: subtle scale, main animation is float
  return 1.0 + progress * 0.1;
}

/**
 * Calculate opacity based on progress with configurable fade curve
 * @param progress Animation progress from 0 to 1
 * @param fadeCurve Power curve for fade (>1 = accelerates fade)
 */
export function calculateOpacity(progress: number, fadeCurve: number = 1): number {
  const faded = progress ** fadeCurve;
  return Math.max(0, 1 - faded);
}

/**
 * Get duration for damage indicator based on type
 */
export function getIndicatorDuration(isKilling: boolean, isCritical: boolean): number {
  if (isKilling) return ANIMATION_DURATIONS.KILLING;
  if (isCritical) return ANIMATION_DURATIONS.CRITICAL;
  return ANIMATION_DURATIONS.STANDARD;
}

/**
 * Get duration for hit confirmation based on type
 */
export function getConfirmationDuration(isKilling: boolean): number {
  return isKilling
    ? ANIMATION_DURATIONS.CONFIRMATION_KILLING
    : ANIMATION_DURATIONS.CONFIRMATION_STANDARD;
}
