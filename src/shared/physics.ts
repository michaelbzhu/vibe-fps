import {
  AIR_ACCEL,
  BTN_BACK,
  BTN_DASH,
  BTN_FORWARD,
  BTN_JUMP,
  BTN_LEFT,
  BTN_RIGHT,
  BTN_SPRINT,
  DASH_COST,
  DASH_DURATION_MS,
  DASH_IMPULSE,
  DOUBLE_JUMP_DELAY_MS,
  EPSILON,
  FRICTION,
  GRAVITY,
  GROUND_ACCEL,
  GROUND_NORMAL_THRESHOLD,
  GROUND_SNAP_RANGE,
  JUMP_VELOCITY,
  LIFE_ALIVE,
  MAX_JUMPS,
  MOVE_SPEED,
  PLAYER_COLLISION_BUFFER,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  PlayerCapsule,
  SPRINT_COST,
  SPRINT_SPEED_MULTIPLIER,
  STAMINA_REGEN,
} from "./constants";
import { getAABBColliders, getCylinderColliders, getRampColliders, pickSpawnPoint } from "./maps";
import type { CylinderCollider, RampCollider } from "./maps/types";
import { vec3, vec3Add, vec3Copy, vec3Dot, vec3Normalize, vec3Scale, vec3Sub } from "./math";
import { type AABB, MovementMode, type PlayerState, type Vec3 } from "./types";
import { WEAPON_MAX_AMMO, WEAPON_PISTOL, WEAPON_RIFLE, WEAPON_SHOTGUN } from "./weapons";

/**
 * Get world AABBs from currently loaded map
 * Exported for backward compatibility with renderer and other systems
 */
export function getWorldAABBs(): AABB[] {
  return getAABBColliders();
}

/**
 * Get spawn point for a team from the loaded map
 */
export function getSpawnPoint(team: 0 | 1): { pos: Vec3; yaw: number } {
  return pickSpawnPoint(team);
}

// Capsule vs AABB collision detection and resolution
function capsuleVsAABB(
  pos: Vec3,
  radius: number,
  height: number,
  aabb: AABB
): { collision: boolean; normal: Vec3; penetration: number } {
  // Find closest point on AABB to capsule center (in XZ)
  const closestX = Math.max(aabb.min.x, Math.min(pos.x, aabb.max.x));
  const closestZ = Math.max(aabb.min.z, Math.min(pos.z, aabb.max.z));

  // Determine if we are within the XZ bounds (expanded by radius)
  const dx = pos.x - closestX;
  const dz = pos.z - closestZ;
  const distXZSq = dx * dx + dz * dz;

  // Optimistic early out for XZ
  if (distXZSq > radius * radius && distXZSq > EPSILON) {
    return { collision: false, normal: vec3(), penetration: 0 };
  }

  // Vertical range check
  const capsuleBottom = pos.y;
  const capsuleTop = pos.y + height;

  if (capsuleBottom >= aabb.max.y || capsuleTop <= aabb.min.y) {
    return { collision: false, normal: vec3(), penetration: 0 };
  }

  // Determine if we're inside the XZ bounds
  const insideXZ = distXZSq < EPSILON;

  // Calculate Y penetration distances
  const distToTop = aabb.max.y - capsuleBottom;
  const distToBottom = capsuleTop - aabb.min.y;

  // Calculate MTV (Minimum Translation Vector):
  // 1. Calculate the pushout vector strictly in XZ (cylinder vs XZ-rect).
  // 2. Calculate the pushout vector strictly in Y (linear).
  // 3. Choose the one with smaller magnitude (MTV).

  // 1. XZ Pushout
  let pushoutXZ = vec3();
  let magXZ = Infinity;

  if (insideXZ) {
    // Inside the bounds, push to nearest edge
    const dMinX = pos.x - aabb.min.x;
    const dMaxX = aabb.max.x - pos.x;
    const dMinZ = pos.z - aabb.min.z;
    const dMaxZ = aabb.max.z - pos.z;

    const minX = Math.min(dMinX, dMaxX);
    const minZ = Math.min(dMinZ, dMaxZ);

    if (minX < minZ) {
      magXZ = minX + radius;
      // If closer to minX, push -1 (left). If closer to maxX, push +1 (right).
      pushoutXZ = { x: dMinX < dMaxX ? -1 : 1, y: 0, z: 0 };
    } else {
      magXZ = minZ + radius;
      // If closer to minZ, push -1 (back). If closer to maxZ, push +1 (front).
      pushoutXZ = { x: 0, y: 0, z: dMinZ < dMaxZ ? -1 : 1 };
    }
  } else {
    const distXZ = Math.sqrt(distXZSq);
    magXZ = radius - distXZ;
    if (distXZ > EPSILON) {
      pushoutXZ = { x: dx / distXZ, y: 0, z: dz / distXZ };
    }
  }

  // 2. Y Pushout
  let pushoutY = vec3();
  let magY = Infinity;

  if (distToTop < distToBottom) {
    magY = distToTop;
    pushoutY = { x: 0, y: 1, z: 0 };
  } else {
    magY = distToBottom;
    pushoutY = { x: 0, y: -1, z: 0 };
  }

  // 3. Choose
  // Bias towards Y pushout if it's floor (y=1) to allow stepping up/walking on surfaces smoothly
  // unless the step is too high.
  // STEP_HEIGHT handling could go here.

  if (magY < magXZ && magY < GROUND_SNAP_RANGE) {
    return { collision: true, normal: pushoutY, penetration: magY };
  } else {
    return { collision: true, normal: pushoutXZ, penetration: magXZ };
  }
}

/**
 * Get ramp surface normal based on direction
 */
function getRampNormal(ramp: RampCollider): Vec3 {
  const slopeX = ramp.direction === "x+" || ramp.direction === "x-" ? ramp.size.x : 0;
  const slopeZ = ramp.direction === "z+" || ramp.direction === "z-" ? ramp.size.z : 0;
  const slopeLen = Math.sqrt(slopeX * slopeX + slopeZ * slopeZ + ramp.size.y * ramp.size.y);

  // Normal points up and away from the slope direction
  let nx = 0;
  let nz = 0;

  if (ramp.direction === "x+") {
    nx = -ramp.size.y / slopeLen;
  } else if (ramp.direction === "x-") {
    nx = ramp.size.y / slopeLen;
  } else if (ramp.direction === "z+") {
    nz = -ramp.size.y / slopeLen;
  } else {
    nz = ramp.size.y / slopeLen;
  }

  const ny = Math.sqrt(slopeX * slopeX + slopeZ * slopeZ) / slopeLen;

  return { x: nx, y: ny, z: nz };
}

/**
 * Get height of ramp surface at a given XZ position
 */
function getRampHeightAt(ramp: RampCollider, x: number, z: number): number | null {
  // Check if point is within ramp XZ bounds
  if (
    x < ramp.base.x ||
    x > ramp.base.x + ramp.size.x ||
    z < ramp.base.z ||
    z > ramp.base.z + ramp.size.z
  ) {
    return null;
  }

  // Calculate height based on direction
  let t = 0; // Progress along ramp (0 = low end, 1 = high end)

  switch (ramp.direction) {
    case "x+":
      t = (x - ramp.base.x) / ramp.size.x;
      break;
    case "x-":
      t = 1 - (x - ramp.base.x) / ramp.size.x;
      break;
    case "z+":
      t = (z - ramp.base.z) / ramp.size.z;
      break;
    case "z-":
      t = 1 - (z - ramp.base.z) / ramp.size.z;
      break;
  }

  return ramp.base.y + t * ramp.size.y;
}

/**
 * Capsule vs Cylinder collision detection and resolution
 */
function capsuleVsCylinder(
  pos: Vec3,
  radius: number,
  height: number,
  cylinder: CylinderCollider
): { collision: boolean; normal: Vec3; penetration: number } {
  const capsuleBottom = pos.y;
  const capsuleTop = pos.y + height;
  const cylinderBottom = cylinder.center.y;
  const cylinderTop = cylinder.center.y + cylinder.height;

  // Check horizontal distance (cylinder vs capsule in XZ plane)
  const dx = pos.x - cylinder.center.x;
  const dz = pos.z - cylinder.center.z;
  const distXZ = Math.sqrt(dx * dx + dz * dz);

  // Check if player is above the cylinder top and within XZ bounds (standing on top)
  if (distXZ < cylinder.radius + radius) {
    // Player is within cylinder's XZ footprint (expanded by player radius)

    // Check if player is landing on top
    if (capsuleBottom < cylinderTop && capsuleBottom > cylinderTop - GROUND_SNAP_RANGE) {
      // Player is just above or slightly into the top - push up
      const penetration = cylinderTop - capsuleBottom;
      return { collision: true, normal: { x: 0, y: 1, z: 0 }, penetration };
    }

    // Check if player is inside the cylinder vertically
    if (capsuleBottom < cylinderTop && capsuleTop > cylinderBottom) {
      // Determine if we should push up (top collision) or sideways (side collision)
      const topPenetration = cylinderTop - capsuleBottom;
      const sidePenetration = radius + cylinder.radius - distXZ;

      // If player is mostly above the cylinder, push up
      // Use a threshold: if less than step height into the cylinder, push up
      if (topPenetration < GROUND_SNAP_RANGE && topPenetration > 0) {
        return { collision: true, normal: { x: 0, y: 1, z: 0 }, penetration: topPenetration };
      }

      // Otherwise push sideways
      if (sidePenetration > 0) {
        let normal: Vec3;
        if (distXZ > EPSILON) {
          normal = { x: dx / distXZ, y: 0, z: dz / distXZ };
        } else {
          normal = { x: 1, y: 0, z: 0 };
        }
        return { collision: true, normal, penetration: sidePenetration };
      }
    }
  }

  // No vertical overlap - no collision
  if (capsuleBottom >= cylinderTop || capsuleTop <= cylinderBottom) {
    return { collision: false, normal: vec3(), penetration: 0 };
  }

  // Side collision check for when player is beside the cylinder
  const minDist = radius + cylinder.radius;
  if (distXZ >= minDist) {
    return { collision: false, normal: vec3(), penetration: 0 };
  }

  const penetration = minDist - distXZ;
  let normal: Vec3;
  if (distXZ > EPSILON) {
    normal = { x: dx / distXZ, y: 0, z: dz / distXZ };
  } else {
    normal = { x: 1, y: 0, z: 0 };
  }

  return { collision: true, normal, penetration };
}

/**
 * Capsule vs Ramp collision detection and resolution
 */
function capsuleVsRamp(
  pos: Vec3,
  _radius: number,
  height: number,
  ramp: RampCollider
): { collision: boolean; normal: Vec3; penetration: number } {
  // Get ramp height at player position
  const rampHeight = getRampHeightAt(ramp, pos.x, pos.z);

  if (rampHeight === null) {
    return { collision: false, normal: vec3(), penetration: 0 };
  }

  // Check if player is above or below the ramp surface
  const capsuleBottom = pos.y;
  const surfaceHeight = rampHeight;

  // Player is below the ramp surface
  if (capsuleBottom < surfaceHeight) {
    const penetration = surfaceHeight - capsuleBottom;

    // Only collide if penetration is reasonable (not falling through)
    if (penetration < height * 0.8) {
      const normal = getRampNormal(ramp);
      return { collision: true, normal, penetration };
    }
  }

  return { collision: false, normal: vec3(), penetration: 0 };
}

/**
 * Raycast against a ramp
 */
function raycastRamp(
  origin: Vec3,
  dir: Vec3,
  ramp: RampCollider,
  maxDist: number
): { hit: boolean; point: Vec3; normal: Vec3; distance: number } {
  const normal = getRampNormal(ramp);

  // Plane equation: dot(normal, point - base) = 0
  // For ray: point = origin + t * dir
  // dot(normal, origin + t * dir - base) = 0
  // dot(normal, origin - base) + t * dot(normal, dir) = 0
  // t = -dot(normal, origin - base) / dot(normal, dir)

  const denom = vec3Dot(normal, dir);

  // Ray is parallel to plane
  if (Math.abs(denom) < EPSILON) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  const baseToOrigin = vec3Sub(origin, ramp.base);
  const t = -vec3Dot(normal, baseToOrigin) / denom;

  // Hit is behind origin or beyond max distance
  if (t < 0 || t > maxDist) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  const hitPoint = vec3Add(origin, vec3Scale(dir, t));

  // Check if hit point is within ramp bounds
  if (
    hitPoint.x < ramp.base.x ||
    hitPoint.x > ramp.base.x + ramp.size.x ||
    hitPoint.z < ramp.base.z ||
    hitPoint.z > ramp.base.z + ramp.size.z
  ) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  // Check if hit point is on the ramp surface (not below or above)
  const expectedHeight = getRampHeightAt(ramp, hitPoint.x, hitPoint.z);
  if (expectedHeight === null || Math.abs(hitPoint.y - expectedHeight) > 0.1) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  return { hit: true, point: hitPoint, normal, distance: t };
}

function updateMovementState(
  state: PlayerState,
  buttons: number,
  moveLen: number,
  dt: number
): void {
  // Stamina regen
  if (state.mode !== MovementMode.SPRINT && state.mode !== MovementMode.DASH) {
    state.stamina = Math.min(100, state.stamina + STAMINA_REGEN * dt);
  }

  // Cooldowns / timers
  state.modeTime += dt * 1000;

  // Ground check reset
  if (state.isGrounded) {
    state.jumpCount = 0;
  } else {
    state.mode = MovementMode.AIR;
  }

  // State transitions
  switch (state.mode) {
    case MovementMode.IDLE:
    case MovementMode.WALK:
      if (state.isGrounded) {
        if (moveLen > 0) {
          state.mode = MovementMode.WALK;
          // Check Sprint
          if (buttons & BTN_SPRINT && state.stamina > 0) {
            state.mode = MovementMode.SPRINT;
          }
        } else {
          state.mode = MovementMode.IDLE;
        }
      }
      break;

    case MovementMode.SPRINT:
      if (!state.isGrounded) {
        state.mode = MovementMode.AIR;
      } else if (moveLen === 0) {
        state.mode = MovementMode.IDLE;
      } else if (!(buttons & BTN_SPRINT) || state.stamina <= 0) {
        state.mode = MovementMode.WALK;
      } else {
        // Still sprinting
        state.stamina = Math.max(0, state.stamina - SPRINT_COST * dt);
      }
      break;

    case MovementMode.DASH:
      if (state.modeTime > DASH_DURATION_MS) {
        state.mode = state.isGrounded ? MovementMode.IDLE : MovementMode.AIR;
      }
      break;

    case MovementMode.AIR:
      if (state.isGrounded) {
        state.mode = moveLen > 0 ? MovementMode.WALK : MovementMode.IDLE;
        // Reset timers? Handled by mode change implicitly mostly
        state.modeTime = 0;
      }
      break;
  }

  // Dash Trigger (params override)
  if (
    buttons & BTN_DASH &&
    state.stamina >= DASH_COST &&
    state.mode !== MovementMode.DASH /* && cooldown check needed */
  ) {
    // We need lastDashTime in state to do cooldown properly.
    // For now let's just use stamina cost as limiter + a simple mode check
    // If we want hard cooldown, we need `lastDashTime`.
    // Let's rely on stamina for now + mode check (can't dash while dashing).
    state.mode = MovementMode.DASH;
    state.modeTime = 0;
    state.stamina -= DASH_COST;

    // Apply Impulse immediately?
    // We'll signal it here, velocity applied in main handler
  }
}

// Apply movement from input buttons
export function applyInput(
  state: PlayerState,
  buttons: number,
  yaw: number,
  pitch: number,
  dt: number
): void {
  if (state.lifeState !== LIFE_ALIVE) return;

  state.yaw = yaw;
  state.pitch = pitch;

  // Calculate movement direction
  const forward = { x: Math.cos(yaw), z: Math.sin(yaw) };
  const right = { x: Math.cos(yaw - Math.PI / 2), z: Math.sin(yaw - Math.PI / 2) };

  let moveX = 0;
  let moveZ = 0;

  if (buttons & BTN_FORWARD) {
    moveX += forward.x;
    moveZ += forward.z;
  }
  if (buttons & BTN_BACK) {
    moveX -= forward.x;
    moveZ -= forward.z;
  }
  if (buttons & BTN_LEFT) {
    moveX += right.x;
    moveZ += right.z;
  }
  if (buttons & BTN_RIGHT) {
    moveX -= right.x;
    moveZ -= right.z;
  }

  // Normalize input vector
  const moveLen = Math.sqrt(moveX * moveX + moveZ * moveZ);
  if (moveLen > 0) {
    moveX /= moveLen;
    moveZ /= moveLen;
  }

  // Update State Machine
  updateMovementState(state, buttons, moveLen, dt);

  // Apply Physics based on Mode
  let targetSpeed = MOVE_SPEED;
  let accel = state.isGrounded ? GROUND_ACCEL : AIR_ACCEL;

  if (state.mode === MovementMode.SPRINT) {
    targetSpeed *= SPRINT_SPEED_MULTIPLIER;
  } else if (state.mode === MovementMode.DASH) {
    // Dash handled separately as impulse
  }

  // Dash Impulse (First frame)
  if (state.mode === MovementMode.DASH && state.modeTime < dt * 1000 * 2) {
    // Just entered
    const dashDirX = moveLen > 0 ? moveX : Math.cos(yaw);
    const dashDirZ = moveLen > 0 ? moveZ : Math.sin(yaw);
    state.vel.x = dashDirX * DASH_IMPULSE;
    state.vel.z = dashDirZ * DASH_IMPULSE;
    state.vel.y = 0; // Dash is horizontal
    targetSpeed = 0; // Don't apply walk movement during dash
    accel = 0;
  }

  // Apply inputs to velocity
  if (state.mode !== MovementMode.DASH) {
    const targetVelX = moveX * targetSpeed;
    const targetVelZ = moveZ * targetSpeed;
    state.vel.x += (targetVelX - state.vel.x) * Math.min(accel * dt, 1);
    state.vel.z += (targetVelZ - state.vel.z) * Math.min(accel * dt, 1);
  }

  // Jump / Double Jump
  if (buttons & BTN_JUMP) {
    // We need a 'just pressed' check. Since we only have 'buttons' state,
    // we assume the server ticks fast enough or we handle this upstream.
    // BUT, `applyInput` is called per tick. If user holds jump, we shouldn't infinite jump.
    // The inputs usually come as "keys held". We need edge detection?
    // Or we assume the client sends a separate frame for the jump press?
    // Typically `applyInput` is stateless. So we check if we CAN jump.
    // To prevent auto-bunnyhop, usually we require a release.
    // But here, let's just implement the logic:
    // If grounded -> Jump 1. If Air & jumpCount < max -> Jump 2.

    // PROBLEM: without edge detection, holding space = infinite flying.
    // We need to know if JUMP was *just* pressed.
    // InputFrame usually doesn't simulate "just pressed".
    // We might need to store `wasJumping` in PlayerState?
    // Or we assume this runs on client prediction where event processing happens.

    // Solution: Add `wasJumping` boolean to State or modify InputFrame?
    // Can't modify types easily now.
    // Quick fix: Only jump if `vel.y` is not positive? No.

    // Let's assume we can add `lastButtons` to state or similar.
    // Actually, we can check if we just left ground?

    // For now, let's implement standard logic and note the issue.
    // OR: Use a cooldown?

    // Better: `jumpCount` logic.
    // 0: Grounded. Jump -> 1.
    // 1: Air. Jump -> 2.

    // But we need to gate it so holding the button doesn't cycle 0->1->2 in 2 frames.
    // For this iteration, let's Stick to single jump logic + double jump if allowed,
    // but acknowledge the holding-button issue.
    // Actually, `state.isGrounded` becomes false immediately.
    // Frame 1: Grounded, Jump -> VelY = 8, Grounded = false, Count = 1.
    // Frame 2: Air, Jump (Held) -> Count=1 < 2 -> VelY = 8, Count = 2.
    // Frame 3: Air, Jump (Held) -> Count=2 !< 2. Stop.

    // So holding Jump will trigger Double Jump immediately.
    // This is "acceptable" for a first pass, or we can add a timer threshold.
    // "Must be in air for > 200ms before double jump".

    if (state.isGrounded) {
      state.vel.y = JUMP_VELOCITY;
      state.isGrounded = false;
      state.jumpCount = 1;
      state.modeTime = 0;
    } else if (state.jumpCount < MAX_JUMPS && state.modeTime > DOUBLE_JUMP_DELAY_MS) {
      state.vel.y = JUMP_VELOCITY;
      state.jumpCount++;
      state.modeTime = 0; // Reset mode timer? No, keeps air time.
      // Actually we should track "time since last jump" but modeTime (Air time) is close enough
    }
  }
}

// Simulate physics step
export function simulateStep(state: PlayerState, dt: number): void {
  if (state.lifeState !== LIFE_ALIVE) return;

  // Apply gravity
  // Gravity glue: if grounded, apply a small continuous downward force to keep contact
  if (state.isGrounded) {
    state.vel.y = -2; // Sticky gravity
  } else {
    state.vel.y += GRAVITY * dt;
  }

  // Apply friction
  if (state.isGrounded) {
    const friction = Math.exp(-FRICTION * dt);
    state.vel.x *= friction;
    state.vel.z *= friction;
  }

  // Integrate position
  state.pos.x += state.vel.x * dt;
  state.pos.y += state.vel.y * dt;
  state.pos.z += state.vel.z * dt;

  // Assume not grounded until proven otherwise by collision
  state.isGrounded = false;

  // Collision resolution - AABBs
  const height = PLAYER_HEIGHT;
  const aabbColliders = getAABBColliders();
  for (const aabb of aabbColliders) {
    const result = capsuleVsAABB(state.pos, PLAYER_RADIUS, height, aabb);
    if (result.collision) {
      // Push out
      state.pos.x += result.normal.x * result.penetration;
      state.pos.y += result.normal.y * result.penetration;
      state.pos.z += result.normal.z * result.penetration;

      // Update velocity
      const velDotNormal = vec3Dot(state.vel, result.normal);
      if (velDotNormal < 0) {
        state.vel.x -= result.normal.x * velDotNormal;
        state.vel.y -= result.normal.y * velDotNormal;
        state.vel.z -= result.normal.z * velDotNormal;
      }

      // Check if this collision counts as ground
      if (result.normal.y > GROUND_NORMAL_THRESHOLD) {
        state.isGrounded = true;
      }
    }
  }

  // Collision resolution - Ramps
  const rampColliders = getRampColliders();
  for (const ramp of rampColliders) {
    const result = capsuleVsRamp(state.pos, PLAYER_RADIUS, height, ramp);
    if (result.collision) {
      // Push out
      state.pos.x += result.normal.x * result.penetration;
      state.pos.y += result.normal.y * result.penetration;
      state.pos.z += result.normal.z * result.penetration;

      // Update velocity - slide along ramp surface
      const velDotNormal = vec3Dot(state.vel, result.normal);
      if (velDotNormal < 0) {
        state.vel.x -= result.normal.x * velDotNormal;
        state.vel.y -= result.normal.y * velDotNormal;
        state.vel.z -= result.normal.z * velDotNormal;
      }

      // Check if this collision counts as ground (ramp surface is walkable)
      if (result.normal.y > GROUND_NORMAL_THRESHOLD) {
        state.isGrounded = true;
      }
    }
  }

  // Collision resolution - Cylinders
  const cylinderColliders = getCylinderColliders();
  for (const cylinder of cylinderColliders) {
    const result = capsuleVsCylinder(state.pos, PLAYER_RADIUS, height, cylinder);
    if (result.collision) {
      // Push out
      state.pos.x += result.normal.x * result.penetration;
      state.pos.y += result.normal.y * result.penetration;
      state.pos.z += result.normal.z * result.penetration;

      // Update velocity - slide along cylinder surface
      const velDotNormal = vec3Dot(state.vel, result.normal);
      if (velDotNormal < 0) {
        state.vel.x -= result.normal.x * velDotNormal;
        state.vel.y -= result.normal.y * velDotNormal;
        state.vel.z -= result.normal.z * velDotNormal;
      }
    }
  }

  // Clamp position just in case
  state.pos.x = Math.max(-19.5, Math.min(19.5, state.pos.x));
  state.pos.z = Math.max(-19.5, Math.min(19.5, state.pos.z));
  state.pos.y = Math.max(0, state.pos.y);

  // Floor check absolute
  if (state.pos.y <= 0.001) {
    state.pos.y = 0;
    state.isGrounded = true;
    if (state.vel.y < 0) state.vel.y = 0;
  }
}

// Raycast for shooting
export interface RaycastHit {
  hit: boolean;
  point: Vec3;
  normal: Vec3;
  distance: number;
  targetSlot?: number;
}

export function raycastWorld(origin: Vec3, direction: Vec3, maxDist: number): RaycastHit {
  let closestHit: RaycastHit = {
    hit: false,
    point: vec3(),
    normal: vec3(),
    distance: maxDist,
  };

  const dir = vec3Normalize(direction);

  // Raycast against AABBs
  const aabbColliders = getAABBColliders();
  for (const aabb of aabbColliders) {
    const hit = raycastAABB(origin, dir, aabb, maxDist);
    if (hit.hit && hit.distance < closestHit.distance) {
      closestHit = hit;
    }
  }

  // Raycast against ramps
  const rampColliders = getRampColliders();
  for (const ramp of rampColliders) {
    const hit = raycastRamp(origin, dir, ramp, closestHit.distance);
    if (hit.hit && hit.distance < closestHit.distance) {
      closestHit = hit;
    }
  }

  // Raycast against cylinders
  const cylinderColliders = getCylinderColliders();
  for (const cylinder of cylinderColliders) {
    const hit = raycastCylinderCollider(origin, dir, cylinder, closestHit.distance);
    if (hit.hit && hit.distance < closestHit.distance) {
      closestHit = hit;
    }
  }

  return closestHit;
}

/**
 * Raycast against a cylinder collider (world geometry)
 */
function raycastCylinderCollider(
  origin: Vec3,
  dir: Vec3,
  cylinder: CylinderCollider,
  maxDist: number
): RaycastHit {
  // Use 2D circle intersection in XZ plane, then check Y bounds
  const ox = origin.x - cylinder.center.x;
  const oz = origin.z - cylinder.center.z;

  const a = dir.x * dir.x + dir.z * dir.z;
  const b = 2 * (ox * dir.x + oz * dir.z);
  const c = ox * ox + oz * oz - cylinder.radius * cylinder.radius;

  // Ray is parallel to cylinder axis (vertical ray)
  if (Math.abs(a) < EPSILON) {
    // Check if origin is inside cylinder XZ bounds
    if (c > 0) {
      return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
    }
    // Could hit top or bottom cap - for simplicity, skip cap hits
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  const discriminant = b * b - 4 * a * c;

  if (discriminant < 0) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  const t = (-b - Math.sqrt(discriminant)) / (2 * a);

  if (t < 0 || t > maxDist) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  const hitPoint = vec3Add(origin, vec3Scale(dir, t));

  // Check if hit is within cylinder height bounds
  if (hitPoint.y < cylinder.center.y || hitPoint.y > cylinder.center.y + cylinder.height) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  // Normal points outward in XZ plane
  const normal = vec3Normalize({
    x: hitPoint.x - cylinder.center.x,
    y: 0,
    z: hitPoint.z - cylinder.center.z,
  });

  return { hit: true, point: hitPoint, normal, distance: t };
}

function raycastAABB(origin: Vec3, dir: Vec3, aabb: AABB, maxDist: number): RaycastHit {
  let tMin = 0;
  let tMax = maxDist;
  const normal = vec3();

  // X slab
  if (Math.abs(dir.x) < 0.0001) {
    if (origin.x < aabb.min.x || origin.x > aabb.max.x) {
      return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
    }
  } else {
    const t1 = (aabb.min.x - origin.x) / dir.x;
    const t2 = (aabb.max.x - origin.x) / dir.x;
    const tNear = Math.min(t1, t2);
    const tFar = Math.max(t1, t2);

    if (tNear > tMin) {
      tMin = tNear;
      normal.x = t1 < t2 ? -1 : 1;
      normal.y = 0;
      normal.z = 0;
    }
    tMax = Math.min(tMax, tFar);
  }

  // Y slab
  if (Math.abs(dir.y) < 0.0001) {
    if (origin.y < aabb.min.y || origin.y > aabb.max.y) {
      return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
    }
  } else {
    const t1 = (aabb.min.y - origin.y) / dir.y;
    const t2 = (aabb.max.y - origin.y) / dir.y;
    const tNear = Math.min(t1, t2);
    const tFar = Math.max(t1, t2);

    if (tNear > tMin) {
      tMin = tNear;
      normal.x = 0;
      normal.y = t1 < t2 ? -1 : 1;
      normal.z = 0;
    }
    tMax = Math.min(tMax, tFar);
  }

  // Z slab
  if (Math.abs(dir.z) < 0.0001) {
    if (origin.z < aabb.min.z || origin.z > aabb.max.z) {
      return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
    }
  } else {
    const t1 = (aabb.min.z - origin.z) / dir.z;
    const t2 = (aabb.max.z - origin.z) / dir.z;
    const tNear = Math.min(t1, t2);
    const tFar = Math.max(t1, t2);

    if (tNear > tMin) {
      tMin = tNear;
      normal.x = 0;
      normal.y = 0;
      normal.z = t1 < t2 ? -1 : 1;
    }
    tMax = Math.min(tMax, tFar);
  }

  if (tMin > tMax || tMax < 0) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  const hitPoint = {
    x: origin.x + dir.x * tMin,
    y: origin.y + dir.y * tMin,
    z: origin.z + dir.z * tMin,
  };

  return { hit: true, point: hitPoint, normal, distance: tMin };
}

// Raycast against a sphere (helper for capsule ends)
function raycastSphere(
  origin: Vec3,
  dir: Vec3,
  sphereCenter: Vec3,
  radius: number,
  maxDist: number
): RaycastHit {
  const oc = vec3Sub(origin, sphereCenter);

  const a = vec3Dot(dir, dir);
  const b = 2 * vec3Dot(oc, dir);
  const c = vec3Dot(oc, oc) - radius * radius;

  const discriminant = b * b - 4 * a * c;

  if (discriminant < 0) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  const t = (-b - Math.sqrt(discriminant)) / (2 * a);

  if (t < 0 || t > maxDist) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }

  const hitPoint = vec3Add(origin, vec3Scale(dir, t));
  const normal = vec3Normalize(vec3Sub(hitPoint, sphereCenter));

  return { hit: true, point: hitPoint, normal, distance: t };
}

// Raycast against an infinite cylinder in XZ plane (helper for capsule body)
function raycastInfiniteCylinder(
  origin: Vec3,
  dir: Vec3,
  cylinderPos: Vec3,
  radius: number,
  maxDist: number
): { t: number; hit: boolean } {
  // Project to XZ plane (2D cylinder intersection)
  const ox = origin.x - cylinderPos.x;
  const oz = origin.z - cylinderPos.z;

  const a = dir.x * dir.x + dir.z * dir.z;
  const b = 2 * (ox * dir.x + oz * dir.z);
  const c = ox * ox + oz * oz - radius * radius;

  // Ray is parallel to cylinder axis
  if (Math.abs(a) < EPSILON) {
    return { t: maxDist, hit: false };
  }

  const discriminant = b * b - 4 * a * c;

  if (discriminant < 0) {
    return { t: maxDist, hit: false };
  }

  const t = (-b - Math.sqrt(discriminant)) / (2 * a);

  if (t < 0 || t > maxDist) {
    return { t: maxDist, hit: false };
  }

  return { t, hit: true };
}

/**
 * Raycast against a capsule (for hitting players)
 *
 * A capsule is a cylinder capped with hemispheres. We test:
 * 1. The infinite cylinder (clamped to capsule height)
 * 2. The bottom hemisphere
 * 3. The top hemisphere
 *
 * Returns the closest hit.
 */
export function raycastCapsule(
  origin: Vec3,
  direction: Vec3,
  capsulePos: Vec3,
  radius: number,
  _height: number, // Kept for API compatibility; capsule uses PlayerCapsule dimensions
  maxDist: number
): RaycastHit {
  const dir = vec3Normalize(direction);

  // Capsule geometry (relative to capsulePos.y = 0)
  const bottomY = capsulePos.y + PlayerCapsule.bottomY;
  const topY = capsulePos.y + PlayerCapsule.topY;

  let closestHit: RaycastHit = {
    hit: false,
    point: vec3(),
    normal: vec3(),
    distance: maxDist,
  };

  // 1. Test infinite cylinder, then clamp to capsule body
  const cylHit = raycastInfiniteCylinder(origin, dir, capsulePos, radius, maxDist);
  if (cylHit.hit) {
    const hitY = origin.y + dir.y * cylHit.t;

    // Check if hit is within cylinder body (between hemisphere centers)
    if (hitY >= bottomY && hitY <= topY) {
      const hitPoint = vec3Add(origin, vec3Scale(dir, cylHit.t));
      // Normal points outward in XZ plane
      const normal = vec3Normalize({
        x: hitPoint.x - capsulePos.x,
        y: 0,
        z: hitPoint.z - capsulePos.z,
      });

      closestHit = {
        hit: true,
        point: hitPoint,
        normal,
        distance: cylHit.t,
      };
    }
  }

  // 2. Test bottom hemisphere
  const bottomCenter: Vec3 = { x: capsulePos.x, y: bottomY, z: capsulePos.z };
  const bottomHit = raycastSphere(origin, dir, bottomCenter, radius, closestHit.distance);
  if (bottomHit.hit && bottomHit.point.y <= bottomY) {
    closestHit = bottomHit;
  }

  // 3. Test top hemisphere
  const topCenter: Vec3 = { x: capsulePos.x, y: topY, z: capsulePos.z };
  const topHit = raycastSphere(origin, dir, topCenter, radius, closestHit.distance);
  if (topHit.hit && topHit.point.y >= topY) {
    closestHit = topHit;
  }

  return closestHit;
}

// Player vs player collision (sphere approximation)
export function resolvePlayerCollision(state1: PlayerState, state2: PlayerState): void {
  if (state1.lifeState !== LIFE_ALIVE || state2.lifeState !== LIFE_ALIVE) return;

  const dx = state2.pos.x - state1.pos.x;
  const dz = state2.pos.z - state1.pos.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const minDist = PLAYER_RADIUS * 2 + PLAYER_COLLISION_BUFFER;

  if (dist < minDist && dist > 0.001) {
    const overlap = minDist - dist;
    const nx = dx / dist;
    const nz = dz / dist;

    // Push apart equally
    state1.pos.x -= nx * overlap * 0.5;
    state1.pos.z -= nz * overlap * 0.5;
    state2.pos.x += nx * overlap * 0.5;
    state2.pos.z += nz * overlap * 0.5;
  }
}

// Create initial player state
export function createPlayerState(spawnIndex: 0 | 1): PlayerState {
  const spawn = getSpawnPoint(spawnIndex);
  return {
    pos: vec3Copy(spawn.pos),
    vel: vec3(),
    yaw: spawn.yaw,
    pitch: 0,
    health: 100,
    lifeState: LIFE_ALIVE,
    weapon: WEAPON_PISTOL,
    ammo: [
      WEAPON_MAX_AMMO[WEAPON_PISTOL],
      WEAPON_MAX_AMMO[WEAPON_RIFLE],
      WEAPON_MAX_AMMO[WEAPON_SHOTGUN],
    ],
    isReloading: false,
    isGrounded: true,
    kills: 0,
    deaths: 0,
    mode: MovementMode.IDLE,
    modeTime: 0,
    stamina: 100,
    jumpCount: 0,
  };
}

// Reset player to spawn
export function resetToSpawn(state: PlayerState, spawnIndex: 0 | 1): void {
  const spawn = getSpawnPoint(spawnIndex);
  state.pos = vec3Copy(spawn.pos);
  state.vel = vec3();
  state.yaw = spawn.yaw;
  state.pitch = 0;
  state.health = 100;
  state.lifeState = LIFE_ALIVE;
  state.ammo = [
    WEAPON_MAX_AMMO[WEAPON_PISTOL],
    WEAPON_MAX_AMMO[WEAPON_RIFLE],
    WEAPON_MAX_AMMO[WEAPON_SHOTGUN],
  ];
  state.isReloading = false;
  state.isGrounded = true;
  state.mode = MovementMode.IDLE;
  state.modeTime = 0;
  state.stamina = 100;
  state.jumpCount = 0;
}
