import {
  CLIENT_INPUT_MS,
  type END_ERROR,
  type END_FORFEIT,
  type END_MUTUAL,
  type END_SCORE_LIMIT,
  INTERPOLATION_DELAY_MS,
} from "../../shared/constants";
import { lerpAngle, seqGreaterThan, vec3Copy, vec3Lerp } from "../../shared/math";
import { applyInput, createPlayerState, simulateStep } from "../../shared/physics";
import type { GameEvent, InputFrame, PlayerState, Snapshot, Vec3 } from "../../shared/types";

// Client-only enriched damage event with position data for UI
export type DamageEventEnriched = Extract<GameEvent, { type: "damage" }> & {
  fromPos: Vec3;
  targetPos: Vec3;
  targetYaw: number;
};

// Client game event - extends shared GameEvent with client-only enrichments
export type ClientGameEvent = Exclude<GameEvent, { type: "damage" }> | DamageEventEnriched;

import type { WeaponType } from "@/shared/weapons";

// Simple event emitter for game events (uses client-enriched events)
type GameEventListener = (event: ClientGameEvent) => void;
const gameEventListeners: GameEventListener[] = [];

/**
 * Subscribe to game events
 */
export function onGameEvent(listener: GameEventListener): () => void {
  gameEventListeners.push(listener);
  // Return unsubscribe function
  return () => {
    const index = gameEventListeners.indexOf(listener);
    if (index > -1) {
      gameEventListeners.splice(index, 1);
    }
  };
}

/**
 * Emit a game event to all listeners
 */
function emitGameEvent(event: ClientGameEvent): void {
  for (const listener of gameEventListeners) {
    listener(event);
  }
}

// End reason type (matches constants)
export type EndReason =
  | typeof END_SCORE_LIMIT
  | typeof END_FORFEIT
  | typeof END_MUTUAL
  | typeof END_ERROR;

// =============================================================================
// Types
// =============================================================================

export type GameScreen = "lobby" | "waiting" | "ready" | "playing" | "finished";

// Session state - exists throughout the app lifecycle
// Named ClientSession to avoid conflict with shared/types.ts SessionState
export interface ClientSession {
  screen: GameScreen;
  sessionId: string | null;
  playerId: string | null;
  roomCode: string | null;
  isHost: boolean;
}

// Game state - only exists during active gameplay
export interface InGameState {
  localSlot: 0 | 1;
  serverSelf: PlayerState;
  serverOpponent: PlayerState;
  clientSelf: PlayerState;
  unackedInputs: InputFrame[];
  inputSeq: number;
  lastAckedSeq: number;
  opponentBuffer: Array<{ time: number; state: PlayerState }>;
}

// Result state - only exists after game ends
export interface ResultState {
  winnerSlot: 0 | 1;
  localSlot: 0 | 1;
  endReason: EndReason;
  localKills: number;
  remoteKills: number;
}

// =============================================================================
// Factory Functions
// =============================================================================

export function createInitialSession(): ClientSession {
  return {
    screen: "lobby",
    sessionId: null,
    playerId: null,
    roomCode: null,
    isHost: false,
  };
}

// Only called when game_start event is received
export function createInGameState(slot: 0 | 1): InGameState {
  const remoteSlot = (1 - slot) as 0 | 1;

  return {
    localSlot: slot,
    serverSelf: createPlayerState(slot),
    serverOpponent: createPlayerState(remoteSlot),
    clientSelf: createPlayerState(slot),
    unackedInputs: [],
    inputSeq: 0,
    lastAckedSeq: 0,
    opponentBuffer: [],
  };
}

// =============================================================================
// Game State Functions
// =============================================================================

// Process a snapshot from the server
export function reconcileWithServer(game: InGameState, snapshot: Snapshot): InGameState {
  const localSlot = snapshot.localSlot as 0 | 1;
  const remoteSlot = (1 - localSlot) as 0 | 1;

  // Clone arrays to maintain immutability
  const newOpponentBuffer = [...game.opponentBuffer];

  // Add remote player to interpolation buffer
  newOpponentBuffer.push({
    time: snapshot.serverTimeMs,
    state: snapshot.players[remoteSlot],
  });

  // Keep only last 20 snapshots
  while (newOpponentBuffer.length > 20) {
    newOpponentBuffer.shift();
  }

  // Remove acknowledged inputs
  const newUnackedInputs = game.unackedInputs.filter((input) =>
    seqGreaterThan(input.seq, snapshot.lastAckedSeq)
  );

  // Reconcile: check if prediction matches server
  const serverPos = snapshot.players[localSlot].pos;
  const predictedPos = game.clientSelf.pos;

  const errorSq =
    (serverPos.x - predictedPos.x) ** 2 +
    (serverPos.y - predictedPos.y) ** 2 +
    (serverPos.z - predictedPos.z) ** 2;

  let newClientSelf = game.clientSelf;

  // If error > 1cm (0.01m), reconcile
  if (errorSq > 0.0001) {
    // Snap to server state
    newClientSelf = {
      ...snapshot.players[localSlot],
      pos: vec3Copy(serverPos),
      vel: vec3Copy(snapshot.players[localSlot].vel),
    };

    // Re-apply unacknowledged inputs
    const dt = CLIENT_INPUT_MS / 1000;
    for (const input of newUnackedInputs) {
      applyInput(newClientSelf, input.buttons, input.yaw, input.pitch, dt);
      simulateStep(newClientSelf, dt);
    }
  }

  return {
    ...game,
    localSlot,
    serverSelf: snapshot.players[localSlot],
    serverOpponent: snapshot.players[remoteSlot],
    lastAckedSeq: snapshot.lastAckedSeq,
    unackedInputs: newUnackedInputs,
    opponentBuffer: newOpponentBuffer,
    clientSelf: newClientSelf,
  };
}

// Get interpolated remote player state
export function interpolateOpponent(game: InGameState, estimatedServerTime: number): PlayerState {
  const renderTime = estimatedServerTime - INTERPOLATION_DELAY_MS;

  const snapshots = game.opponentBuffer;

  if (snapshots.length === 0) {
    return game.serverOpponent;
  }

  if (snapshots.length === 1) {
    return snapshots[0]!.state;
  }

  // Find bracketing snapshots
  let before = snapshots[0]!;
  let after = snapshots[snapshots.length - 1]!;

  for (let i = 0; i < snapshots.length - 1; i++) {
    if (snapshots[i]!.time <= renderTime && snapshots[i + 1]!.time >= renderTime) {
      before = snapshots[i]!;
      after = snapshots[i + 1]!;
      break;
    }
  }

  // Interpolate
  const t = (renderTime - before.time) / (after.time - before.time);
  const clampedT = Math.max(0, Math.min(1, t));

  const interpolated: PlayerState = {
    pos: vec3Lerp(before.state.pos, after.state.pos, clampedT),
    vel: vec3Lerp(before.state.vel, after.state.vel, clampedT),
    yaw: lerpAngle(before.state.yaw, after.state.yaw, clampedT),
    pitch: before.state.pitch + (after.state.pitch - before.state.pitch) * clampedT,
    health: after.state.health,
    lifeState: after.state.lifeState,
    weapon: after.state.weapon,
    ammo: after.state.ammo,
    isReloading: after.state.isReloading,
    isGrounded: after.state.isGrounded,
    kills: after.state.kills,
    deaths: after.state.deaths,
    mode: after.state.mode, // No interpolation for discrete enum
    modeTime: after.state.modeTime, // Could interpolate but raw is safer for logic
    stamina: before.state.stamina + (after.state.stamina - before.state.stamina) * clampedT,
    jumpCount: after.state.jumpCount,
  };

  return interpolated;
}

// Apply local input prediction
export function applyLocalInputPrediction(
  game: InGameState,
  buttons: number,
  yaw: number,
  pitch: number,
  weapon: WeaponType,
  clientTimeMs: number
): { game: InGameState; frame: InputFrame } {
  const seq = (game.inputSeq + 1) & 0xffff;

  const frame: InputFrame = {
    seq,
    buttons,
    yaw,
    pitch,
    weapon,
    clientTimeMs,
  };

  const newUnackedInputs = [...game.unackedInputs, frame];

  // Apply prediction immediately - clone clientSelf first
  const newClientSelf = { ...game.clientSelf };
  const dt = CLIENT_INPUT_MS / 1000;
  applyInput(newClientSelf, buttons, yaw, pitch, dt);
  newClientSelf.weapon = weapon;
  simulateStep(newClientSelf, dt);

  return {
    game: {
      ...game,
      inputSeq: seq,
      unackedInputs: newUnackedInputs,
      clientSelf: newClientSelf,
    },
    frame,
  };
}

// =============================================================================
// Event Handlers
// =============================================================================

// Process game events that affect in-game state
export function processGameEvent(game: InGameState, event: GameEvent): InGameState {
  switch (event.type) {
    case "kill":
      // Kill event - update will come through snapshot
      console.log(`Kill: player ${event.killerSlot} killed player ${event.targetSlot}`);
      emitGameEvent(event);
      return game;

    case "respawn":
      // Respawn - positions will be updated through snapshot
      console.log("Respawn event received");
      emitGameEvent(event);
      return game;

    case "damage": {
      console.log(`Damage: player ${event.targetSlot} took ${event.amount} damage`);
      // Attach current positions for UI direction calculation
      const enrichedEvent = {
        ...event,
        fromPos: game.localSlot === event.fromSlot ? game.serverSelf.pos : game.serverOpponent.pos,
        targetPos:
          game.localSlot === event.targetSlot ? game.serverSelf.pos : game.serverOpponent.pos,
        targetYaw:
          game.localSlot === event.targetSlot ? game.serverSelf.yaw : game.serverOpponent.yaw,
      };
      emitGameEvent(enrichedEvent);
      return game;
    }

    default:
      emitGameEvent(event);
      return game;
  }
}
