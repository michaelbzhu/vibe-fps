import type { WeaponType } from "./weapons";

// Session states
export type SessionState = "waiting" | "ready" | "playing" | "finished";

// Session data structure
export interface Session {
  sessionId: string;
  roomCode: string;
  hostPlayerId: string;
  guestPlayerId: string | null;
  state: SessionState;
  createdAt: number;
  expiresAt: number;
  gameInstanceId: string | null;
}

// Player data structure
export interface Player {
  playerId: string;
  sessionId: string | null;
  slot: 0 | 1; // 0 = host, 1 = guest
}

// Vector3 for positions and velocities
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

// Movement modes
export enum MovementMode {
  IDLE = 0,
  WALK = 1,
  SPRINT = 2,
  AIR = 3,
  DASH = 4,
}

// Player game state
export interface PlayerState {
  pos: Vec3; // position in meters
  vel: Vec3; // velocity in m/s
  yaw: number; // radians [0, 2*PI)
  pitch: number; // radians [-PI/2, PI/2]
  health: number; // 0-100
  lifeState: number; // 0=ALIVE, 1=DEAD
  weapon: WeaponType; // 0=pistol, 1=rifle
  ammo: [number, number, number]; // [pistol, rifle, shotgun]
  isReloading: boolean;
  isGrounded: boolean;
  kills: number;
  deaths: number;
  // Movement state
  mode: MovementMode;
  modeTime: number; // ms in current mode
  stamina: number; // 0-100
  jumpCount: number;
}

// Input frame from client
export interface InputFrame {
  seq: number; // monotonic sequence number
  buttons: number; // bitmask
  yaw: number; // radians
  pitch: number; // radians
  weapon: WeaponType; // 0=pistol, 1=rifle
  clientTimeMs: number;
}

// Game snapshot sent to clients
export interface Snapshot {
  serverTick: number;
  serverTimeMs: number;
  lastAckedSeq: number; // per-player
  localSlot: number; // which slot this is for
  players: [PlayerState, PlayerState];
}

// Spawn points for the map
export interface SpawnPoint {
  pos: Vec3;
  yaw: number;
}

// AABB collider for world geometry
export interface AABB {
  min: Vec3;
  max: Vec3;
}

// Game instance state
export interface GameInstance {
  matchId: string;
  sessionId: string;
  players: [Player, Player];
  playerStates: [PlayerState, PlayerState];
  tickNumber: number;
  startTime: number;
  scoreLimit: number;
  lastDeathTime: number | null;
  respawnScheduled: boolean;
  inputQueues: [InputFrame[], InputFrame[]];
  lastAckedSeq: [number, number];
  stateHistory: HistoryEntry[];
  eventQueue: GameEvent[];
  eventSeq: number;
}

// History entry for lag compensation
export interface HistoryEntry {
  tick: number;
  timestampMs: number;
  players: [PlayerState, PlayerState];
}

// Game events
export type GameEvent =
  | {
      type: "game_start";
      yourSlot: number;
      scoreLimit: number;
      respawnDelayMs: number;
      interpolationDelayMs: number;
      stateHistoryMs: number;
      serverTimeMs: number;
      spawns: [SpawnPoint, SpawnPoint];
    }
  | {
      type: "game_end";
      winnerSlot: number;
      endReason: number;
      finalKills: [number, number];
      durationMs: number;
      serverTimeMs: number;
    }
  | { type: "kill"; killerSlot: number; targetSlot: number; serverTimeMs: number }
  | {
      type: "damage";
      targetSlot: number;
      fromSlot: number;
      amount: number;
      bodyPart: number;
      remainingHealth: number;
      serverTimeMs: number;
    }
  | { type: "respawn"; serverTimeMs: number }
  | { type: "notice"; code: number; serverTimeMs: number }
  | {
      type: "shot";
      shooterSlot: number;
      origin: Vec3;
      direction: Vec3;
      hitDistance: number;
      serverTimeMs: number;
    };

// WebSocket message types
export type WsMessage =
  | { type: "guest_joined"; guestId: string }
  | { type: "guest_left" }
  | { type: "host_left" }
  | { type: "room_full" }
  | { type: "expired" }
  | { type: "state_change"; state: SessionState }
  | { type: "game_starting" }
  | { type: "signal_offer"; sdp: string; playerId: string }
  | { type: "signal_answer"; sdp: string; playerId: string }
  | { type: "signal_ice"; candidate: RTCIceCandidateInit; playerId: string }
  | { type: "error"; message: string };

// API response types
export interface CreateSessionResponse {
  sessionId: string;
  roomCode: string;
  playerId: string;
}

export interface JoinSessionResponse {
  sessionId: string;
  playerId: string;
  hostId: string;
}
