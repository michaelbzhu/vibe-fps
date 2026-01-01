import type { Vec3 } from "../types";

/**
 * Axis-Aligned Bounding Box collider
 */
export interface AABBCollider {
  type: "aabb";
  min: Vec3;
  max: Vec3;
}

/**
 * Ramp/slope collider - a triangular prism for walkable slopes
 *
 * The ramp forms a right triangle when viewed from the side:
 * - `base` is the bottom corner where the ramp starts (low point)
 * - `size` defines the width (x), height (y), and depth (z) of the bounding box
 * - `direction` specifies which axis the ramp rises along
 *
 * Example for direction "x+":
 *   Side view (looking from -Z):
 *       ___
 *      /|    <- top at base.x + size.x
 *     / |
 *    /__|    <- bottom at base.x
 *
 *   The ramp surface is walkable and the slope angle is atan(size.y / size.[x|z])
 */
export interface RampCollider {
  type: "ramp";
  base: Vec3;
  size: Vec3;
  direction: "x+" | "x-" | "z+" | "z-";
}

/**
 * Cylinder collider - for pillars, barrels, etc.
 */
export interface CylinderCollider {
  type: "cylinder";
  center: Vec3;
  radius: number;
  height: number;
}

/**
 * Union type for all collider types
 */
export type Collider = AABBCollider | RampCollider | CylinderCollider;

/**
 * A collision object
 */
export interface CollisionObject {
  collider: Collider;
  tag?: string; // Optional identifier (e.g., "floor", "wall", "cover")
}

/**
 * Spawn region - an area where players can spawn
 *
 * Instead of fixed points, spawns are regions. The spawn system picks
 * a random point within the bounds, validates line-of-sight, and places
 * the player there.
 */
export interface SpawnRegion {
  team?: number; // 0 = host, 1 = guest, undefined = any
  bounds: {
    min: Vec3;
    max: Vec3;
  };
  yaw: number; // Default facing direction (radians)
  priority?: number; // Higher = preferred (default 0)
}

/**
 * Visual prop - decorative object that doesn't affect physics
 */
export interface VisualProp {
  model: string; // Model identifier (e.g., "crate", "barrel", "tree")
  position: Vec3;
  rotation?: Vec3; // Euler angles in radians
  scale?: Vec3 | number; // Uniform or per-axis scale
  color?: number; // Hex color override
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/**
 * Map bounds - the playable area
 */
export interface MapBounds {
  min: Vec3;
  max: Vec3;
}

/**
 * Complete map data structure
 */
export interface MapData {
  // Metadata
  name: string;
  version: number;
  author?: string;
  description?: string;

  // Geometry
  bounds: MapBounds;
  colliders: CollisionObject[];
  spawns: SpawnRegion[];

  // Visuals (optional)
  visuals?: VisualProp[];

  // Lighting overrides (optional)
  lighting?: {
    ambientColor?: number;
    ambientIntensity?: number;
    sunColor?: number;
    sunIntensity?: number;
    sunPosition?: Vec3;
    skyColor?: number;
    groundColor?: number;
  };
}
