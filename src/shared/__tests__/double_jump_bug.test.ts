import { describe, expect, it } from "bun:test";
import { BTN_JUMP, JUMP_VELOCITY } from "../constants";
import { applyInput, createPlayerState } from "../physics";
import { MovementMode } from "../types";

describe("Double Jump Timing Bug", () => {
  it("triggers double jump immediately if modeTime is not reset (Bug Reproduction)", () => {
    const state = createPlayerState(0);
    state.isGrounded = true;
    state.mode = MovementMode.IDLE;
    // Simulate being in IDLE for 5 seconds
    state.modeTime = 5000;

    const dt = 0.016; // 60fps

    // Frame 1: Jump pressed
    applyInput(state, BTN_JUMP, 0, 0, dt);

    // Expect first jump
    expect(state.vel.y).toBeCloseTo(JUMP_VELOCITY, 5);
    expect(state.isGrounded).toBeFalse();
    expect(state.jumpCount).toBe(1);

    // Frame 2: Jump still held (common for humans)
    // The physics engine updates mode based on !isGrounded
    // updateMovementState is called inside applyInput BEFORE specific logic,
    // so it should transition to AIR.

    // We expect the double jump logic to checking modeTime.
    // If bug exists, modeTime is still ~5000, so it double jumps immediately.
    applyInput(state, BTN_JUMP, 0, 0, dt);

    // WITH BUG: Jump count becomes 2 immediately
    // expect(state.jumpCount).toBe(2);

    // WITH FIX: Should be 1, because we haven't waited 200ms in AIR
    expect(state.jumpCount).toBe(1);
  });
});
