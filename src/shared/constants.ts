// Game constants
export const SCORE_LIMIT = 5;
export const RESPAWN_DELAY_MS = 3000;
export const INTERPOLATION_DELAY_MS = 100;
export const STATE_HISTORY_DURATION_MS = 300;
export const SESSION_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes

// Tick rates
export const SERVER_TICK_RATE = 60; // Hz
export const SERVER_TICK_MS = 1000 / SERVER_TICK_RATE; // ~16.67ms
export const CLIENT_INPUT_RATE = 60; // Hz
export const CLIENT_INPUT_MS = 1000 / CLIENT_INPUT_RATE; // ~16.67ms

// Physics constants
export const PLAYER_RADIUS = 0.4; // meters
export const PLAYER_HEIGHT = 1.2; // meters

/**
 * Player Capsule Geometry
 *
 * A capsule is defined as a cylinder capped with hemispheres.
 * The capsule is oriented vertically (Y-up).
 *
 *     ___
 *    /   \     <- Top hemisphere (center at topY)
 *   |     |
 *   |     |    <- Cylinder body
 *   |     |
 *    \___/     <- Bottom hemisphere (center at bottomY)
 *
 * pos.y = 0 is at the bottom of the capsule (ground level when standing)
 */
export const PlayerCapsule = {
  // Core dimensions
  radius: PLAYER_RADIUS,
  totalHeight: PLAYER_HEIGHT,

  // Hemisphere centers (relative to pos.y = 0)
  bottomY: PLAYER_RADIUS, // 0.4m - bottom hemisphere center
  topY: PLAYER_HEIGHT - PLAYER_RADIUS, // 1.4m - top hemisphere center

  // Cylinder height between hemisphere centers
  cylinderHeight: PLAYER_HEIGHT - 2 * PLAYER_RADIUS, // 1.0m

  // Geometric center
  centerY: PLAYER_HEIGHT / 2, // 0.9m

  // Eye/camera position (near top of capsule)
  eyeHeight: PLAYER_HEIGHT - 0.27, // 1.53m - where camera and bullets originate

  // Hitbox expansion for hit detection (slightly generous)
  hitboxRadius: PLAYER_RADIUS * 1.02,
} as const;
export const GRAVITY = -20; // m/s^2
export const MOVE_SPEED = 5; // m/s
export const JUMP_VELOCITY = 8; // m/s
export const FRICTION = 10; // deceleration factor
export const STEP_HEIGHT = 0.3; // meters
export const MAX_SLOPE_ANGLE = 45; // degrees
export const EPSILON = 0.001;

// Advanced Movement Constants
export const SPRINT_SPEED_MULTIPLIER = 1.6;
export const DASH_IMPULSE = 15.0;
export const DASH_DURATION_MS = 200;
export const MAX_JUMPS = 2;
export const DOUBLE_JUMP_DELAY_MS = 600;
export const STAMINA_REGEN = 20; // per second
export const SPRINT_COST = 15; // per second
export const DASH_COST = 30; // fixed amount

// Physics tuning
export const GROUND_ACCEL = 15;
export const AIR_ACCEL = 5;
export const GROUND_SNAP_RANGE = 0.5;
export const GROUND_NORMAL_THRESHOLD = 0.7; // ~45 degrees
export const PLAYER_COLLISION_BUFFER = 0.1;

// Protocol version
export const PROTOCOL_VERSION = 1;

// Message types
export const MSG_INPUT = 0x01;
export const MSG_PING = 0x02;
export const MSG_PONG = 0x03;
export const MSG_SNAPSHOT = 0x04;
export const MSG_EVENT = 0x05;

// Event types
export const EVENT_GAME_START = 0x10;
export const EVENT_GAME_END = 0x11;
export const EVENT_KILL = 0x12;
export const EVENT_DAMAGE = 0x13;
export const EVENT_RESPAWN = 0x14;
export const EVENT_NOTICE = 0x15;
export const EVENT_SHOT = 0x16;

// Button bitmask
export const BTN_FORWARD = 1 << 0;
export const BTN_BACK = 1 << 1;
export const BTN_LEFT = 1 << 2;
export const BTN_RIGHT = 1 << 3;
export const BTN_JUMP = 1 << 4;
export const BTN_SHOOT = 1 << 5;
export const BTN_WEAPON_SWITCH = 1 << 6;
export const BTN_SPRINT = 1 << 7;
export const BTN_DASH = 1 << 8; // Dash

// Life states
export const LIFE_ALIVE = 0;
export const LIFE_DEAD = 1;

// End reasons
export const END_SCORE_LIMIT = 0;
export const END_FORFEIT = 1;
export const END_MUTUAL = 2;
export const END_ERROR = 3;

// Body parts for damage
export const BODY_PART_BODY = 0;
export const BODY_PART_HEAD = 1;
