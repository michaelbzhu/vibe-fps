import { LIFE_ALIVE, LIFE_DEAD, PlayerCapsule } from "../../shared/constants";
import { raycastCapsule, raycastWorld } from "../../shared/physics";
import type { PlayerState, Vec3 } from "../../shared/types";

export interface ShotResult {
  hit: boolean;
  damage: number;
  killed: boolean;
  targetSlot: 0 | 1;
}

export interface RaycastHit {
  hit: boolean;
  distance: number;
}

export interface RaycastProvider {
  raycastWorld(origin: Vec3, direction: Vec3, maxDist: number): RaycastHit;
  raycastCapsule(
    origin: Vec3,
    direction: Vec3,
    pos: Vec3,
    radius: number,
    height: number,
    maxDist: number
  ): RaycastHit;
}

const defaultRaycast: RaycastProvider = {
  raycastWorld,
  raycastCapsule,
};

/**
 * Handles combat logic including hit detection and damage application.
 * Extracted from GameService for testability.
 */
export class CombatSystem {
  constructor(private raycast: RaycastProvider = defaultRaycast) {}

  /**
   * Check if a shot hits and apply damage.
   * Returns null if shot missed or target was invalid.
   */
  processShot(
    origin: Vec3,
    direction: Vec3,
    shooter: PlayerState,
    currentTarget: PlayerState,
    historicalTarget: PlayerState,
    targetSlot: 0 | 1,
    weaponDamage: number,
    maxRange: number
  ): ShotResult | null {
    // Validate target states
    if (historicalTarget.lifeState !== LIFE_ALIVE) return null;
    if (currentTarget.lifeState !== LIFE_ALIVE) return null;

    // Check hits
    const worldHit = this.raycast.raycastWorld(origin, direction, maxRange);
    const playerHit = this.raycast.raycastCapsule(
      origin,
      direction,
      historicalTarget.pos,
      PlayerCapsule.hitboxRadius,
      PlayerCapsule.totalHeight,
      maxRange
    );

    // Did we hit player before world geometry?
    if (!playerHit.hit || (worldHit.hit && worldHit.distance < playerHit.distance)) {
      return null;
    }

    // Apply damage to current target
    currentTarget.health = Math.max(0, currentTarget.health - weaponDamage);

    const killed = currentTarget.health <= 0;
    if (killed) {
      currentTarget.lifeState = LIFE_DEAD;
      shooter.kills++;
      currentTarget.deaths++;
    }

    return {
      hit: true,
      damage: weaponDamage,
      killed,
      targetSlot,
    };
  }
}
