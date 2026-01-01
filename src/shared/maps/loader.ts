import type { Vec3 } from "../types";
import { ARENA_MAP } from "./arena";
import type {
  AABBCollider,
  CylinderCollider,
  RampCollider,
  SpawnRegion,
  VisualProp,
} from "./types";

/**
 * Get all AABB colliders
 */
export function getAABBColliders(): AABBCollider[] {
  return ARENA_MAP.colliders
    .filter((obj) => obj.collider.type === "aabb")
    .map((obj) => obj.collider as AABBCollider);
}

/**
 * Get all ramp colliders
 */
export function getRampColliders(): RampCollider[] {
  return ARENA_MAP.colliders
    .filter((obj) => obj.collider.type === "ramp")
    .map((obj) => obj.collider as RampCollider);
}

/**
 * Get all cylinder colliders
 */
export function getCylinderColliders(): CylinderCollider[] {
  return ARENA_MAP.colliders
    .filter((obj) => obj.collider.type === "cylinder")
    .map((obj) => obj.collider as CylinderCollider);
}

/**
 * Get spawn regions for a specific team
 */
function getSpawnsForTeam(team: number): SpawnRegion[] {
  return ARENA_MAP.spawns.filter((s) => s.team === undefined || s.team === team);
}

/**
 * Pick a spawn point from a region
 * Returns position and yaw
 */
export function pickSpawnPoint(team: number): { pos: Vec3; yaw: number } {
  const spawns = getSpawnsForTeam(team);

  if (spawns.length === 0) {
    // Fallback to default positions
    const fallbackX = team === 0 ? -12 : 12;
    const fallbackYaw = team === 0 ? 0 : Math.PI;
    return {
      pos: { x: fallbackX, y: 0.9, z: 0 },
      yaw: fallbackYaw,
    };
  }

  // Sort by priority (highest first), then pick randomly from top priority
  const sorted = [...spawns].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  const topPriority = sorted[0]!.priority ?? 0;
  const topSpawns = sorted.filter((s) => (s.priority ?? 0) === topPriority);

  // Pick random spawn region
  const spawn = topSpawns[Math.floor(Math.random() * topSpawns.length)]!;

  // Pick random point within bounds
  const pos: Vec3 = {
    x: spawn.bounds.min.x + Math.random() * (spawn.bounds.max.x - spawn.bounds.min.x),
    y: spawn.bounds.min.y + 0.9, // Offset for player height
    z: spawn.bounds.min.z + Math.random() * (spawn.bounds.max.z - spawn.bounds.min.z),
  };

  return { pos, yaw: spawn.yaw };
}

/**
 * Get visual props from the current map
 */
export function getVisualProps(): VisualProp[] {
  return ARENA_MAP.visuals ?? [];
}
