import { describe, expect, it } from "bun:test";
import {
  BTN_DASH,
  BTN_FORWARD,
  BTN_JUMP,
  BTN_LEFT,
  BTN_SPRINT,
  DASH_IMPULSE,
  DOUBLE_JUMP_DELAY_MS,
  JUMP_VELOCITY,
  LIFE_DEAD,
  MAX_JUMPS,
  MOVE_SPEED,
  PLAYER_COLLISION_BUFFER,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  SPRINT_SPEED_MULTIPLIER,
  STAMINA_REGEN,
} from "../constants";
import { vec3, vec3Length } from "../math";
import {
  applyInput,
  createPlayerState,
  raycastCapsule,
  raycastWorld,
  resetToSpawn,
  resolvePlayerCollision,
  simulateStep,
} from "../physics";
import type { PlayerState } from "../types";
import { MovementMode } from "../types";

describe("applyInput", () => {
  it("applies forward movement based on yaw", () => {
    const state = createPlayerState(0);
    const dt = 0.1;

    applyInput(state, BTN_FORWARD, 0, 0, dt);

    expect(state.vel.x).toBeCloseTo(MOVE_SPEED, 5);
    expect(state.vel.z).toBeCloseTo(0, 5);
  });

  it("allows strafing relative to yaw orientation", () => {
    const state = createPlayerState(0);
    const dt = 0.1;

    applyInput(state, BTN_LEFT, Math.PI / 2, 0, dt);

    expect(state.vel.x).toBeCloseTo(MOVE_SPEED, 5);
    expect(state.vel.z).toBeCloseTo(0, 5);
  });

  it("caps diagonal movement to move speed", () => {
    const state = createPlayerState(0);
    const dt = 0.1;

    applyInput(state, BTN_FORWARD | BTN_LEFT, 0, 0, dt);

    expect(vec3Length({ x: state.vel.x, y: 0, z: state.vel.z })).toBeCloseTo(MOVE_SPEED, 5);
  });

  it("initiates a jump when grounded", () => {
    const state = createPlayerState(0);
    const dt = 0.05;

    applyInput(state, BTN_JUMP, 0, 0, dt);

    expect(state.vel.y).toBeCloseTo(JUMP_VELOCITY, 5);
    expect(state.isGrounded).toBeFalse();
  });
});

describe("simulateStep", () => {
  it("applies gravity while in the air", () => {
    const state: PlayerState = {
      ...createPlayerState(0),
      pos: vec3(0, 1, 0),
      vel: vec3(),
      isGrounded: false,
    };

    simulateStep(state, 0.1);

    expect(state.vel.y).toBeLessThan(0);
    expect(state.pos.y).toBeLessThan(1);
    expect(state.isGrounded).toBeFalse();
  });

  it("applies friction when grounded", () => {
    const state: PlayerState = {
      ...createPlayerState(0),
      // Move away from origin/obstacle to x=10
      pos: vec3(10, 0, 0),
      vel: { x: 4, y: 0, z: 0 },
      isGrounded: true,
    };

    simulateStep(state, 0.2);

    expect(state.vel.x).toBeLessThan(4);
    expect(state.pos.x).toBeGreaterThan(0);
  });

  it("lands on the floor and zeroes vertical velocity", () => {
    const state: PlayerState = {
      ...createPlayerState(0),
      pos: vec3(0, 5, 0),
      vel: vec3(0, -1, 0),
      isGrounded: false,
    };

    for (let i = 0; i < 10; i += 1) {
      simulateStep(state, 0.1);
    }

    expect(state.isGrounded).toBeTrue();
    expect(state.vel.y).toBe(0);
    expect(state.pos.y).toBeGreaterThanOrEqual(0);
  });
});

describe("raycasts and collisions", () => {
  it("hits world geometry when raycasting forward", () => {
    const origin = vec3(0, 1, -10);
    const direction = vec3(0, 0, 1);

    const hit = raycastWorld(origin, direction, 20);

    expect(hit.hit).toBeTrue();
    expect(hit.point.z).toBeCloseTo(-2, 1);
    expect(hit.normal.z).toBe(-1);
  });

  it("does not hit when ray is aimed away from the world", () => {
    const origin = vec3(0, 1, -10);
    const direction = vec3(0, 1, 0);

    const hit = raycastWorld(origin, direction, 5);

    expect(hit.hit).toBeFalse();
  });

  it("detects player capsules when raycasting", () => {
    const shooter = vec3(0, 1, -5);
    const target = vec3(0, 0, 0);

    const hit = raycastCapsule(shooter, vec3(0, 0, 1), target, PLAYER_RADIUS, PLAYER_HEIGHT, 10);

    expect(hit.hit).toBeTrue();
    expect(hit.distance).toBeGreaterThan(0);
    expect(hit.point.z).toBeGreaterThan(shooter.z);
  });

  it("ignores capsules beyond the maximum range", () => {
    const shooter = vec3(0, 1, -5);
    const target = vec3(0, 0, 30);

    const hit = raycastCapsule(shooter, vec3(0, 0, 1), target, PLAYER_RADIUS, PLAYER_HEIGHT, 10);

    expect(hit.hit).toBeFalse();
  });

  it("pushes overlapping players apart", () => {
    const p1 = createPlayerState(0);
    const p2 = createPlayerState(1);
    p1.pos = vec3(0, 0.9, 0);
    p2.pos = vec3(0.1, 0.9, 0);

    resolvePlayerCollision(p1, p2);

    expect(Math.abs(p1.pos.x - p2.pos.x)).toBeGreaterThanOrEqual(
      PLAYER_RADIUS * 2 + PLAYER_COLLISION_BUFFER
    );
  });

  it("leaves players unchanged when already separated", () => {
    const p1 = createPlayerState(0);
    const p2 = createPlayerState(1);
    p1.pos = vec3(0, 0.9, 0);
    p2.pos = vec3(PLAYER_RADIUS * 3, 0.9, 0);

    resolvePlayerCollision(p1, p2);

    expect(Math.abs(p1.pos.x - p2.pos.x)).toBeCloseTo(PLAYER_RADIUS * 3, 5);
  });
});

describe("bug reproduction and regression", () => {
  it("correctly resolves deep penetration without tunnelling", () => {
    // Start deep inside the left wall: x=[-20, -19]
    const state = createPlayerState(0);
    state.pos = vec3(-19.5, 0.9, 0);

    const posBefore = { ...state.pos };
    simulateStep(state, 0.016);

    // Should be pushed out to the right (away from wall at x=-20)
    // Position should move rightward (increase X)
    expect(state.pos.x).toBeGreaterThan(posBefore.x);

    // Should be pushed outside the wall boundary
    // Wall is at x=[-20, -19], so with radius ~0.3, should be > -19 + 0.3 = -18.7
    expect(state.pos.x).toBeGreaterThan(-19);

    // Should not be pushed too far from the wall - should be close to the wall edge
    expect(state.pos.x).toBeLessThan(-18.2);
  });

  it("stabilizes gravity when standing on ground", () => {
    const state = createPlayerState(0);
    // Explicitly place on ground (y=0)
    state.pos.y = 0;
    state.isGrounded = true;
    state.vel.y = -5; // Falling fast but flagged as grounded

    // Run a few steps
    // Increase steps to ensure it stabilizes
    for (let i = 0; i < 10; i++) simulateStep(state, 0.016);

    // With the fix, we expect it to stay grounded and have a small negative velocity (gravity glue)
    // instead of bouncing or 0
    expect(state.isGrounded).toBeTrue();
    // Velocity is reset to 0 by collision/floor check to prevent sliding/jitter
    expect(state.vel.y).toBeCloseTo(0, 1);
    expect(state.vel.y).toBeLessThanOrEqual(0.1);
  });
});

describe("advanced movement", () => {
  it("enters sprint mode and increases speed", () => {
    const state = createPlayerState(0);
    const dt = 0.1;

    // Moving forward + Sprint
    applyInput(state, BTN_FORWARD | BTN_SPRINT, 0, 0, dt);

    expect(state.mode).toBe(MovementMode.SPRINT);
    // Speed should be much higher eventually

    // Simulate a full second to reach max speed
    for (let i = 0; i < 10; i++) applyInput(state, BTN_FORWARD | BTN_SPRINT, 0, 0, 0.1);

    expect(state.vel.x).toBeCloseTo(MOVE_SPEED * SPRINT_SPEED_MULTIPLIER, 1);
  });

  it("drains stamina while sprinting", () => {
    const state = createPlayerState(0);
    const initialStamina = state.stamina;

    // Sprint for 1 second
    for (let i = 0; i < 10; i++) applyInput(state, BTN_FORWARD | BTN_SPRINT, 0, 0, 0.1);

    expect(state.stamina).toBeLessThan(initialStamina);
  });

  it("performs a double jump in the air", () => {
    const state = createPlayerState(0);
    state.isGrounded = false;
    state.jumpCount = 1; // Used 1 jump already
    state.modeTime = 700; // Been in air for a bit

    applyInput(state, BTN_JUMP, 0, 0, 0.1);

    expect(state.vel.y).toBeCloseTo(JUMP_VELOCITY, 5);
    expect(state.jumpCount).toBe(2);
  });

  it("caps double jump at max jumps", () => {
    const state = createPlayerState(0);
    state.isGrounded = false;
    state.jumpCount = MAX_JUMPS;
    state.vel.y = -5; // Falling

    applyInput(state, BTN_JUMP, 0, 0, 0.1);

    expect(state.vel.y).toBe(-5); // No change
    expect(state.jumpCount).toBe(MAX_JUMPS);
  });

  it("dashes when ability button is pressed", () => {
    const state = createPlayerState(0);
    const initialStamina = state.stamina;

    applyInput(state, BTN_DASH, 0, 0, 0.1);

    expect(state.mode).toBe(MovementMode.DASH);
    // Velocity should be impulse
    expect(state.vel.x).toBeCloseTo(DASH_IMPULSE, 1);
    expect(state.stamina).toBeLessThan(initialStamina);
  });

  it("transitions from AIR to IDLE when landing", () => {
    const state = createPlayerState(0);
    state.mode = MovementMode.AIR as MovementMode;
    state.isGrounded = true; // Simulate landing
    state.vel = vec3(0, 0, 0);

    applyInput(state, 0, 0, 0, 0.1);

    expect(state.mode).toBe(MovementMode.IDLE);
  });

  it("blocks double jump until DOUBLE_JUMP_DELAY_MS has passed", () => {
    const state = createPlayerState(0);
    state.isGrounded = false;
    state.jumpCount = 1;
    state.modeTime = DOUBLE_JUMP_DELAY_MS - 100; // Not enough time yet

    applyInput(state, BTN_JUMP, 0, 0, 0.1);

    expect(state.vel.y).toBe(0); // No jump
    expect(state.jumpCount).toBe(1);
  });

  it("regenerates stamina when not sprinting", () => {
    const state = createPlayerState(0);
    state.stamina = 50;

    applyInput(state, BTN_FORWARD, 0, 0, 1.0);

    expect(state.stamina).toBeGreaterThan(50);
    expect(state.stamina).toBeCloseTo(50 + STAMINA_REGEN * 1.0, 1);
  });
});

describe("dead player handling", () => {
  it("ignores input when player is dead", () => {
    const state = createPlayerState(0);
    state.lifeState = LIFE_DEAD;
    const velBefore = { ...state.vel };

    applyInput(state, BTN_FORWARD | BTN_JUMP, 0, 0, 0.1);

    expect(state.vel.x).toBe(velBefore.x);
    expect(state.vel.y).toBe(velBefore.y);
  });

  it("ignores physics simulation when player is dead", () => {
    const state = createPlayerState(0);
    state.lifeState = LIFE_DEAD;
    state.pos = vec3(5, 5, 5);
    const posBefore = { ...state.pos };

    simulateStep(state, 0.1);

    expect(state.pos.x).toBe(posBefore.x);
    expect(state.pos.y).toBe(posBefore.y);
    expect(state.pos.z).toBe(posBefore.z);
  });

  it("does not resolve collision between dead players", () => {
    const p1 = createPlayerState(0);
    const p2 = createPlayerState(1);
    p1.lifeState = LIFE_DEAD;
    p1.pos = vec3(0, 0.9, 0);
    p2.pos = vec3(0.1, 0.9, 0);
    const p1PosBefore = { ...p1.pos };
    const p2PosBefore = { ...p2.pos };

    resolvePlayerCollision(p1, p2);

    expect(p1.pos.x).toBe(p1PosBefore.x);
    expect(p2.pos.x).toBe(p2PosBefore.x);
  });
});

describe("resetToSpawn", () => {
  it("resets all player state fields on respawn", () => {
    const state = createPlayerState(0);
    state.health = 0;
    state.stamina = 0;
    state.jumpCount = 2;
    (state as { mode: MovementMode }).mode = MovementMode.DASH;
    state.vel = vec3(10, 10, 10);
    state.pos = vec3(5, 5, 5);

    resetToSpawn(state, 1);

    expect(state.health).toBe(100);
    expect(state.stamina).toBe(100);
    expect(state.jumpCount).toBe(0);
    expect(state.mode).toBe(MovementMode.IDLE);
    expect(state.vel).toEqual(vec3(0, 0, 0));
    // Spawn positions are randomized within region bounds (team 1: x in [10,14], z in [-2,2])
    expect(state.pos.x).toBeGreaterThanOrEqual(10);
    expect(state.pos.x).toBeLessThanOrEqual(14);
    expect(state.pos.z).toBeGreaterThanOrEqual(-2);
    expect(state.pos.z).toBeLessThanOrEqual(2);
  });

  it("resets to correct spawn region based on index", () => {
    const state = createPlayerState(1);

    resetToSpawn(state, 0);
    // Team 0 spawn region: x in [-14,-10], z in [-2,2]
    expect(state.pos.x).toBeGreaterThanOrEqual(-14);
    expect(state.pos.x).toBeLessThanOrEqual(-10);
    expect(state.pos.z).toBeGreaterThanOrEqual(-2);
    expect(state.pos.z).toBeLessThanOrEqual(2);

    resetToSpawn(state, 1);
    // Team 1 spawn region: x in [10,14], z in [-2,2]
    expect(state.pos.x).toBeGreaterThanOrEqual(10);
    expect(state.pos.x).toBeLessThanOrEqual(14);
    expect(state.pos.z).toBeGreaterThanOrEqual(-2);
    expect(state.pos.z).toBeLessThanOrEqual(2);
  });
});
