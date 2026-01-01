/**
 * Formatting utilities for HUD display
 */

import type { Vec3 } from "../../shared/types";

/**
 * Format a Vec3 for debug display
 * @param vec The vector to format
 * @param precision Number of decimal places (default: 2)
 */
export function formatVec3(vec: Vec3, precision: number = 2): string {
  return `(${vec.x.toFixed(precision)}, ${vec.y.toFixed(precision)}, ${vec.z.toFixed(precision)})`;
}

/**
 * Format radians to degrees for debug display
 * @param radians The angle in radians
 * @param precision Number of decimal places (default: 1)
 */
export function formatAngle(radians: number, precision: number = 1): string {
  return `${((radians * 180) / Math.PI).toFixed(precision)}°`;
}
